import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

dotenv.config();

const BOUNTY_BOARD_ID = "0x52be8e1628d030fa9f46d4ab49faae14a14407666ee79adc6e2da25c070d993f";
const EVE_KILLMAIL_REGISTRY = "0xa92de75fde403a6ccfcb1d5a380f79befaed9f1a2210e10f1c5867a4cd82b84e";
const EVE_PACKAGE_ID = "0xd12a70c74c1e759445d6f209b01d43d860e97fcf2ef72ccbbd00afd828043f75";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

const RPC_ENDPOINTS = [
  'https://fullnode.testnet.sui.io:443',
  'https://sui-testnet.public.blastapi.io',
  'https://testnet.suiet.app/rpc'
];

async function getSuiClient() {
  for (const url of RPC_ENDPOINTS) {
    try {
      const client = new SuiJsonRpcClient({ url, network: 'testnet' });
      await client.getRpcApiVersion();
      return client;
    } catch (e) {}
  }
  throw new Error('All RPCs down');
}

async function getSyncState(key: string) {
  const { data } = await supabase.from('sync_state').select('last_cursor').eq('id', key).single();
  return data?.last_cursor ? JSON.parse(data.last_cursor) : null;
}

async function saveSyncState(key: string, cursor: any) {
  if (!cursor) return;
  await supabase.from('sync_state').upsert({ id: key, last_cursor: JSON.stringify(cursor), updated_at: new Date().toISOString() });
}

async function syncNewUsers() {
  console.log(`[${new Date().toLocaleTimeString()}] 🎭 Checking for new pilots...`);
  const suiClient = await getSuiClient();
  const stateKey = 'character_events';
  let cursor = await getSyncState(stateKey);
  const userMap: Record<string, any> = {};

  // 1. Fetch character creation events
  let hasNextPage = true;
  let batchCursor = cursor;
  while (hasNextPage) {
    const { data, nextCursor, hasNextPage: hnp } = await suiClient.queryEvents({
      query: { MoveEventType: `${EVE_PACKAGE_ID}::character::CharacterCreatedEvent` },
      cursor: batchCursor,
      order: batchCursor ? 'ascending' : 'descending', 
      limit: 150
    });
    
    data.forEach((ev: any) => {
      const d = ev.parsedJson;
      userMap[d.character_id] = { character_id: d.character_id, character_name: 'Unknown Pilot', sui_address: d.character_address };
    });
    
    batchCursor = nextCursor;
    hasNextPage = hnp;
    if (nextCursor) await saveSyncState(stateKey, nextCursor);
    if (!hasNextPage) break;
  }

  // 2. Refresh names (Scan Metadata events - ideally we should use a separate cursor for names, but for now we'll do a larger batch)
  if (Object.keys(userMap).length > 0) {
    let nameCursor = null;
    let nameHasNext = true;
    while (nameHasNext) {
       const metadataEvents = await suiClient.queryEvents({
          query: { MoveEventType: `${EVE_PACKAGE_ID}::metadata::MetadataChangedEvent` },
          cursor: nameCursor,
          order: 'descending', // Newest first for names
          limit: 100
       });
       metadataEvents.data.forEach((ev: any) => {
         const d = ev.parsedJson;
         if (userMap[d.assembly_id] && userMap[d.assembly_id].character_name === 'Unknown Pilot') {
           userMap[d.assembly_id].character_name = d.name;
         }
       });
       nameHasNext = metadataEvents.hasNextPage && metadataEvents.data.length > 0;
       nameCursor = metadataEvents.nextCursor;
       if (Object.values(userMap).every(u => u.character_name !== 'Unknown Pilot')) break;
    }

    const users = Object.values(userMap).map(u => {
      if (u.character_name === 'Unknown Pilot') {
        const { character_name, ...rest } = u;
        return rest;
      }
      return u;
    });

    await supabase.from('users_info').upsert(users, { onConflict: 'character_id' });
    console.log(`🤠 Indexed/Updated ${users.length} pilots.`);
  }
}

async function syncNewKillmails() {
  console.log(`[${new Date().toLocaleTimeString()}] 📡 Checking for new killmails (Paginated)...`);
  const suiClient = await getSuiClient();
  
  let hasNextPage = true;
  let cursor = null;
  let processed = 0;

  while (hasNextPage) {
    const fields: any = await suiClient.getDynamicFields({ parentId: EVE_KILLMAIL_REGISTRY, cursor, limit: 100 });
    const kills = [];

    for (const field of fields.data) {
      const killId = (field.name.value as any).pos0;
      if (!killId) continue;

      // Local check first
      const { data: existing } = await supabase.from('killmails').select('kill_id').eq('kill_id', killId).single();
      if (existing) continue;

      try {
        const object = await suiClient.getObject({ id: killId, options: { showContent: true } });
        if (object.data?.content?.dataType === 'moveObject') {
          const f = object.data.content.fields as any;
          const ts = Number(f.kill_timestamp);
          const date = ts > 1000000000000 ? new Date(ts) : new Date(ts * 1000);
          kills.push({ 
            kill_id: killId, 
            victim_id: f.victim_id, 
            killer_id: f.killer_id, 
            killed_at: date.toISOString(), 
            tenant_id: 'frontier', 
            location_id: f.solar_system_id 
          });
        }
      } catch (e) {
        console.error(`Failed to fetch kill ${killId}`, e);
      }
    }

    if (kills.length > 0) {
      await supabase.from('killmails').upsert(kills, { onConflict: 'kill_id' });
      console.log(`🎯 Registered ${kills.length} new kills in this batch.`);
    }

    processed += fields.data.length;
    hasNextPage = fields.hasNextPage;
    cursor = fields.nextCursor;
    if (processed > 1000) break; // Safety cap per run
  }
}

async function syncNewBounties() {
  console.log(`[${new Date().toLocaleTimeString()}] 💰 Checking for new/updated bounties...`);
  const suiClient = await getSuiClient();
  let hasNextPage = true;
  let cursor = null;
  
  while (hasNextPage) {
    const fields: any = await suiClient.getDynamicFields({ parentId: BOUNTY_BOARD_ID, cursor, limit: 100 });
    const bounties = [];

    for (const field of fields.data) {
      if (field.name.type.includes('u64')) {
        const object = await suiClient.getObject({ id: field.objectId, options: { showContent: true } });
        if (object.data?.content?.dataType === 'moveObject') {
          const f = (object.data.content.fields as any).value.fields;
          bounties.push({
            bounty_id: f.bounty_id,
            target_id: f.target_item_id,
            reward_amount: Number(f.reward) / 1_000_000_000,
            poster_address: f.poster,
            is_claimed: f.claimed,
            bounty_reason: f.description,
            created_at_sec: Number(f.created_at_sec)
          });
        }
      }
    }

    if (bounties.length > 0) {
      await supabase.from('bounties').upsert(bounties, { onConflict: 'bounty_id' });
    }
    
    hasNextPage = fields.hasNextPage;
    cursor = fields.nextCursor;
  }
}

async function loop() {
  while (true) {
    try {
      await syncNewUsers();
      await syncNewKillmails();
      await syncNewBounties();
    } catch (e) {
      console.error('⚠️ Loop Error:', e);
    }
    await new Promise(r => setTimeout(r, 45000)); // Poll every 45s
  }
}

console.log('🚀 EVE Frontier Continuous Indexer Starting (Paginated Mode)...');
loop();
