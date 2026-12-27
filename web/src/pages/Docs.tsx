import { ADDR, BRAND, chain, DEPLOYED, EXPLORER } from '../config'
export const Docs = () => (
  <div className="page docs">
    <nav aria-label="On this page"><a href="#launch">Launching</a><a href="#fees">Fees</a><a href="#rewards">Holder rewards</a><a href="#flywheel">Flywheel</a><a href="#control">Who controls what</a><a href="#risks">Risks</a><a href="#contracts">Contracts</a></nav>
    <article><h1>How {BRAND.name} works</h1>
      <h2 id="launch">Launching</h2><p>One transaction creates an ERC-20 with a fixed supply of 1,000,000,000 and places all of it in a Uniswap v4 pool against OKB. The creator receives no free tokens. To hold some, the creator buys them at the opening price in the same transaction.</p><p>The position covers every price above the opening one. Buying moves the price up along that range and selling moves it back down. There is no bonding curve to finish and no migration.</p><p>The picture, description and links are stored on-chain with the token.</p>
      <h2 id="fees">Fees</h2><p>Each trade pays a 1% base fee plus the creator’s tax of 0 to 5%. A Uniswap v4 hook collects both in OKB, so they apply no matter which app or router makes the trade. Sending tokens between wallets is free of tax.</p>
      <h2 id="rewards">Holder rewards</h2><p>The holders’ part of the tax is shared among all holders in proportion to their balance at the time of each trade. Tokens in the pool and burned tokens do not count. Tokens you deposit in another contract earn for that contract, not for you.</p>
      <h2 id="flywheel">Flywheel</h2><p>The base fee goes to the flywheel: 50% buys ${BRAND.ticker} and burns it, 30% goes to ${BRAND.ticker} holders, and 20% goes to the treasury. The split is written into the contract. A keeper wallet runs it, because an open call would let bots profit from the buyback.</p>
      <h2 id="control">Who controls what</h2><p>The team can change the opening price for future launches, the treasury address and the keeper. It can choose the flywheel token once. It cannot touch launched tokens, their fees, their liquidity, or OKB owed to holders and creators.</p>
      <h2 id="risks">Risks</h2><p>Anyone can launch a token, with any name and picture. A listing is not an endorsement. Prices can fall to almost nothing within minutes, and early buyers can sell on later ones. Contracts can contain bugs. Nothing here is financial advice.</p>
      <h2 id="contracts">Contracts</h2>{DEPLOYED ? <dl>{Object.entries(ADDR).map(([k, a]) => [<dt key={k}>{k[0].toUpperCase() + k.slice(1)}</dt>, <dd key={a}><a className="num" href={`${EXPLORER}/address/${a}`} target="_blank" rel="noreferrer">{a}</a></dd>])}</dl> : <p>Addresses appear here after deployment to {chain.name}.</p>}
    </article>
  </div>
)
