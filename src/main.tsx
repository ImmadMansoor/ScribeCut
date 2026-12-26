import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import {
  applyAppPreferencesToDom,
  loadAppPreferences,
} from './engine/appPreferences'

applyAppPreferencesToDom(loadAppPreferences())

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
