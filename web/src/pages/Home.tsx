import { Link } from 'react-router-dom'
import { BRAND } from '../config'
import { Slingshot } from '../Slingshot'
import { TokenList } from '../TokenList'

export function Home() {
  return (
    <>
      <section className="hero">
        <div className="hero-t">
          <h1>Pull back.<br /><em>Let fly.</em></h1>
          <p>Launch a token on X Layer in one transaction. It trades in OKB on Uniswap v4 from the first block, with liquidity nobody can pull.</p>
          <div className="row"><Link className="btn big" to="/launch">Launch a token</Link><Link className="btn big ghost" to="/explore">Explore tokens</Link></div>
        </div>
        <Slingshot />
      </section>
      <section className="page"><div className="head"><h2>In the air now</h2><Link to="/explore">See all tokens</Link></div><TokenList limit={8} /></section>
      <section className="fee"><div className="page">
        <div className="fee-t"><h2>Every trade pays someone</h2><p>Trades cost 1%. Creators can add up to 5% more and choose who gets it. All of it is collected in OKB, and the rate is fixed at launch.</p></div>
        <div className="flows">
          <div className="flow a"><h3><span className="num">1%</span> base fee</h3><p>Feeds the ${BRAND.ticker} flywheel.</p>
            <div className="split" aria-hidden="true"><i style={{ flex: 50 }} /><i style={{ flex: 30 }} /><i style={{ flex: 20 }} /></div>
            <ul><li><b className="num">50%</b> buyback and burn</li><li><b className="num">30%</b> ${BRAND.ticker} holders</li><li><b className="num">20%</b> treasury</li></ul></div>
          <div className="flow b"><h3><span className="num">0–5%</span> creator’s tax</h3><p>Split any way the creator likes between:</p>
            <ul><li>Holders of the token, in proportion to what they hold</li><li>The creator’s own wallet</li></ul></div>
        </div>
      </div></section>
      <section className="page faq"><h2>Before you launch</h2>
        <details open><summary>What happens in the launch transaction?</summary><p>It creates one billion tokens, puts all of them into a Uniswap v4 pool, and makes your first buy if you added one. There is no bonding curve and no later migration.</p></details>
        <details><summary>Can the liquidity be removed?</summary><p>No. The launchpad contract holds the position and has no function to withdraw it, for us or for the creator.</p></details>
        <details><summary>Can the token be changed afterwards?</summary><p>No. Tokens have no owner, no mint function and no blacklist. The name, picture, tax and split are permanent.</p></details>
        <details><summary>How do holder rewards arrive?</summary><p>They build up in OKB with every trade. Claim them from your portfolio whenever you like. Selling does not forfeit what you already earned.</p></details>
      </section>
    </>
  )
}
