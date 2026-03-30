# EVE Frontier 去中心化预言机

基于 Sui Move 链上合约 + 多节点 Commit-Reveal 机制的去中心化数据预言机，为 EVE Frontier DApp 提供可信的链上统计数据。

## 架构

```
多个 Oracle 节点（各自独立）
    ↓ 读取 Sui 链上事件
    ↓ 本地计算指标（建筑数/跳跃数/击杀数等）
    ↓ Commit 阶段：提交 hash(value + salt + address)
    ↓ Reveal 阶段：提交明文 value + salt，合约验证一致性
    ↓ Settle 阶段：取所有节点报告的中位数
    → 写入链上 DataFeed（任何 DApp 可免费查询）
```

### 去中心化保障
- **Commit-Reveal**：防止节点抄袭他人数据
- **中位数聚合**：1/3 以下节点作弊不影响结果
- **质押/惩罚（Slash）**：节点需质押 SUI，长期缺席或作恶被扣质押

## 目录结构

```
oracle_contracts/         # Sui Move 合约
├── Move.toml
└── sources/
    ├── oracle_registry.move  # 节点注册与质押
    ├── oracle_feed.move      # 数据聚合存储
    └── oracle_round.move     # Commit-Reveal 轮次管理

oracle_node/              # 节点运行时（TypeScript）
├── package.json
├── .env.example
└── src/
    └── index.ts              # 主节点逻辑
```

## 上报的数据指标

| 字段 | 说明 |
|------|------|
| `turret_count_24h` | 过去24小时新建炮塔数 |
| `gate_jump_count_24h` | 过去24小时星门跳跃次数 |
| `kill_count_24h` | 过去24小时击杀次数 |
| `gate_online_count` | 当前在线星门总数 |
| `network_node_count` | 当前在线网络节点总数 |

## 部署步骤

### 第一步：部署 Move 合约

```bash
cd oracle_contracts

# 安装 Sui CLI（如未安装）
cargo install --locked --git https://github.com/MystenLabs/sui.git \
  --branch testnet sui

# 切换到 testnet
sui client switch --env testnet

# 发布合约
sui client publish --gas-budget 100000000
```

部署成功后输出的 `packageId`、`RegistryAdminCap` 对象 ID 等保存好。

### 第二步：初始化 DataFeed

```bash
# 为每种数据类型创建 Feed（调用 oracle_feed::create_feed）
sui client call \
  --package <PACKAGE_ID> \
  --module oracle_feed \
  --function create_feed \
  --args <ORACLE_STATE_ID> "turret_count_24h" "24小时内新建炮塔数量" \
  --gas-budget 10000000
```

### 第三步：节点注册（质押 1 SUI）

```bash
# 每个想参与的节点操作者执行此步骤
sui client call \
  --package <PACKAGE_ID> \
  --module oracle_registry \
  --function register \
  --args <ORACLE_REGISTRY_ID> <COIN_OBJECT_ID> \
  --gas-budget 10000000
```

### 第四步：运行节点

```bash
cd oracle_node

# 安装依赖
npm install

# 配置环境变量
cp .env.example .env
# 编辑 .env 填入私钥和合约地址

# 启动节点
npm run dev
```

## 多节点运营建议

- 建议至少 3 个独立节点（由不同运营者控制），才能体现去中心化意义
- 各节点使用不同钱包地址，独立质押
- 节点应部署在稳定的服务器上（如 VPS），避免频繁缺席被 Slash
- 可使用 Docker 容器化运行：

```bash
# 构建镜像
docker build -t eve-oracle-node .

# 运行
docker run -d \
  --env-file .env \
  --name oracle-node-1 \
  eve-oracle-node
```

## DApp 查询方式

任何 DApp 可直接查询 DataFeed 共享对象：

```typescript
import { SuiClient } from '@mysten/sui/client';

const client = new SuiClient({ url: 'https://fullnode.testnet.sui.io' });

// 查询最新聚合数据
const feed = await client.getObject({
  id: FEED_OBJECT_ID,
  options: { showContent: true },
});

// 读取字段
const { latest_value, updated_at_ms, confidence_pct } = feed.data?.content?.fields;
console.log(`Buildings last 24h: ${latest_value}, Confidence: ${confidence_pct}%`);
```
