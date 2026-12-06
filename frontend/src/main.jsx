import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { IN_APP } from './lib/api.js'
import { applyWindowMaterial } from './desktop/appMaterial.js'
import { installG2 } from './lib/g2.js'

// The Mac app hides its title bar: CSS leaves room for the traffic lights (.in-app)
if (IN_APP) document.documentElement.classList.add('in-app')

installG2()
applyWindowMaterial()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
