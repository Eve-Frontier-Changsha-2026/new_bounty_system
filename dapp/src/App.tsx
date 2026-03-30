import { ConnectButton, useCurrentAccount, useSignAndExecuteTransaction, useSuiClient } from '@mysten/dapp-kit';
import { Transaction } from '@mysten/sui/transactions';
import { useEffect, useState, useCallback } from 'react';
import { BOUNTY_PACKAGE_ID, BOUNTY_BOARD_ID, HUNT_FAUCET_ID, CLOCK_ID, CHARACTER_NAMES } from './contracts';
import { supabase } from './supabaseClient';

const UTOPIA_API = '/utopia-api';

const truncateAddress = (addr: string) => {
  if (!addr) return 'Unknown';
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`;
};

interface BountyData {
  bounty_id: string;
  target_item_id: string;
  reward: number;
  poster: string;
  claimed: boolean;
  description: string;
  created_at_sec: number;
}

interface UtopiaKill {
  id: string;
  killedAt: number;
  killerId: string;
  killerName: string;
  victimId: string;
  victimName: string;
  tenant?: string;
}

function App() {
  const account = useCurrentAccount();
  const suiClient = useSuiClient();
  const { mutateAsync: signAndExecuteTransaction } = useSignAndExecuteTransaction();

  const [huntBalance, setHuntBalance] = useState<number>(0);
  const [bounties, setBounties] = useState<BountyData[]>([]);
  
  // Forms
  const [targetName, setTargetName] = useState('');
  const [suggestions, setSuggestions] = useState<{id: string, name: string}[]>([]);
  const [resolvedTargetId, setResolvedTargetId] = useState('');
  const [rewardAmount, setRewardAmount] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [sortBy, setSortBy] = useState<'date' | 'reward'>('date');
  const [characterMap, setCharacterMap] = useState<Record<string, string>>({});

  
  // Claim Logic
  const [myCharId, setMyCharId] = useState<string | null>(null);
  const [recentKills, setRecentKills] = useState<UtopiaKill[]>([]);
  const [showKillPicker, setShowKillPicker] = useState<string | null>(null); // bountyId
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [isFauceting, setIsFauceting] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [activeBountyId, setActiveBountyId] = useState<string | null>(null);
  const [notification, setNotification] = useState<{msg: string, type: 'ink' | 'stamp' | null}>({msg: '', type: null});

  const showNotify = (msg: string, type: 'ink' | 'stamp' = 'ink') => {
    // Specific MoveAbort parsing
    let finalMsg = msg;
    
    // Catch common Move error strings
    if (msg.includes('Rejected')) {
      finalMsg = 'Cancelled by user.';
    } else if (msg.includes("'EKillTooOld'") || (msg.includes('MoveAbort') && msg.includes(', 3)'))) {
      finalMsg = 'Evidence Expired: Kill is too old.';
    } else if (msg.includes("'EAlreadyClaimed'") || msg.includes('AlreadyClaimed')) {
      finalMsg = 'Already claimed by another hunter.';
    } else if (msg.includes("'EInsufficientBalance'") || (msg.includes('MoveAbort') && msg.includes(', 1)'))) {
      finalMsg = 'Insufficient HUNT tokens.';
    } else if (msg.includes('insufficient funds')) {
      finalMsg = 'Insufficient SUI for gas.';
    } else if (msg.includes('MoveAbort')) {
      // General MoveAbort cleanup - take the error name if possible
      const match = msg.match(/'([^']+)'/);
      if (match) finalMsg = `Error: ${match[1]}`;
      else finalMsg = 'Transaction failed on-chain.';
    }
    
    setNotification({ msg: finalMsg, type });
    setTimeout(() => setNotification({ msg: '', type: null }), 5000);
  };

  const fetchDashboardData = useCallback(async (isManual = false) => {
    if (isManual) setIsProcessing(true);
    try {
      if (account) {
        const coinType = `${BOUNTY_PACKAGE_ID}::hunt_token::HUNT_TOKEN`;
        const res = await suiClient.getBalance({ owner: account.address, coinType });
        setHuntBalance(Number(res.totalBalance) / 1_000_000_000);

        // Try to find the user's Character object
        const owned = await suiClient.getOwnedObjects({ 
          owner: account.address, 
          filter: { MatchAny: [ { StructType: `0x4097cb74c0f774f55f4f64c36a425da6f6279ffa493b05aaac0b2c7996693f5e::character::Character` } ] },
          options: { showContent: true } 
        });
        if (owned.data.length > 0) {
          setMyCharId(owned.data[0].data?.objectId || null);
        }
      }

      const boardObj = await suiClient.getObject({ id: BOUNTY_BOARD_ID, options: { showContent: true } });
      const content = boardObj.data?.content as any;
      if (content && content.fields.bounties) {
        const tableId = content.fields.bounties.fields.id.id;
        const items = await suiClient.getDynamicFields({ parentId: tableId });
        
        const loadedBounties: BountyData[] = [];
        for (const item of items.data) {
          const fieldObj = await suiClient.getObject({ id: item.objectId, options: { showContent: true } });
          const val = (fieldObj.data?.content as any)?.fields.value.fields;
          
          loadedBounties.push({
            bounty_id: val.bounty_id,
            target_item_id: val.target_item_id,
            reward: Number(val.reward) / 1_000_000_000,
            poster: val.poster,
            claimed: val.claimed,
            description: val.description,
            created_at_sec: Number(val.created_at_sec),
          });
        }
        setBounties(loadedBounties.sort((a,b) => Number(b.bounty_id) - Number(a.bounty_id)));
      }
    } catch (err) {
      console.error("Fetch error:", err);
    } finally {
      setIsProcessing(false);
    }
  }, [account, suiClient]);

  // Resolve Names from Supabase
  useEffect(() => {
    const ids = Array.from(new Set(bounties.map(b => b.target_item_id)));
    if (ids.length === 0) return;

    const resolveNames = async () => {
      const { data, error } = await supabase
        .from('users_info')
        .select('character_id, character_name')
        .in('character_id', ids);
      
      if (!error && data) {
        const newMap = { ...characterMap };
        data.forEach(d => {
          newMap[d.character_id] = d.character_name;
        });
        setCharacterMap(newMap);
      }
    };
    resolveNames();
  }, [bounties]);

  useEffect(() => {
    fetchDashboardData(true);
    const timer = setInterval(() => fetchDashboardData(false), 15000);
    return () => clearInterval(timer);
  }, [fetchDashboardData]);

  const searchCharacters = async (query: string) => {
    if (!query || query.length < 2) return;
    setIsSearching(true);
    setSuggestions([]);
    try {
      // 1. Priority: Query our Supabase Index for 137+ confirmed pilots
      const { data } = await supabase
        .from('users_info')
        .select('character_id, character_name')
        .ilike('character_name', `%${query}%`)
        .limit(8);

      let matches = (data || []).map(d => ({ id: d.character_id, name: d.character_name }));
      
      // 2. Fallback: Query Utopia Proxy for live/unindexed pilots
      if (matches.length === 0) {
        console.log(`[Supabase] No matches for "${query}". Falling back to Utopia...`);
        const res = await fetch(`${UTOPIA_API}/characters`);
        if (res.ok) {
           const data = await res.json();
           const chars = Array.isArray(data) ? data : (data.items || []);
           const utopiaMatches = chars.filter((c: any) => 
             c.name.toLowerCase().includes(query.toLowerCase())
           ).slice(0, 8).map((c: any) => ({ id: c.id, name: c.name }));
           matches = utopiaMatches;
        }
      }

      setSuggestions(matches);
      
      const exact = matches.find(m => m.name.toLowerCase() === query.toLowerCase());
      if (exact) setResolvedTargetId(exact.id);
      else setResolvedTargetId('');
    } catch (e) { 
      console.error("[Supabase] Search failed:", e);
      showNotify("Character search failed.", "ink");
    } finally {
      setIsSearching(false);
    }
  };

  // Resolve Name to Suggestions
  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      if (targetName && targetName.length >= 2 && !resolvedTargetId) {
        searchCharacters(targetName);
      }
    }, 600);
    return () => clearTimeout(delayDebounceFn);
  }, [targetName, resolvedTargetId]);

  const fetchMyKills = async (autoTargetId?: string, bountyId?: string) => {
    if (!account) return [];
    try {
      const url = myCharId 
        ? `${UTOPIA_API}/character/${myCharId}/kills` 
        : `${UTOPIA_API}/killmails`;
      const resKills = await fetch(url);
      const data = await resKills.json();
      const kills = Array.isArray(data) ? data : (data.items || []);
      setRecentKills(kills.slice(0, 15));

      if (autoTargetId && bountyId) {
        const match = kills.find((k: UtopiaKill) => k.victimId.toLowerCase() === autoTargetId.toLowerCase());
        if (match) {
          executeClaim(bountyId, match);
          return kills;
        } else {
          showNotify(`No recent witness found for this target. Select manually.`, 'ink');
        }
      }
      return kills;
    } catch (e) {
      console.error("Killmail fetch error", e);
      return [];
    }
  };

  const handleFaucet = async () => {
    if (!account) return;
    setIsFauceting(true);
    try {
      const tx = new Transaction();
      // ...
      const mintedCoin = tx.moveCall({
        target: `${BOUNTY_PACKAGE_ID}::hunt_token::mint`,
        arguments: [
          tx.object(HUNT_FAUCET_ID),
          tx.pure.u64(10_000 * 1_000_000_000),
        ]
      });
      tx.transferObjects([mintedCoin], tx.pure.address(account.address));
      
      await signAndExecuteTransaction({ transaction: tx });
      showNotify('💰 10,000 HUNT Claimed from Faucet!', 'stamp');
      fetchDashboardData();
    } catch (err: any) {
      showNotify(err.message, 'ink');
    } finally {
      setIsFauceting(false);
    }
  };

  const handlePostBounty = async () => {
    if (!account) return;
    if (!resolvedTargetId || !rewardAmount) return showNotify('Please select a valid character and reward', 'ink');
    
    setIsPosting(true);
    try {
      const tx = new Transaction();
      const coinType = `${BOUNTY_PACKAGE_ID}::hunt_token::HUNT_TOKEN`;
      const coinsResp = await suiClient.getCoins({ owner: account.address, coinType });
      const coins = coinsResp.data;
      if (coins.length === 0) throw new Error("No HUNT tokens available. Use the Faucet first!");
      
      const primaryCoin = tx.object(coins[0].coinObjectId);
      if (coins.length > 1) {
        tx.mergeCoins(primaryCoin, coins.slice(1).map(c => tx.object(c.coinObjectId)));
      }
      
      const rewardMist = BigInt(rewardAmount) * 1_000_000_000n;
      const [bountyCoin] = tx.splitCoins(primaryCoin, [rewardMist]);
      
      tx.moveCall({
        target: `${BOUNTY_PACKAGE_ID}::bounty_board::post_bounty`,
        arguments: [
          tx.object(BOUNTY_BOARD_ID),
          bountyCoin,
          tx.pure.address(resolvedTargetId), 
          tx.pure.string('utopia'),
          tx.pure.string(`Reason: Breach of Frontier Peace`),
          tx.object(CLOCK_ID)
        ]
      });
      
      await signAndExecuteTransaction({ transaction: tx });
      showNotify('Bounty Posted Successfully!', 'stamp');
      setTargetName('');
      setRewardAmount('');
      fetchDashboardData();
    } catch (err: any) {
      showNotify(err.message, 'ink');
    } finally {
      setIsPosting(false);
    }
  };

  const executeClaim = async (bountyId: string, kill: UtopiaKill) => {
    setActiveBountyId(bountyId);
    try {
      const tx = new Transaction();
      tx.moveCall({
        target: `${BOUNTY_PACKAGE_ID}::bounty_board::claim_bounty`,
        arguments: [
          tx.object(BOUNTY_BOARD_ID),
          tx.pure.u64(bountyId),
          tx.pure.address(kill.victimId),
          tx.pure.address(kill.killerId),
          tx.pure.string('utopia'), 
          tx.pure.u64(Math.floor(kill.killedAt / 1000))
        ]
      });

      await signAndExecuteTransaction({ transaction: tx });
      showNotify('🎯 JUSTICE DELIVERED! Bounty Claimed.', 'stamp');
      setShowKillPicker(null);
      fetchDashboardData();
    } catch (err: any) {
      showNotify(err.message, 'ink');
    } finally {
      setActiveBountyId(null);
    }
  }

  const handleCancel = async (bountyId: string) => {
    setActiveBountyId(bountyId);
    try {
      const tx = new Transaction();
      tx.moveCall({
        target: `${BOUNTY_PACKAGE_ID}::bounty_board::cancel_bounty`,
        arguments: [
          tx.object(BOUNTY_BOARD_ID),
          tx.pure.u64(bountyId),
        ]
      });

      await signAndExecuteTransaction({ transaction: tx });
      showNotify('Bounty Cancelled. 10% was deducted as fee.', 'ink');
      fetchDashboardData();
    } catch (err: any) {
      showNotify(err.message, 'ink');
    } finally {
      setActiveBountyId(null);
    }
  }

  const sortedBounties = [...bounties]
    .filter(b => !b.claimed) // Hide claimed bounties from the main grid
    .sort((a, b) => {
      if (sortBy === 'reward') return Number(b.reward) - Number(a.reward);
      return Number(b.created_at_sec) - Number(a.created_at_sec);
    });

  return (
    <>
      <header>
        <div className="logo">EVE FRONTIER BOUNTIES</div>
        <div className="header-actions">
          {account && (
            <>
              <div className="hunt-balance-badge" title="Your HUNT Token Balance">
                {huntBalance.toLocaleString()} HUNT
              </div>
              <button 
                className="btn-western btn-mining" 
                onClick={handleFaucet} 
                disabled={isFauceting}
              >
                {isFauceting ? 'MINING...' : 'HUNT FAUCET'}
              </button>
            </>
          )}
          <div className="connect-pill-wrapper">
            <ConnectButton />
          </div>
        </div>
      </header>
      
      {notification.msg && (
        <div className={`notification-overlay ${notification.type}`}>
          {notification.msg}
        </div>
      )}

      {showKillPicker && (
        <div className="modal-overlay">
          <div className="wanted-card" style={{ maxWidth: '600px', width: '90%' }}>
            <div className="wanted-header" style={{ fontSize: '2rem' }}>PROOF OF KILL</div>
            <p style={{ textAlign: 'center', marginBottom: '20px' }}>Select an on-chain kill to claim your bounty:</p>
            <div className="kill-list">
              {recentKills.length === 0 ? (
                <div style={{ padding: '40px', textAlign: 'center' }}>
                  <button className="btn-western" onClick={() => fetchMyKills()}>Refresh Kills</button>
                  <p style={{ marginTop: '10px', fontSize: '0.8rem', opacity: 0.6 }}>No recent kills found on-chain.</p>
                </div>
              ) : (
                recentKills.map(k => (
                  <div key={k?.id || Math.random()} className="kill-item" onClick={() => k && executeClaim(showKillPicker, k)}>
                    <div style={{ color: 'var(--primary-red)', fontWeight: 'bold' }}>
                      {k?.victimName || 'Unknown Victim'}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#555' }}>
                      Time: {k?.killedAt ? new Date(k.killedAt).toLocaleString() : 'Date Unknown'}
                    </div>
                    <div style={{ fontSize: '0.7rem', color: '#777' }}>
                      Killer: {k?.killerName || 'Unknown'}
                    </div>
                    <div style={{ fontSize: '0.6rem', opacity: 0.5 }}>ID: {k?.id}</div>
                  </div>
                ))
              )}
            </div>
            <button className="btn-western btn-cancel" onClick={() => setShowKillPicker(null)}>Close</button>
          </div>
        </div>
      )}

      <main>
        {!account ? (
          <div className="welcome-hero">
            <h1>Welcome to the Frontier</h1>
            <p>Connect your wallet to browse wanted posters or post a bounty.</p>
          </div>
        ) : (
          <>
            <section className="form-panel stacked-layout">
              <h2>Post a Bounty</h2>
              <div className="form-stack">
                <div className="input-group" style={{ position: 'relative' }}>
                  <label>Target Character Name</label>
                  <input 
                    type="text" 
                    className="western-input" 
                    placeholder="Type name (e.g. ramonliao)"
                    value={targetName}
                    onChange={(e) => {
                      setTargetName(e.target.value);
                      if (resolvedTargetId) setResolvedTargetId('');
                    }}
                    onFocus={() => { if (targetName.length >= 2) fetchDashboardData(); }}
                  />
                  {isSearching && <div className="searching-spinner">Searching...</div>}
                  {suggestions.length > 0 && !resolvedTargetId && (
                    <div className="suggestions-dropdown">
                      {suggestions.map(s => (
                        <div key={s.id} className="suggestion-item" onClick={() => { setTargetName(s.name); setResolvedTargetId(s.id); setSuggestions([]); }}>
                          {s.name} <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>({s.id.slice(0,8)}...)</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {resolvedTargetId && (
                    <div className="id-badge">
                       <span style={{opacity: 0.6}}>Verified Target:</span> {truncateAddress(resolvedTargetId)}
                       <button className="btn-clear-target" onClick={(e) => { 
                         e.stopPropagation();
                         setResolvedTargetId(''); 
                         setTargetName(''); 
                       }}>✕</button>
                    </div>
                  )}
                </div>
                <div className="input-group">
                  <label>Reward (HUNT)</label>
                  <input 
                    type="number" 
                    className="western-input" 
                    placeholder="e.g. 1000"
                    value={rewardAmount}
                    onChange={(e) => setRewardAmount(e.target.value)}
                  />
                </div>
                <button className="btn-western btn-submit big-submit" onClick={handlePostBounty} disabled={isPosting}>
                  {isPosting ? 'PUBLISHING...' : 'PUBLISH WANTED'}
                </button>
              </div>
            </section>

            <div className="ticker-wrap">
              <div className="ticker">
                {bounties.slice(0, 8).map(b => (
                  <div key={b.bounty_id.toString()} className="ticker-item">
                    [NEW WANTED] <span>{characterMap[b.target_item_id] || CHARACTER_NAMES[b.target_item_id] || truncateAddress(b.target_item_id)}</span> - ${b.reward.toLocaleString()} HUNT
                  </div>
                ))}
                {bounties.length === 0 && <div className="ticker-item">Waiting for new bounties to be posted in the Frontier...</div>}
              </div>
            </div>

            <section className="controls-row">
              <div className="sort-group">
                <span>SORT BY:</span>
                <button className={`sort-btn ${sortBy === 'date' ? 'active' : ''}`} onClick={() => setSortBy('date')}>DATE</button>
                <button className={`sort-btn ${sortBy === 'reward' ? 'active' : ''}`} onClick={() => setSortBy('reward')}>REWARD</button>
              </div>
              <button 
                className={`refresh-btn ${isProcessing ? 'spinning' : ''}`} 
                title="Refresh Board" 
                onClick={() => fetchDashboardData(true)}
              >
                ↻
              </button>
            </section>

            <h2 className="section-title">WANTED DEAD OR ALIVE</h2>
            
            <div className="grid-board">
              {sortedBounties.length === 0 ? (
                <p style={{ color: 'var(--text-muted)', textAlign: 'center', width: '100%', gridColumn: '1/-1' }}>
                   No bounties currently posted. It's too quiet around here...
                </p>
              ) : (
                sortedBounties.map((b) => (
                  <div key={b.bounty_id.toString()} className="wanted-card">
                    <div className="wanted-header">WANTED</div>
                        <div className="wanted-image-placeholder">
                           {characterMap[b.target_item_id] || CHARACTER_NAMES[b.target_item_id] || truncateAddress(b.target_item_id)}
                        </div>
                        <div className="bounty-target-id" style={{ minHeight: '1.2em' }}>
                          {b.description.replace('Reason: ', '') || b.description}
                        </div>
                        <div className="bounty-target-id" style={{ opacity: 0.6, fontSize: '0.7rem', marginTop: '5px' }}>
                          TARGET ID: {truncateAddress(b.target_item_id)}
                        </div>
                    <div className="bounty-reward">${b.reward.toLocaleString()} HUNT</div>
                    
                    <div className="card-actions">
                      <button 
                        className="btn-western" 
                        style={{ width: '100%' }}
                        onClick={() => { 
                          if (activeBountyId) return;
                          fetchMyKills(b.target_item_id, b.bounty_id).then(kills => {
                            if (kills && kills.length > 0 && !kills.find((k: any) => k.victimId === b.target_item_id)) {
                              setShowKillPicker(b.bounty_id);
                            }
                          });
                        }}
                        disabled={activeBountyId === b.bounty_id}
                      >
                        {activeBountyId === b.bounty_id ? 'PROCESSING...' : 'Prove Kill'}
                      </button>
                      {b.poster === account.address && (
                        <button 
                          className="btn-western btn-cancel" 
                          style={{ width: '100%', marginTop: '10px' }}
                          onClick={() => handleCancel(b.bounty_id)}
                          disabled={activeBountyId === b.bounty_id}
                        >
                          {activeBountyId === b.bounty_id ? 'WITHDRAWING...' : 'Withdraw Bounty'}
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </>
        )}
      </main>
    </>
  );
}

export default App;
