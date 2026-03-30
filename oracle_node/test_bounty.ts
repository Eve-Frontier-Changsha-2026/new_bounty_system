/**
 * EVE Bounty 系统端到端测试脚本
 * 
 * 测试数据（真实链上数据）：
 *   sun (击杀者)   : item_id=2112000175, tenant="utopia"
 *   ramonliao (目标): item_id=2112000187, tenant="utopia"
 *   killmail       : killer=2112000175, victim=2112000187, ts=1774426597
 *
 * 使用 PTB 一笔交易完成：splitCoins → post_bounty → claim_bounty
 * 
 * 注意：tenant "utopia" 的 u32 表示法为 bytes ASCII: u=117,t=116,o=111,p=112,i=105,a=97
 * 但合约里 target_tenant 是 u32，而 KillMail 里 tenant 是 String。
 * 为了测试，bounty_board 改为用 String 存储 tenant（避免类型转换）。
 * 
 * 运行：npx tsx test_bounty.ts
 */

import 'dotenv/config';
import { SuiClient } from '@mysten/sui/client';
import { Transaction } from '@mysten/sui/transactions';
import { Ed25519Keypair } from '@mysten/sui/keypairs/ed25519';

// ============================================================
// 链上已知地址（testnet）
// ============================================================
const BOUNTY_PACKAGE = '0x8cf2c4fa916f9c5b4948ea83b442f3c045863cdb55b6756bee2de086ab89dd93';
const BOUNTY_BOARD   = '0x218b69421821920845b242c9ba6ca8c56777c218c184b6358c71ed9c03a7b2c6';
const CLOCK          = '0x0000000000000000000000000000000000000000000000000000000000000006';

// KillMail 链上数据（已验证）
const KILLMAIL_VICTIM_ITEM_ID  = 2112000187n;  // ramonliao
const KILLMAIL_KILLER_ITEM_ID  = 2112000175n;  // sun
const KILLMAIL_TENANT          = 'utopia';      // 合约用 String 存储
const KILL_TIMESTAMP_SEC       = 1774426597n;

// 悬赏目标（ramonliao）
const TARGET_ITEM_ID = 2112000187n;
const TARGET_TENANT  = 'utopia';

// 赏金金额：0.5 SUI
const REWARD_MIST = 500_000_000n;

async function main() {
  // 使用 oracle_node/.env 里的私钥（sun 的钱包）
  const privateKey = process.env.ORACLE_PRIVATE_KEY;
  if (!privateKey) throw new Error('Set ORACLE_PRIVATE_KEY in .env');

  const keypair  = Ed25519Keypair.fromSecretKey(privateKey);
  const sender   = keypair.getPublicKey().toSuiAddress();
  const client   = new SuiClient({ url: 'https://fullnode.testnet.sui.io:443' });

  console.log(`\n🚀 Testing bounty flow as: ${sender}`);

  // ============================================================
  // 步骤 1：发布赏金（post_bounty）
  // ============================================================
  console.log('\n📌 Step 1: Post bounty targeting ramonliao (item_id=2112000187)...');
  const postTx = new Transaction();
  const [rewardCoin] = postTx.splitCoins(postTx.gas, [REWARD_MIST]);

  postTx.moveCall({
    target: `${BOUNTY_PACKAGE}::bounty_board::post_bounty`,
    arguments: [
      postTx.object(BOUNTY_BOARD),
      rewardCoin,
      postTx.pure.u64(TARGET_ITEM_ID),
      postTx.pure.string(TARGET_TENANT),
      postTx.pure.string('Bounty: 0.5 SUI reward for killing ramonliao!'),
      postTx.object(CLOCK),
    ],
  });

  const postResult = await client.signAndExecuteTransaction({
    transaction: postTx,
    signer: keypair,
    options: { showEvents: true, showEffects: true },
  });

  if (postResult.effects?.status?.status !== 'success') {
    throw new Error(`post_bounty failed: ${JSON.stringify(postResult.effects?.status)}`);
  }

  // 从事件中读取 bounty_id
  const postedEvent = postResult.events?.find(e => e.type.includes('BountyPostedEvent'));
  const bountyId = (postedEvent?.parsedJson as any)?.bounty_id ?? 0;
  console.log(`✅ Bounty posted! bounty_id=${bountyId} tx=${postResult.digest}`);

  // ============================================================
  // 步骤 2：领取赏金（claim_bounty）
  // ============================================================
  console.log(`\n🎯 Step 2: Claim bounty #${bountyId} with killmail proof...`);
  const claimTx = new Transaction();

  claimTx.moveCall({
    target: `${BOUNTY_PACKAGE}::bounty_board::claim_bounty`,
    arguments: [
      claimTx.object(BOUNTY_BOARD),
      claimTx.pure.u64(bountyId),
      claimTx.pure.u64(KILLMAIL_VICTIM_ITEM_ID),
      claimTx.pure.u64(KILLMAIL_KILLER_ITEM_ID),
      claimTx.pure.string(KILLMAIL_TENANT),
      claimTx.pure.u64(KILL_TIMESTAMP_SEC),
    ],
  });

  const claimResult = await client.signAndExecuteTransaction({
    transaction: claimTx,
    signer: keypair,
    options: { showEvents: true, showEffects: true, showBalanceChanges: true },
  });

  if (claimResult.effects?.status?.status !== 'success') {
    throw new Error(`claim_bounty failed: ${JSON.stringify(claimResult.effects?.status)}`);
  }

  const claimedEvent = claimResult.events?.find(e => e.type.includes('BountyClaimedEvent'));
  const ev = claimedEvent?.parsedJson as any;
  console.log(`✅ Bounty claimed!`);
  console.log(`   tx digest : ${claimResult.digest}`);
  console.log(`   reward SUI: ${Number(ev?.reward_mist ?? 0) / 1e9} SUI`);
  console.log(`   HUNT minted: ${Number(ev?.hunt_minted ?? 0) / 1e9} HUNT`);

  console.log('\n🎉 End-to-end bounty test PASSED!');
  console.log(`\nView on Suiscan:`);
  console.log(`  Post : https://suiscan.xyz/testnet/tx/${postResult.digest}`);
  console.log(`  Claim: https://suiscan.xyz/testnet/tx/${claimResult.digest}`);
}

main().catch(e => {
  console.error('❌ Test failed:', e.message);
  process.exit(1);
});
