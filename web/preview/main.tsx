import './simulate'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource/spline-sans-mono/400.css'
import '@fontsource/spline-sans-mono/600.css'
import '../src/styles.css'
import { useTr } from '../src/i18n'
import { App } from '../src/App'
import { WalletProvider } from '../src/wallet'

function Note() {
  return <p className="banner">{useTr()('Preview with simulated data. Connect the practice wallet to try it, no real money involved.', '预览版，数据均为模拟。连接练习钱包即可试用，不涉及真实资金。')}</p>
}
createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <Note />
    <WalletProvider><App /></WalletProvider>
  </MemoryRouter>,
)
