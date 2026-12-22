import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/barlow/latin-400.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow-condensed/latin-600.css'
import './ui/styles.css'
import { App } from './ui/App'

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
// Ask the browser not to clear the log when space runs low.
navigator.storage?.persist?.().catch(() => {})
