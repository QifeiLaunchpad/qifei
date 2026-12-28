<img src="web/public/logo.svg" width="88" alt="起飞 Qifei 标志">

# 起飞 Qifei

[English](README.md) | **简体中文**

[官网](https://www.qifeipad.fun) · [X @qifeipadfun](https://x.com/qifeipadfun)

X Layer 上的代币发射平台。一笔交易即可创建代币、开设与 OKB 配对的 Uniswap v4 池子，并锁定全部流动性。

> 合约尚未经过审计。请只投入您能承受损失的资金。

## 线上合约

X Layer，链 ID 196：

| 合约 | 地址 |
| --- | --- |
| `Launchpad` | [`0x5A585191EEcc481D1E491dA96bA8e434c0Dc6B10`](https://www.oklink.com/x-layer/address/0x5A585191EEcc481D1E491dA96bA8e434c0Dc6B10) |
| `QifeiHook` | [`0xe20913EC37D5e612D6cdd0526C7AecDc2Cb0A8CC`](https://www.oklink.com/x-layer/address/0xe20913EC37D5e612D6cdd0526C7AecDc2Cb0A8CC) |
| `Flywheel` | [`0xEe8D4FED9F9a5d299595F87445624C375026C3a6`](https://www.oklink.com/x-layer/address/0xEe8D4FED9F9a5d299595F87445624C375026C3a6) |

## 目录结构

| 目录 | 内容 |
| --- | --- |
| `contracts/` | 智能合约（Foundry）：`Launchpad`、`QifeiHook`、`QifeiToken`、`Flywheel` |
| `indexer/` | 读取交易数据，用于图表、成交记录、持有者和 24 小时交易量 |
| `web/` | 网站（React + Vite），支持英文和中文 |

## 手续费与奖励

- 基础手续费 1%：50% 用于回购并销毁主代币，30% 分给主代币持有者，20% 归入金库。
- 创建者税 0–5%，由该代币的持有者和创建者分享，发币时确定，之后不可更改。
- 开盘市值约 25 OKB。可用 `setStartTick` 调整之后发行的代币。

## 在 X Layer 上部署您自己的版本

**在使用真实资金之前，请先对 `contracts/src` 进行独立审计。** 合约已在本地链以及 X Layer 的本地分叉（使用线上真实的 Uniswap v4 合约）上通过测试。

需要准备 [Foundry](https://getfoundry.sh)、Node 22.13+，以及一个存有 OKB 用于支付 gas 的钱包。

1. 安装合约依赖并运行测试：

   ```bash
   cd contracts && npm install && forge test
   ```

   在 X Layer 分叉上重新运行全部测试：

   ```bash
   XLAYER_FORK=https://rpc.xlayer.tech FOUNDRY_FUZZ_RUNS=64 forge test --match-contract XLayerForkTest
   ```

2. 保存部署钱包的私钥。私钥会加密存储在项目之外：

   ```bash
   cast wallet import deployer --interactive
   ```

3. 先进行模拟。请替换两个地址；`TREASURY` 将收到基础手续费的 20%。如需将合约所有权交给部署钱包以外的地址，请加上 `OWNER=0xOWNER`：

   ```bash
   TREASURY=0xTREASURY forge script script/Deploy.s.sol --rpc-url xlayer --account deployer --sender 0xDEPLOYER
   ```

4. 模拟成功后，在同一条命令末尾加上 `--broadcast` 再次运行。合约地址会保存在 `contracts/deployments/196.json`。

5. 在持续运行的服务器上启动索引器（不能使用静态托管）：

   ```bash
   cd indexer && npm install && npm start
   ```

   通过环境变量配置：`RPC_URL`、`CHUNK`（每次日志请求的区块上限）、`PORT`、`DB`、`CORS_ORIGIN`。请通过 HTTPS 对外提供服务。

   根目录中的 `Dockerfile` 和 `railway.json` 可在 Railway 或任意 Docker 主机上运行同一索引器。请将数据卷挂载到 `/data`。费用累积到 0.1 OKB 时它还会自动执行飞轮（`FLYWHEEL_MIN` 可调整金额，`FLYWHEEL=0` 可关闭）。它会自行生成钱包，地址见 `/health`，由所有者在网站“飞轮”页面开启。

6. 将 `web/.env.example` 复制为 `web/.env.local`，填入第 4 步的合约地址和索引器网址，然后构建。地址留空时将使用上方的线上合约：

   ```bash
   cd web && npm install && npm run build
   ```

   将 `web/dist` 上传到任意静态托管服务。

7. 在网站上发行主代币，然后将其登记到飞轮合约。**此操作只能执行一次**：

   ```bash
   cast send 0xFLYWHEEL "setMainToken(address)" 0xTOKEN --rpc-url https://rpc.xlayer.tech --account deployer
   ```

8. 使用 keeper 钱包（初始为部署钱包）在“飞轮”页面运行飞轮。

部署完成后，请使用 `transferOwnership` 将 `Launchpad` 和 `Flywheel` 的所有权转移到多签钱包或 `QuantumGuard`。

## 抗量子守护合约

在 X Layer 上，两个合约均归 [`QuantumGuard`](contracts/src/QuantumGuard.sol) 所有，地址为 `0x18f15Dea86CefF00b29824ef5A90ff65c064D12d`。每次更改设置都需要所有者钱包和一份 ML-DSA-65（FIPS 204）签名。量子密钥丢失后可在 14 天后更换，而量子密钥可以阻止该操作。它只保护平台设置，不保护用户钱包或 X Layer，且尚未经过审计。

## 修改品牌

- 名称、代币符号和社交链接：`web/src/config.ts`
- 标志：`web/logo.py` 会在 `web/public/` 中生成各个 SVG 版本。社交平台头像请使用 `logo-1024.png`。“起飞”字形位于 `web/src/Hanzi.tsx`
- 颜色：`web/src/styles.css` 的前两行
- 中英文文案：在 `web/src` 中以 `tr('English', '中文')` 成对编写
- 标签页标题：`web/index.html`

## 已知限制

- 熟练的交易者可以借助自定义路由短暂借出池中的代币，从而收回自己交易中的部分持有者税。基础手续费、创建者份额以及他人的 OKB 不受影响。
- 存放在其他合约中的代币，其奖励归该合约所有，而不是归存入者所有。
- 索引器会等待 3 个区块，但不处理更深的链重组。
- 网站只显示最新的 400 个代币。
