<p align="center">
  <img src="https://img.shields.io/badge/Blockchain-Sui_Testnet-blue?style=for-the-badge&logo=data:image/png;base64," alt="Sui" />
  <img src="https://img.shields.io/badge/Language-Move-orange?style=for-the-badge" alt="Move" />
  <img src="https://img.shields.io/badge/Frontend-React_+_Vite-61DAFB?style=for-the-badge&logo=react" alt="React" />
  <img src="https://img.shields.io/badge/Backend-Supabase-3ECF8E?style=for-the-badge&logo=supabase" alt="Supabase" />
  <img src="https://img.shields.io/badge/License-MIT-green?style=for-the-badge" alt="License" />
</p>

<h1 align="center">🤠 FRONTIER JUSTICE</h1>
<h3 align="center">A Fully Decentralized, Trustless Bounty Board for EVE Frontier</h3>
<p align="center"><em>The Wild West of the Cosmos — 100% On-Chain</em></p>

---

## ✨ Project Highlights

| Feature | Description |
|---|---|
| **100% On-Chain Logic** | All bounty lifecycle (post, claim, cancel) is enforced by Move smart contracts on Sui. Zero off-chain trust required. |
| **Real Blockchain Oracle** | Integrates with EVE Frontier's on-chain `Killmail` objects to cryptographically verify kills — no self-reporting. |
| **Custom ERC-20 Token ($HUNT)** | A native utility token automatically minted as a reward to bounty hunters upon successful claim. |
| **24/7 Autonomous Indexer** | A stateful Node.js daemon (PM2-managed) continuously syncs blockchain events to Supabase for instant queries. |
| **Cinematic Presentation UI** | A Red Dead Redemption 2-inspired landing page with scroll-based cinematic transitions for roadshow demos. |
| **Anti-Gaming Mechanics** | 10% cancellation penalty prevents spam. Time-lock validation prevents claiming with pre-existing kills. |

---

## 🏗️ System Architecture

```
┌─────────────────────────────────────────────────────────────┐
│                    Sui Blockchain (Testnet)                  │
│                                                             │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ bounty_board │  │  hunt_token  │  │  oracle_feed /    │  │
│  │    .move      │  │    .move      │  │  oracle_registry │  │
│  └──────┬───────┘  └──────┬───────┘  └──────────────────┘  │
│         │                 │                                  │
│  ┌──────┴─────────────────┴──────────────────────────────┐  │
│  │              EVE Frontier World Engine                 │  │
│  │         (Killmail Registry / Character Registry)       │  │
│  └───────────────────────────────────────────────────────┘  │
└──────────────────────────┬──────────────────────────────────┘
                           │
              ┌────────────┴────────────┐
              │   Node.js Indexer       │
              │   (PM2 · 24/7 Daemon)   │
              │   watch_sync.ts         │
              └────────────┬────────────┘
                           │
              ┌────────────┴────────────┐
              │      Supabase           │
              │  (PostgreSQL + REST)    │
              │  users_info / killmails │
              │  bounties / sync_state  │
              └────────────┬────────────┘
                           │
         ┌─────────────────┴──────────────────┐
         │                                    │
┌────────┴────────┐              ┌────────────┴──────────┐
│  Bounty DApp    │              │  Landing Page         │
│  (React + Vite) │              │  (RDR2 Roadshow)      │
│  dapp/          │              │  landing/             │
└─────────────────┘              └───────────────────────┘
```

---

## 📦 Project Structure

```
eve_insurance/
├── contracts/                 # 🔗 Sui Move Smart Contracts
│   └── sources/
│       ├── bounty_board.move  #    Core bounty lifecycle (post/claim/cancel)
│       ├── hunt_token.move    #    $HUNT ERC-20 token definition
│       ├── oracle_feed.move   #    Price oracle feed module
│       ├── oracle_registry.move #  Oracle node registry
│       └── oracle_round.move  #    Oracle consensus rounds
├── oracle_node/               # 🤖 Off-chain Oracle Node (TypeScript)
│   ├── src/                   #    Oracle data submission logic
│   └── test_bounty.ts         #    E2E bounty workflow test
├── dapp/                      # 🎮 Main Bounty Board DApp
│   ├── src/
│   │   ├── App.tsx            #    Full bounty UI (post, claim, withdraw)
│   │   ├── contracts.ts       #    On-chain address registry
│   │   └── supabaseClient.ts  #    Supabase connection
│   ├── scripts/
│   │   ├── watch_sync.ts      #    24/7 blockchain indexer daemon
│   │   ├── sync_to_supabase.ts#    Full historical sync script
│   │   └── repair_names.ts    #    Pilot name recovery utility
│   └── ecosystem.config.cjs   #    PM2 process configuration
└── landing/                   # 🤠 RDR2-Themed Roadshow Landing Page
    └── src/
        ├── App.tsx            #    5-section cinematic landing page
        └── index.css          #    Western aesthetic system
```

---

## 🔗 Smart Contract Design

### `bounty_board.move` — The Core Engine

The Bounty Board contract implements a fully on-chain, permissionless bounty system:

```
┌──────────────┐     post_bounty()      ┌──────────────┐
│   Hunter /   │ ──────────────────────> │  BountyBoard  │
│   Poster     │ <────────────────────── │  (Shared Obj) │
│              │     Locks SUI          │              │
│              │                        │  bounties:   │
│              │     claim_bounty()     │  Table<u64,  │
│              │ ──────────────────────>│   Bounty>    │
│              │ <──────────────────────│              │
│              │   SUI + $HUNT Minted   │  treasury:   │
│              │                        │  Balance<SUI>│
│              │     cancel_bounty()    │              │
│              │ ──────────────────────>│  hunt_cap:   │
│              │ <──────────────────────│  TreasuryCap │
│              │   90% returned         │              │
│              │   10% penalty          │              │
└──────────────┘                        └──────────────┘
```

**Key Innovations:**
- **Killmail Verification**: Claims are validated against EVE Frontier's on-chain `Killmail` objects (victim ID, killer ID, tenant, timestamp), ensuring zero-trust proof of kill.
- **Time-Lock Anti-Cheat**: Kills that occurred *before* the bounty was posted are rejected (`EKillTooOld`), preventing retroactive claims.
- **Anti-Spam Economics**: A 10% cancellation penalty (`CANCEL_PENALTY_BPS = 1000`) discourages frivolous bounty posting.
- **Dual-Token Rewards**: Hunters receive both their SUI bounty *and* freshly minted `$HUNT` governance tokens.

### `hunt_token.move` — Governance Token

A standard Sui Coin implementation (`HUNT_TOKEN`) with controlled minting via the BountyBoard's `TreasuryCap`. Each successful claim mints a fixed amount of `$HUNT` to the hunter.

### Oracle Suite (`oracle_feed`, `oracle_registry`, `oracle_round`)

A complete decentralized oracle framework for EVE Frontier, enabling:
- **Multi-node price feeds** with consensus-based aggregation
- **Node registration & staking** via `oracle_registry`
- **Round-based data submission** with fraud-proof windowing

---

## 🚀 Quick Start

### Prerequisites

- [Node.js](https://nodejs.org/) ≥ 18
- [pnpm](https://pnpm.io/) or npm
- [Sui CLI](https://docs.sui.io/guides/developer/getting-started/sui-install) (for contract deployment)

### 1. Clone & Install

```bash
git clone https://github.com/Eve-Frontier-Changsha-2026/new_bounty_system.git
cd new_bounty_system
```

### 2. Run the Bounty DApp

```bash
cd dapp
cp .env.example .env       # Fill in your Supabase credentials
pnpm install
pnpm run dev --port 3000
```

### 3. Run the Landing Page

```bash
cd landing
npm install
npm run dev -- --port 3001
```

### 4. Deploy Smart Contracts

```bash
cd contracts
sui move build
sui client publish --gas-budget 200000000
```

### 5. Start the 24/7 Indexer

```bash
cd dapp
npx pm2 start ecosystem.config.cjs
npx pm2 logs eve-frontier-indexer
```

---

## 🎮 User Flow

```mermaid
sequenceDiagram
    participant Poster as 🤠 Bounty Poster
    participant SC as 🔗 Smart Contract
    participant Hunter as 🔫 Bounty Hunter
    participant EVE as 🌌 EVE Frontier

    Poster->>SC: post_bounty(target_id, SUI)
    Note over SC: Locks SUI in escrow
    SC-->>Poster: BountyPostedEvent

    EVE->>EVE: Target gets killed in-game
    EVE-->>EVE: Killmail object created on-chain

    Hunter->>SC: claim_bounty(bounty_id, killmail_data)
    Note over SC: Verifies victim_id ✓<br/>Verifies timestamp ✓<br/>Verifies no self-kill ✓
    SC-->>Hunter: Transfer SUI + Mint $HUNT
    SC-->>SC: BountyClaimedEvent
```

---

## 🛡️ Security Design

| Threat | Mitigation |
|---|---|
| Fake kill submissions | Validated against official EVE Frontier on-chain `Killmail` objects |
| Retroactive claims | Timestamp comparison: `kill_time > bounty_created_at` |
| Self-kill exploits | `killer_id != victim_id` assertion |
| Bounty spam | Minimum reward: 0.01 SUI (`MIN_REWARD_MIST = 10_000_000`) |
| Frivolous cancellations | 10% penalty on all cancellations |
| Front-running | Sui's object-centric model provides natural MEV resistance |

---

## 🏆 Competition Differentiators

1. **Not a Toy** — This is a production-grade system with a 24/7 deployed backend, not just a smart contract demo.
2. **Real Game Integration** — Directly interfaces with the live EVE Frontier World Engine on Sui Testnet.
3. **Original Token Economy** — Custom `$HUNT` token with controlled minting mechanics.
4. **Full-Stack Delivery** — Smart contracts + DApp + Indexer + Landing page = complete product.
5. **Anti-Cheat by Design** — Multiple layers of on-chain validation prevent all known gaming vectors.
6. **Cinematic UX** — The RDR2-themed presentation page demonstrates attention to user experience and branding.

---

## 🔧 Tech Stack

| Layer | Technology |
|---|---|
| Blockchain | Sui (Testnet) |
| Smart Contract | Move |
| Frontend | React 19 + Vite 8 + TypeScript |
| Wallet | `@mysten/dapp-kit` (Sui Wallet Adapter) |
| Database | Supabase (PostgreSQL + REST API) |
| Indexer | Custom Node.js daemon (PM2) |
| Styling | Tailwind CSS v4 + Framer Motion |
| Typography | Google Fonts (Rye, Teko, Inter) |

---

## 📜 License

MIT License — see [LICENSE](./LICENSE) for details.

---

<p align="center">
  <em>The Frontier has no law. Only bounties.</em>
</p>
