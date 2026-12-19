import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './theme.css'
import { initializeWorkspaceTheme } from './lib/workspaceTheme'
import App from './App'

initializeWorkspaceTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
