import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { formatEther } from 'viem'
import { BRAND, chain, DEPLOYED } from './config'
import { fmt, short } from './lib'
import { Mark } from './Mark'
import { Hanzi } from './Hanzi'
import { getLang, setLang, useTr } from './i18n'
import { useWallet } from './wallet'
import { RewardBar } from './RewardBar'
import { Home } from './pages/Home'
import { Explore } from './pages/Explore'
import { Create } from './pages/Create'
import { Flywheel } from './pages/Flywheel'
import { Portfolio } from './pages/Portfolio'
import { Docs } from './pages/Docs'
const TokenPage = lazy(() => import('./pages/Token'))
const Guard = lazy(() => import('./pages/Guard'))

const NAV = [['/explore', 'Explore', '浏览'], ['/launch', 'Launch', '发币'], ['/flywheel', 'Flywheel', '飞轮'], ['/portfolio', 'Portfolio', '资产'], ['/guard', 'Quantum', '量子'], ['/docs', 'Docs', '文档']]

export function App() {
  const tr = useTr()
  const { account, balance, connect, disconnect } = useWallet()
  const { pathname } = useLocation()
  const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark')
  useEffect(() => { scrollTo(0, 0) }, [pathname])
  const flip = () => {
    const d = !dark
    setDark(d); localStorage.theme = d ? 'dark' : 'light'
    if (d) document.documentElement.dataset.theme = 'dark'; else delete document.documentElement.dataset.theme
  }
  return (
    <>
      <header className="top">
        <Link to="/" className="brand"><Mark size={32} /><span>{BRAND.name.toLowerCase()}</span><Hanzi height={19} /></Link>
        <nav aria-label="Main">{NAV.map(([to, en, zh]) => <NavLink key={to} to={to}>{tr(en, zh)}</NavLink>)}</nav>
        <div className="top-r">
          <div className="lang" role="group" aria-label="Language / 语言">{([['zh', '中文'], ['en', 'EN']] as const).map(([k, n]) => <button key={k} lang={k} aria-pressed={getLang() === k} onClick={() => setLang(k)}>{n}</button>)}</div>
          {BRAND.x && <a className="icon xlink" href={BRAND.x} target="_blank" rel="noreferrer" aria-label={`X @${BRAND.x.split('/').pop()}`}><svg viewBox="0 0 24 24" width="17" height="17" fill="currentColor" aria-hidden="true"><path d="M18.9 2h3.4l-7.4 8.5L23.600 22h-6.800l-5.300-7-6.100 7H2l7.900-9.100L1.500 2h7l4.800 6.400zm-1.200 18h1.900L7.400 3.900h-2z" /></svg></a>}
          <button className="icon" onClick={flip} aria-label={dark ? tr('Use light theme', '切换浅色模式') : tr('Use dark theme', '切换深色模式')}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {dark ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></> : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />}
            </svg>
          </button>
          {account
            ? <button className="btn small" onClick={disconnect} title={tr('Disconnect', '断开连接')}><span className="num">{fmt(Number(formatEther(balance)))} OKB</span><span className="hide-s num">{short(account)}</span></button>
            : <button className="btn small" onClick={connect}>{tr('Connect wallet', '连接钱包')}</button>}
        </div>
      </header>
      {!DEPLOYED && <p className="banner">{tr('Contracts are not connected yet. Add their addresses to .env.local to go live.', '尚未连接合约。请在 .env.local 中填写合约地址后上线。')}</p>}
      <RewardBar />
      <main>
        <Suspense fallback={<p className="empty">{tr('Loading…', '加载中…')}</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/launch" element={<Create />} />
            <Route path="/token/:address" element={<TokenPage />} />
            <Route path="/flywheel" element={<Flywheel />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/docs" element={<Docs />} />
            <Route path="/guard" element={<Guard />} />
            <Route path="*" element={<div className="page narrow"><h1>{tr('Page not found', '页面不存在')}</h1><p>{tr('This address does not lead anywhere.', '这里没有页面。')}</p><Link className="btn" to="/">{tr('Back to the start', '返回首页')}</Link></div>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <div><b>{BRAND.hanzi} {BRAND.name}</b> {tr(`runs on ${chain.name} and trades through Uniswap v4.`, `运行于 ${chain.name}，通过 Uniswap v4 交易。`)}</div>
        <nav aria-label="Footer">{NAV.map(([to, en, zh]) => <Link key={to} to={to}>{tr(en, zh)}</Link>)}
          {BRAND.x && <a href={BRAND.x} target="_blank" rel="noreferrer">X @{BRAND.x.split('/').pop()}</a>}{BRAND.telegram && <a href={BRAND.telegram} target="_blank" rel="noreferrer">Telegram</a>}</nav>
        <p>{tr('Anyone can launch here and nobody reviews the tokens. Most go to zero. Only spend what you can lose.', '任何人都可以在此发币，代币未经审核，大多数最终会归零。请只投入您能承受损失的资金。')}</p>
      </footer>
    </>
  )
}
