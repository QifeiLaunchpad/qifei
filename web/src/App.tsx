import { lazy, Suspense, useEffect, useState } from 'react'
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom'
import { formatEther } from 'viem'
import { BRAND, chain, DEPLOYED } from './config'
import { fmt, short } from './lib'
import { useWallet } from './wallet'
import { Home } from './pages/Home'
import { Explore } from './pages/Explore'
import { Create } from './pages/Create'
import { Flywheel } from './pages/Flywheel'
import { Portfolio } from './pages/Portfolio'
import { Docs } from './pages/Docs'
const TokenPage = lazy(() => import('./pages/Token'))

const NAV = [['/explore', 'Explore'], ['/launch', 'Launch'], ['/flywheel', 'Flywheel'], ['/portfolio', 'Portfolio'], ['/docs', 'Docs']]

export function App() {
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
        <Link to="/" className="brand"><img src={`${import.meta.env.BASE_URL}logo.svg`} alt="" width={34} height={34} />{BRAND.name.toLowerCase()}</Link>
        <nav aria-label="Main">{NAV.map(([to, l]) => <NavLink key={to} to={to}>{l}</NavLink>)}</nav>
        <div className="top-r">
          <button className="icon" onClick={flip} aria-label={dark ? 'Use light theme' : 'Use dark theme'}>
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              {dark ? <><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5" /></> : <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />}
            </svg>
          </button>
          {account
            ? <button className="btn small" onClick={disconnect} title="Disconnect"><span className="num">{fmt(Number(formatEther(balance)))} OKB</span><span className="hide-s num">{short(account)}</span></button>
            : <button className="btn small" onClick={connect}>Connect wallet</button>}
        </div>
      </header>
      {!DEPLOYED && <p className="banner">Contracts are not connected yet. Add their addresses to <code>.env.local</code> to go live.</p>}
      <main>
        <Suspense fallback={<p className="empty">Loading…</p>}>
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/explore" element={<Explore />} />
            <Route path="/launch" element={<Create />} />
            <Route path="/token/:address" element={<TokenPage />} />
            <Route path="/flywheel" element={<Flywheel />} />
            <Route path="/portfolio" element={<Portfolio />} />
            <Route path="/docs" element={<Docs />} />
            <Route path="*" element={<div className="page narrow"><h1>Overshot</h1><p>There is no page here.</p><Link className="btn" to="/">Back to the start</Link></div>} />
          </Routes>
        </Suspense>
      </main>
      <footer>
        <div><b>{BRAND.name}</b> runs on {chain.name} and trades through Uniswap v4.</div>
        <nav aria-label="Footer">{NAV.map(([to, l]) => <Link key={to} to={to}>{l}</Link>)}
          {BRAND.x && <a href={BRAND.x} target="_blank" rel="noreferrer">X</a>}{BRAND.telegram && <a href={BRAND.telegram} target="_blank" rel="noreferrer">Telegram</a>}</nav>
        <p>Anyone can launch here and nobody reviews the tokens. Most go to zero. Only spend what you can lose.</p>
      </footer>
    </>
  )
}
