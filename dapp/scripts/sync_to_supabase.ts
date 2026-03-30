import { SuiJsonRpcClient, getJsonRpcFullnodeUrl } from '@mysten/sui/jsonRpc';
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';

dotenv.config();

const BOUNTY_BOARD_ID = "0x52be8e1628d030fa9f46d4ab49faae14a14407666ee79adc6e2da25c070d993f";
const EVE_KILLMAIL_REGISTRY = "0xa92de75fde403a6ccfcb1d5a380f79befaed9f1a2210e10f1c5867a4cd82b84e";
const EVE_OBJECT_REGISTRY = "0xc2b969a72046c47e24991d69472afb2216af9e91caf802684514f39706d7dc57";

const SUPABASE_URL = process.env.SUPABASE_URL!;
const SUPABASE_SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY!;

const RPC_ENDPOINTS = [
  'https://fullnode.testnet.sui.io:443',
  'https://sui-testnet.public.blastapi.io',
  'https://testnet.suiet.app/rpc'
];

async function getSuiClient() {
  for (const url of RPC_ENDPOINTS) {
    try {
      const client = new SuiJsonRpcClient({ 
        url,
        network: 'testnet' 
      });
      await client.getRpcApiVersion();
      console.log(`📡 Connected to RPC: ${url}`);
      return client;
    } catch (e) {
      console.warn(`⚠️ Failed to connect to ${url}, trying next...`);
    }
  }
  throw new Error('All RPC endpoints failed');
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

async function syncBounties() {
  console.log('🤠 Synchronizing Bounties to Supabase...');
  try {
    const suiClient = await getSuiClient();
    const fields = await suiClient.getDynamicFields({ parentId: BOUNTY_BOARD_ID });
    const bounties = [];

    for (const field of fields.data) {
      if (field.name.type.includes('u64')) {
        const object = await suiClient.getObject({
          id: field.objectId,
          options: { showContent: true }
        });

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
      const { error } = await supabase.from('bounties').upsert(bounties, { onConflict: 'bounty_id' });
      if (error) throw error;
      console.log(`✅ ${bounties.length} Bounties synced.`);
    }
  } catch (err) {
    console.error('❌ Bounties Sync Failed:', err);
  }
}

async function syncUsersInfo() {
  console.log('🎭 Scouring ALL blockchain events for player profiles (Paginated)...');
  try {
    const suiClient = await getSuiClient();
    const userMap: Record<string, { sui_address: string; character_name: string; character_id: string }> = {};

    // 1. Fetch ALL CharacterCreated Events
    let hasNextPage = true;
    let cursor = null;
    while (hasNextPage) {
      const creationEvents: any = await suiClient.queryEvents({
        query: { MoveEventType: '0xd12a70c74c1e759445d6f209b01d43d860e97fcf2ef72ccbbd00afd828043f75::character::CharacterCreatedEvent' },
        cursor,
        limit: 100
      });
      creationEvents.data.forEach((ev: any) => {
        const data = ev.parsedJson;
        userMap[data.character_id] = {
          sui_address: data.character_address,
          character_name: 'Unknown Pilot',
          character_id: data.character_id
        };
      });
      hasNextPage = creationEvents.hasNextPage;
      cursor = creationEvents.nextCursor;
    }
    console.log(`📦 Found ${Object.keys(userMap).length} Character creation events.`);

    // 2. Fetch ALL MetadataChanged Events
    hasNextPage = true;
    cursor = null;
    let nameCount = 0;
    while (hasNextPage) {
      const metadataEvents: any = await suiClient.queryEvents({
        query: { MoveEventType: '0xd12a70c74c1e759445d6f209b01d43d860e97fcf2ef72ccbbd00afd828043f75::metadata::MetadataChangedEvent' },
        cursor,
        limit: 50 // Try smaller limit
      });
      console.log(`📡 Scanned ${metadataEvents.data.length} character names (Cursor: ${cursor})...`);
      metadataEvents.data.forEach((ev: any) => {
        const data = ev.parsedJson;
        if (userMap[data.assembly_id]) {
          userMap[data.assembly_id].character_name = data.name;
          nameCount++;
        }
      });
      hasNextPage = metadataEvents.hasNextPage;
      cursor = metadataEvents.nextCursor;
    }
    console.log(`🏷️  Mapped ${nameCount} Character names.`);

    // Convert userMap to array (155 records)
    const users = Object.values(userMap);

    if (users.length > 0) {
      console.log(`🌵 Upserting ${users.length} character profiles...`);
      const { error } = await supabase.from('users_info').upsert(users, { onConflict: 'character_id' });
      if (error) throw error;
      console.log(`✅ ${users.length} Live player profiles synced (Character-Centric).`);
    } else {
      console.log('⚠️ No character events found on this RPC range.');
    }
  } catch (err) {
    console.error('❌ Users Sync Failed:', err);
  }
}

async function syncKillmails() {
  console.log('📡 Indexing official EVE Killmails directly from Blockchain...');
  try {
    const suiClient = await getSuiClient();
    const fields = await suiClient.getDynamicFields({ parentId: EVE_KILLMAIL_REGISTRY, limit: 100 });
    const kills = [];

    for (const field of fields.data) {
      const killId = (field.name.value as any).pos0;
      if (killId) {
        const object = await suiClient.getObject({
          id: killId,
          options: { showContent: true }
        });

        if (object.data?.content?.dataType === 'moveObject') {
          const f = object.data.content.fields as any;
          const ts = Number(f.kill_timestamp);
          const date = ts > 1000000000000 ? new Date(ts) : new Date(ts * 1000);
          
          kills.push({
            kill_id: killId,
            victim_id: f.victim_id,
            killer_id: f.killer_id,
            killed_at: date.toISOString(),
            tenant_id: 'frontier-chain',
            location_id: f.solar_system_id
          });
        }
      }
    }

    if (kills.length > 0) {
      const { error } = await supabase.from('killmails').upsert(kills, { onConflict: 'kill_id' });
      if (error) throw error;
      console.log(`✅ ${kills.length} Killmails synced from chain.`);
    }
  } catch (err) {
    console.error('❌ Killmails Sync Failed:', err);
  }
}

async function main() {
  await syncBounties();
  await syncUsersInfo();
  await syncKillmails();
  console.log('⚓️ All sync tasks completed.');
}

main();
