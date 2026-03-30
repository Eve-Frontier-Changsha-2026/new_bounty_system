import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
dotenv.config();

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

const sql = `
  CREATE TABLE IF NOT EXISTS public.sync_state (
      id TEXT PRIMARY KEY,
      last_cursor JSONB,
      updated_at TIMESTAMPTZ DEFAULT NOW()
  );
  ALTER TABLE public.users_info DISABLE ROW LEVEL SECURITY;
  ALTER TABLE public.killmails DISABLE ROW LEVEL SECURITY;
  ALTER TABLE public.bounties DISABLE ROW LEVEL SECURITY;
  ALTER TABLE public.sync_state DISABLE ROW LEVEL SECURITY;
`;

async function main() {
  try {
    const { error } = await supabase.rpc('execute_sql', { sql });
    if (error) {
      console.warn('❌ RPC "execute_sql" failed. You must manually run this SQL in your Supabase Dashboard:');
      console.log(sql);
    } else {
      console.log('✅ RLS Disabled Successfully.');
    }
  } catch (e) {
    console.warn('❌ Schema update error. Recommendation: Manually run SQL.');
  }
}

main();
