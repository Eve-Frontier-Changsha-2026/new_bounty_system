/// EVE Frontier 赏金猎人系统 — HUNT 代币
///
/// HUNT 是玩家成功完成赏金击杀后获得的奖励代币，类似 Polymarket 的胜利凭证。
/// 采用 Sui 的 One-Time Witness (OTW) 模式铸造，铸造权由 BountyBoard 持有。
/// 每次成功领赏固定获得 100 HUNT（精度 9，即 100_000_000_000 MIST）。
module eve_oracle::hunt_token;

use sui::coin;

// === OTW 结构体（必须与模块名完全一致，全大写）===
public struct HUNT_TOKEN has drop {}

// === 常量 ===
/// 每次成功领赏获得的 HUNT 数量（100 HUNT，精度 9）
const HUNT_PER_CLAIM: u64 = 100_000_000_000;

// === 初始化 ===

/// 模块发布时自动调用：铸造 HUNT 代币元数据，并将 TreasuryCap 发送给发布者
fun init(witness: HUNT_TOKEN, ctx: &mut TxContext) {
    let (treasury_cap, metadata) = coin::create_currency(
        witness,
        9,                          // 精度（小数位数）
        b"HUNT",                    // 代币符号
        b"HUNT Token",              // 代币全称
        b"EVE Frontier Bounty Hunt Reward. Earned by proving kills on-chain.", // 描述
        option::none(),             // 图标 URL（可后续设置）
        ctx,
    );
    // 将 TreasuryCap 转给发布者，由 BountyBoard 持有后移交
    transfer::public_transfer(treasury_cap, ctx.sender());
    // 冻结 Metadata（元数据上链后不可变）
    transfer::public_freeze_object(metadata);
}


/// 查看每次领赏获得的 HUNT 数量
public fun hunt_per_claim(): u64 { HUNT_PER_CLAIM }

#[test_only]
public fun init_for_testing(ctx: &mut TxContext) {
    init(HUNT_TOKEN {}, ctx);
}
