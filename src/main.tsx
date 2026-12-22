import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './ui/styles.css'
import { db } from './data/db'
import { App } from './ui/App'

const root = createRoot(document.getElementById('root')!)
db.open().then(
  () => root.render(<StrictMode><App /></StrictMode>),
  () => root.render(<p className="empty">This browser is blocking storage, so workouts can't be saved. Open the app in Chrome, outside a private tab.</p>),
)
// Ask the browser not to clear the log when space runs low.
navigator.storage?.persist?.().catch(() => {})
