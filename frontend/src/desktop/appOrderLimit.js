// The order limit in the Mac app (#363, src-tauri/src/order_limit.rs). Only works inside Tauri.
import { invoke } from '@tauri-apps/api/core'

// Saves the limit for this IBKR account. Raising it asks macOS for Touch ID or the Mac password
// first (Rust decides, not the page); true if saved, false if that was cancelled
export function setOrderLimit(accountId, value) {
  return invoke('set_order_limit', { accountId, value })
}
