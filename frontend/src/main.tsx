import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { Scene } from './components/Scene.tsx'
import './theme.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Scene />
    <App />
  </StrictMode>,
)
