import './simulate'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource/spline-sans-mono/400.css'
import '@fontsource/spline-sans-mono/600.css'
import '../src/styles.css'
import { App } from '../src/App'
import { WalletProvider } from '../src/wallet'

createRoot(document.getElementById('root')!).render(
  <MemoryRouter>
    <p className="banner">Preview with simulated data. Connect the practice wallet to try it, no real money involved.</p>
    <WalletProvider><App /></WalletProvider>
  </MemoryRouter>,
)
