//! The native macOS material behind the sidebar and toolbar (#172).
//!
//! The window is transparent; this puts a system material behind the web view, and the page leaves its
//! sidebar and toolbar see-through so the material shows. Content areas have their own solid
//! backgrounds. On macOS 26 and newer it is Liquid Glass (NSGlassEffectView); on older versions a
//! sidebar vibrancy (NSVisualEffectView). macOS draws both solid by itself when "Reduce transparency"
//! is on. The page asks which one is in use (`window_material`) and styles itself to match.

use std::sync::Mutex;
use tauri::{State, WebviewWindow};

/// "liquid-glass", "vibrancy" or "none" (the page then keeps solid backgrounds)
pub struct Material(pub Mutex<&'static str>);

#[cfg(target_os = "macos")]
pub fn apply(window: &WebviewWindow) -> &'static str {
    use window_vibrancy::{apply_liquid_glass, apply_vibrancy, LiquidGlassOptions, NSGlassEffectViewStyle, NSVisualEffectMaterial, NSVisualEffectState};

    // Errors on macOS older than 26: fall back to the classic sidebar material
    if apply_liquid_glass(window, LiquidGlassOptions::new(NSGlassEffectViewStyle::Regular)).is_ok() {
        return "liquid-glass";
    }
    if apply_vibrancy(window, NSVisualEffectMaterial::Sidebar, Some(NSVisualEffectState::FollowsWindowActiveState), None).is_ok() {
        return "vibrancy";
    }
    "none"
}

#[cfg(not(target_os = "macos"))]
pub fn apply(_window: &WebviewWindow) -> &'static str {
    "none"
}

#[tauri::command]
pub fn window_material(material: State<'_, Material>) -> &'static str {
    *material.0.lock().unwrap()
}
