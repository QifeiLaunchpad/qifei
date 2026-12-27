import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@fontsource-variable/bricolage-grotesque'
import '@fontsource/spline-sans-mono/400.css'
import '@fontsource/spline-sans-mono/600.css'
import './styles.css'
import { App } from './App'
import { WalletProvider } from './wallet'

createRoot(document.getElementById('root')!).render(
  <StrictMode><BrowserRouter><WalletProvider><App /></WalletProvider></BrowserRouter></StrictMode>,
)
