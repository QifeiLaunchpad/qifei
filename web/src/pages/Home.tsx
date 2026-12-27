import { Link } from 'react-router-dom'
import { BRAND } from '../config'
import { useTr } from '../i18n'
import { Slingshot } from '../Slingshot'
import { TokenList } from '../TokenList'

export function Home() {
  const tr = useTr()
  const T = '$' + BRAND.ticker
  return (
    <>
      <section className="hero">
        <div className="hero-t">
          <h1>{tr('Pull back.', '拉满，')}<br /><em>{tr('Let fly.', '起飞！')}</em></h1>
          <p>{tr(<><b>起飞</b> (qǐfēi) means take off. Launch a token on X Layer in one transaction. It trades in OKB on Uniswap v4 from the first block, with liquidity nobody can pull.</>,
            <>站在风口上，猪都会飞。一笔交易即可在 X Layer 发币，从第一个区块起就在 Uniswap v4 上用 OKB 交易，流动性永久锁定，谁也撤不走。</>)}</p>
          <div className="row"><Link className="btn big" to="/launch">{tr('Launch a token', '立即发币')}</Link><Link className="btn big ghost" to="/explore">{tr('Explore tokens', '浏览代币')}</Link></div>
        </div>
        <Slingshot />
      </section>
      <section className="page"><div className="head"><h2>{tr('In the air now', '正在起飞')}</h2><Link to="/explore">{tr('See all tokens', '查看全部代币')}</Link></div><TokenList limit={8} /></section>
      <section className="fee"><div className="page">
        <div className="fee-t"><h2>{tr('Every trade pays someone', '每笔交易，都有人受益')}</h2><p>{tr('Trades cost 1%. Creators can add up to 5% more and choose who gets it. All of it is collected in OKB, and the rate is fixed at launch.', '每笔交易收取 1% 手续费。创建者可另加最高 5% 的税，并决定归谁所有。全部以 OKB 收取，费率在发币时固定。')}</p></div>
        <div className="flows">
          <div className="flow a"><h3><span className="num">1%</span> {tr('base fee', '基础费')}</h3><p>{tr(`Feeds the ${T} flywheel.`, `注入 ${T} 飞轮。`)}</p>
            <div className="split" aria-hidden="true"><i style={{ flex: 50 }} /><i style={{ flex: 30 }} /><i style={{ flex: 20 }} /></div>
            <ul><li><b className="num">50%</b> {tr('buyback and burn', '回购并销毁')}</li><li><b className="num">30%</b> {tr(`${T} holders`, `${T} 持有者`)}</li><li><b className="num">20%</b> {tr('treasury', '金库')}</li></ul></div>
          <div className="flow b"><h3><span className="num">0–5%</span> {tr('creator’s tax', '创建者税')}</h3><p>{tr('Split any way the creator likes between:', '由创建者自由分配给：')}</p>
            <ul><li>{tr('Holders of the token, in proportion to what they hold', '该代币的持有者，按持仓比例分配')}</li><li>{tr('The creator’s own wallet', '创建者自己的钱包')}</li></ul></div>
        </div>
      </div></section>
      <section className="page faq"><img className="emblem" src={`${import.meta.env.BASE_URL}emblem.svg`} alt={tr('Qifei emblem: a pilot pig holding a gold coin above the clouds', '起飞徽标：飞行员小猪手持金币，腾云而起')} width={400} height={400} loading="lazy" /><div><h2>{tr('Before you launch', '发币之前')}</h2>
        <details open><summary>{tr('What happens in the launch transaction?', '发币交易会做什么？')}</summary><p>{tr('It creates one billion tokens, puts all of them into a Uniswap v4 pool, and makes your first buy if you added one. There is no bonding curve and no later migration.', '创建 10 亿枚代币，全部放入 Uniswap v4 池，并执行您设置的首次买入（如有）。没有联合曲线，之后也无需迁移。')}</p></details>
        <details><summary>{tr('Can the liquidity be removed?', '流动性可以撤走吗？')}</summary><p>{tr('No. The launchpad contract holds the position and has no function to withdraw it, for us or for the creator.', '不可以。仓位由发射台合约持有，合约中没有任何取出函数，无论是我们还是创建者都无法撤走。')}</p></details>
        <details><summary>{tr('Can the token be changed afterwards?', '发币后还能修改吗？')}</summary><p>{tr('No. Tokens have no owner, no mint function and no blacklist. The name, picture, tax and split are permanent.', '不能。代币没有所有者、没有增发函数，也没有黑名单。名称、图片、税率和分配比例均永久不变。')}</p></details>
        <details><summary>{tr('How do holder rewards arrive?', '持有者奖励如何发放？')}</summary><p>{tr('They build up in OKB with every trade. Claim them from your portfolio whenever you like. Selling does not forfeit what you already earned.', '每笔交易都会以 OKB 累积奖励，您可随时在“资产”页面领取。卖出代币不会损失已获得的奖励。')}</p></details>
      </div></section>
    </>
  )
}
