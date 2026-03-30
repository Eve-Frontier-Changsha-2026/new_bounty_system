import { SuiJsonRpcClient } from '@mysten/sui/jsonRpc';
import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const EVE_PACKAGE_ID = "0xd12a70c74c1e759445d6f209b01d43d860e97fcf2ef72ccbbd00afd828043f75";
const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);
const RPC = 'https://fullnode.testnet.sui.io:443';

async function main() {
  console.log('🕵️ Deep Historical Repair for "Unknown Pilot" entries...');
  const suiClient = new SuiJsonRpcClient({ url: RPC, network: 'testnet' });

  const nameMap: Record<string, string> = {};
  let hasNextPage = true;
  let cursor = null;
  let scannedCount = 0;

  console.log('📡 Starting full scan of MetadataChangedEvent history...');
  while (hasNextPage && scannedCount < 5000) {
    const events: any = await suiClient.queryEvents({
      query: { MoveEventType: `${EVE_PACKAGE_ID}::metadata::MetadataChangedEvent` },
      cursor,
      order: 'ascending',
      limit: 100
    });
    
    events.data.forEach((ev: any) => {
      const d = ev.parsedJson;
      // Overwrite with newer names if same ID appears twice
      nameMap[d.assembly_id] = d.name;
    });

    scannedCount += events.data.length;
    hasNextPage = events.hasNextPage && events.data.length > 0;
    cursor = events.nextCursor;
    if (scannedCount % 500 === 0) console.log(`📡 Scanned ${scannedCount} events...`);
  }

  console.log(`📦 Found ${Object.keys(nameMap).length} unique pilot names in history.`);

  const { data: orphans } = await supabase.from('users_info').select('*').eq('character_name', 'Unknown Pilot');
  if (!orphans) return;

  const updates = orphans.map(o => {
    if (nameMap[o.character_id]) {
        console.log(`🎯 Found Name: ${o.character_id} -> ${nameMap[o.character_id]}`);
        return { ...o, character_name: nameMap[o.character_id] };
    }
    return null;
  }).filter(Boolean);

  if (updates.length > 0) {
    console.log(`🌵 Restoring ${updates.length} pilots to Supabase...`);
    //@ts-ignore
    const { error } = await supabase.from('users_info').upsert(updates, { onConflict: 'character_id' });
    if (error) console.error(error);
    else console.log('✅ Deep Repair Complete.');
  } else {
    console.log('✅ All "Unknown Pilots" in DB are already resolved or remain unknown in history.');
  }
}

main();
