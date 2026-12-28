<img src="web/public/logo.svg" width="88" alt="Qifei logo">

# Qifei 起飞

**English** | [简体中文](README.zh-CN.md)

[Website](https://www.qifeipad.fun) · [X @qifeipadfun](https://x.com/qifeipadfun)

A token launchpad on X Layer. One transaction creates a token, opens a Uniswap v4 pool against OKB and locks all of the liquidity.

> The contracts have not been audited. Only use money you can afford to lose.

## Live contracts

X Layer, chain ID 196:

| Contract | Address |
| --- | --- |
| `Launchpad` | [`0x5A585191EEcc481D1E491dA96bA8e434c0Dc6B10`](https://www.oklink.com/x-layer/address/0x5A585191EEcc481D1E491dA96bA8e434c0Dc6B10) |
| `QifeiHook` | [`0xe20913EC37D5e612D6cdd0526C7AecDc2Cb0A8CC`](https://www.oklink.com/x-layer/address/0xe20913EC37D5e612D6cdd0526C7AecDc2Cb0A8CC) |
| `Flywheel` | [`0xEe8D4FED9F9a5d299595F87445624C375026C3a6`](https://www.oklink.com/x-layer/address/0xEe8D4FED9F9a5d299595F87445624C375026C3a6) |

## Folders

| Folder | Contents |
| --- | --- |
| `contracts/` | Smart contracts (Foundry): `Launchpad`, `QifeiHook`, `QifeiToken`, `Flywheel` |
| `indexer/` | Reads trades for charts, trade lists, holders and 24h volume |
| `web/` | The site (React + Vite), in English and Chinese |

## Fees and rewards

- 1% base fee: 50% buys back and burns the main token, 30% goes to its holders, 20% to the treasury.
- 0–5% creator tax, split between the token's holders and its creator. It is fixed at launch.
- The opening market cap is about 25 OKB. `setStartTick` changes it for later launches.

## Deploy your own copy to X Layer

**Get an independent audit of `contracts/src` before using real money.** The contracts pass their tests on a local chain and on a local fork of X Layer with the live Uniswap v4 contracts.

You need [Foundry](https://getfoundry.sh), Node 22.13+ and a wallet with OKB for gas.

1. Install the contracts and run the tests:

   ```bash
   cd contracts && npm install && forge test
   ```

   To run every test again on a fork of X Layer:

   ```bash
   XLAYER_FORK=https://rpc.xlayer.tech FOUNDRY_FUZZ_RUNS=64 forge test --match-contract XLayerForkTest
   ```

2. Save the deployer key. It is stored encrypted, outside the project:

   ```bash
   cast wallet import deployer --interactive
   ```

3. Simulate first. Replace both addresses; `TREASURY` receives 20% of the base fee. Add `OWNER=0xOWNER` to give the contracts to another wallet than the deployer:

   ```bash
   TREASURY=0xTREASURY forge script script/Deploy.s.sol --rpc-url xlayer --account deployer --sender 0xDEPLOYER
   ```

4. If the simulation succeeds, run the same command with `--broadcast` added. The contract addresses are saved in `contracts/deployments/196.json`.

5. Run the indexer on a server that stays on (static hosting will not do):

   ```bash
   cd indexer && npm install && npm start
   ```

   Settings are environment variables: `RPC_URL`, `CHUNK` (block limit per log request), `PORT`, `DB`, `CORS_ORIGIN`. Put it behind HTTPS.

   The `Dockerfile` and `railway.json` in the root run the same indexer on Railway or any Docker host. Mount a volume at `/data`. There it also runs the flywheel once 0.1 OKB of fees has collected (`FLYWHEEL_MIN`; `FLYWHEEL=0` turns it off). It makes its own wallet, shown at `/health`. The owner switches it on from the site's Flywheel page.

6. Copy `web/.env.example` to `web/.env.local`, fill in the addresses from step 4 and the indexer URL, then build. Addresses left empty point to the live contracts above:

   ```bash
   cd web && npm install && npm run build
   ```

   Upload `web/dist` to any static host.

7. Launch the main token on the site, then register it with the flywheel. **This can only be done once**:

   ```bash
   cast send 0xFLYWHEEL "setMainToken(address)" 0xTOKEN --rpc-url https://rpc.xlayer.tech --account deployer
   ```

8. Run the flywheel from the Flywheel page with the keeper wallet, which is the deployer at first.

After deploying, move ownership of `Launchpad` and `Flywheel` with `transferOwnership`, to a multisig or to `QuantumGuard`.

## Quantum-safe guard

On X Layer both contracts belong to [`QuantumGuard`](contracts/src/QuantumGuard.sol) at `0x18f15Dea86CefF00b29824ef5A90ff65c064D12d`. Every settings change needs the owner wallet and an ML-DSA-65 (FIPS 204) signature. A lost quantum key can be replaced after 14 days, and the quantum key can stop that. It protects platform settings only, not users' wallets or X Layer. It has not been audited.

## Change the branding

- Name, ticker and social links: `web/src/config.ts`
- Logo: `web/logo.py` generates the SVG versions in `web/public/`. Use `logo-1024.png` for social profiles. The 起飞 lettering is in `web/src/Hanzi.tsx`
- Colours: the first two lines of `web/src/styles.css`
- English and Chinese text: paired as `tr('English', '中文')` in `web/src`
- Tab title: `web/index.html`

## Known limitations

- A skilled trader with a custom router can briefly borrow the pool's tokens and recover part of the holder tax on their own trades. The base fee, the creator's share and other people's OKB are not affected.
- Tokens held by another contract earn rewards for that contract, not for the person who deposited them.
- The indexer waits 3 blocks but does not handle deeper reorgs.
- The site shows the 400 newest tokens.
