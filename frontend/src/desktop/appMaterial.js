// The Mac app's window sits on a native material (Liquid Glass on macOS 26+, else sidebar vibrancy;
// src-tauri/src/glass.rs). The page leaves its sidebar see-through only when one is on, so a browser, or a
// Mac where it couldn't be applied, keeps solid backgrounds.
import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { IN_APP } from '../lib/api.js'

// The material follows the window's appearance, so the window takes the app's own theme (not macOS's):
// a light material for Light, a dark one for Dark and Terminal; System (null) follows macOS again.
export async function setWindowTheme(appearance) {
  if (!IN_APP) return
  try {
    await getCurrentWindow().setTheme(appearance === 'system' ? null : appearance === 'light' ? 'light' : 'dark')
  } catch (err) {
    console.warn('Couldn’t set the window theme', err)
  }
}

export async function applyWindowMaterial() {
  if (!IN_APP) return
  try {
    const material = await invoke('window_material')
    if (material === 'liquid-glass' || material === 'vibrancy') {
      document.documentElement.classList.add('glass-native', `material-${material}`)
    }
  } catch (err) {
    console.warn('Couldn’t read the window material', err)
  }
}
