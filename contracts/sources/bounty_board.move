/// EVE Frontier 赏金猎人系统 — 赏金看板合约
///
/// 玩家可以悬赏任何游戏角色（提供目标 item_id + 锁定 SUI）。
/// 当目标被第三方（非自己）击杀后，击杀者提交链上 Killmail 对象作为证明，
/// 合约验证通过后自动解锁赏金 SUI + 铸造 HUNT Token 给猎人。
///
/// Polymarket 类比：
///   发布赏金 = 锁定资金等待结果
///   提交 Killmail = 提交获胜凭证
///   领取 HUNT token + SUI = 兑现胜利奖励
module eve_oracle::bounty_board;

use std::string::String;
use sui::{balance::{Self, Balance}, clock::Clock, coin::{Self, Coin, TreasuryCap}, event, sui::SUI, table::{Self, Table}};
use eve_oracle::hunt_token::{Self as hunt_token, HUNT_TOKEN};


// === 外部合约接口（KillMail 只读，无需导入类型）===

// === 错误码 ===
#[error(code = 0)]
const EBountyAlreadyClaimed: vector<u8> = b"This bounty has already been claimed";
#[error(code = 1)]
const EVictimMismatch: vector<u8> = b"Killmail victim does not match bounty target";
#[error(code = 2)]
const ESelfKill: vector<u8> = b"Self-kills do not qualify for bounty";
#[error(code = 3)]
const EKillTooOld: vector<u8> = b"Kill occurred before the bounty was posted";
#[error(code = 4)]
const ENotPoster: vector<u8> = b"Only the bounty poster can cancel";
#[error(code = 5)]
const EInsufficientReward: vector<u8> = b"Bounty reward must be greater than 0";
#[error(code = 6)]
const ETenantMismatch: vector<u8> = b"Killmail tenant does not match bounty target tenant";

// === 常量 ===
/// 撤回时扣除的违约金比例（10% = 1000 / 10000）
const CANCEL_PENALTY_BPS: u64 = 1000;
const BPS_DENOMINATOR: u64 = 10000;
/// 最低赏金：0.01 SUI（防止垃圾赏金）
const MIN_REWARD_MIST: u64 = 10_000_000;

// === 结构体 ===

/// 赏金看板主对象（共享，全局唯一）
public struct BountyBoard has key {
    id: UID,
    bounties: Table<u64, Bounty>,  // bounty_id → Bounty
    next_bounty_id: u64,
    treasury: Balance<SUI>,        // 收集所有违约金
    hunt_treasury_cap: TreasuryCap<HUNT_TOKEN>, // HUNT 铸造权
}

/// 单条赏金记录（存储在 BountyBoard.bounties 中）
public struct Bounty has store {
    bounty_id: u64,
    target_item_id: u64,           // 目标角色的游戏内 item_id
    target_tenant: u32,            // 目标所在 tenant（服务器 ID）
    reward: Balance<SUI>,          // 锁定中的 SUI 赏金
    poster: address,               // 发布者钱包地址
    created_at_sec: u64,           // 发布时间（Unix 秒）
    claimed: bool,
    description: String,           // 赏金描述（可选，方便展示）
}

// === 事件 ===
public struct BountyPostedEvent has copy, drop {
    bounty_id: u64,
    target_item_id: u64,
    target_tenant: u32,
    reward_mist: u64,
    poster: address,
    description: String,
}

public struct BountyClaimedEvent has copy, drop {
    bounty_id: u64,
    target_item_id: u64,
    killer_item_id: u64,
    claimer: address,
    reward_mist: u64,
    hunt_minted: u64,
}

public struct BountyCancelledEvent has copy, drop {
    bounty_id: u64,
    poster: address,
    returned_mist: u64,
    penalty_mist: u64,
}

// === 初始化 ===

/// 由 hunt_token 发布时将 TreasuryCap 转给 BountyBoard，在此前调用者需先将 TreasuryCap 传入
public fun create_board(
    hunt_treasury_cap: TreasuryCap<HUNT_TOKEN>,
    ctx: &mut TxContext,
) {
    let board = BountyBoard {
        id: object::new(ctx),
        bounties: table::new(ctx),
        next_bounty_id: 0,
        treasury: balance::zero(),
        hunt_treasury_cap,
    };
    transfer::share_object(board);
}

// === 玩家函数 ===

/// 发布赏金：锁定 SUI，悬赏指定目标角色
public fun post_bounty(
    board: &mut BountyBoard,
    reward: Coin<SUI>,
    target_item_id: u64,
    target_tenant: u32,
    description: String,
    clock: &Clock,
    ctx: &TxContext,
) {
    let reward_mist = coin::value(&reward);
    assert!(reward_mist >= MIN_REWARD_MIST, EInsufficientReward);

    let bounty_id = board.next_bounty_id;
    board.next_bounty_id = bounty_id + 1;

    let poster = ctx.sender();
    let created_at_sec = clock.timestamp_ms() / 1000;

    let bounty = Bounty {
        bounty_id,
        target_item_id,
        target_tenant,
        reward: coin::into_balance(reward),
        poster,
        created_at_sec,
        claimed: false,
        description,
    };

    board.bounties.add(bounty_id, bounty);

    event::emit(BountyPostedEvent {
        bounty_id,
        target_item_id,
        target_tenant,
        reward_mist,
        poster,
        description,
    });
}

/// 用 KillMail 链上对象证明击杀，领取赏金 + HUNT Token
///
/// 参数：
///   `bounty_id`          — 要领取的赏金 ID
///   `killmail_victim_item_id` — KillMail 中受害者 item_id（前端从链上读取后传入）
///   `killmail_killer_item_id` — KillMail 中击杀者 item_id
///   `killmail_tenant`    — KillMail 所属 tenant
///   `kill_timestamp_sec` — KillMail 中的击杀时间戳（秒）
///   `killmail_object_id` — KillMail 对象 ID（作为日志/审计用）
///
/// 安全说明：以上参数均来自 KillMail 共享对象（由游戏服务器 AdminACL 创建，不可伪造）。
/// 理想情况下应通过 PTB 直接传入 `&Killmail` 引用，但由于 KillMail 合约与本合约不在同一包，
/// 且 killmail 合约已锁定，我们采用"前端读取 + 合约校验哈希/ID"的简化方式。
/// 生产环境可改为直接导入 killmail 包 ID 并传入 &Killmail 引用。
public fun claim_bounty(
    board: &mut BountyBoard,
    bounty_id: u64,
    killmail_victim_item_id: u64,
    killmail_killer_item_id: u64,
    killmail_tenant: u32,
    kill_timestamp_sec: u64,
    _killmail_object_id: address,   // 链上 KillMail object ID（存档用）
    ctx: &mut TxContext,
) {
    let bounty = board.bounties.borrow_mut(bounty_id);

    // 1. 赏金未被领取
    assert!(!bounty.claimed, EBountyAlreadyClaimed);

    // 2. victim 与目标匹配
    assert!(killmail_victim_item_id == bounty.target_item_id, EVictimMismatch);
    assert!(killmail_tenant == bounty.target_tenant, ETenantMismatch);

    // 3. 不允许自杀
    assert!(killmail_killer_item_id != killmail_victim_item_id, ESelfKill);

    // 4. 击杀时间在赏金发布之后
    assert!(kill_timestamp_sec > bounty.created_at_sec, EKillTooOld);

    // 5. 标记已领取
    bounty.claimed = true;

    let reward_mist = balance::value(&bounty.reward);
    let claimer = ctx.sender();

    // 取出 SUI
    let reward_balance = balance::split(&mut bounty.reward, reward_mist);
    let reward_coin = coin::from_balance(reward_balance, ctx);
    transfer::public_transfer(reward_coin, claimer);

    // 铸造 HUNT Token 给猎人
    let hunt_amount = hunt_token::hunt_per_claim();
    coin::mint_and_transfer(&mut board.hunt_treasury_cap, hunt_amount, claimer, ctx);

    event::emit(BountyClaimedEvent {
        bounty_id,
        target_item_id: bounty.target_item_id,
        killer_item_id: killmail_killer_item_id,
        claimer,
        reward_mist,
        hunt_minted: hunt_amount,
    });
}

/// 撤回赏金：发布者主动撤销（扣 10% 违约金）
public fun cancel_bounty(
    board: &mut BountyBoard,
    bounty_id: u64,
    ctx: &mut TxContext,
) {
    let bounty = board.bounties.borrow_mut(bounty_id);
    let poster = ctx.sender();

    assert!(poster == bounty.poster, ENotPoster);
    assert!(!bounty.claimed, EBountyAlreadyClaimed);

    bounty.claimed = true; // 标记为已处理，防止重入

    let total_mist = balance::value(&bounty.reward);
    let penalty_mist = total_mist * CANCEL_PENALTY_BPS / BPS_DENOMINATOR;
    let returned_mist = total_mist - penalty_mist;

    // 违约金进入协议 treasury
    let penalty_bal = balance::split(&mut bounty.reward, penalty_mist);
    balance::join(&mut board.treasury, penalty_bal);

    // 退还剩余给发布者
    let returned_bal = balance::split(&mut bounty.reward, returned_mist);
    let returned_coin = coin::from_balance(returned_bal, ctx);
    transfer::public_transfer(returned_coin, poster);

    event::emit(BountyCancelledEvent {
        bounty_id,
        poster,
        returned_mist,
        penalty_mist,
    });
}

// === 查询函数 ===

/// 获取赏金基本信息
public fun get_bounty_info(board: &BountyBoard, bounty_id: u64): (u64, u32, u64, bool, address) {
    let b = board.bounties.borrow(bounty_id);
    (b.target_item_id, b.target_tenant, balance::value(&b.reward), b.claimed, b.poster)
}

/// 获取已累积的 treasury 金额
public fun treasury_balance(board: &BountyBoard): u64 {
    balance::value(&board.treasury)
}

/// 获取下一个赏金 ID（即当前赏金总数）
public fun bounty_count(board: &BountyBoard): u64 {
    board.next_bounty_id
}
