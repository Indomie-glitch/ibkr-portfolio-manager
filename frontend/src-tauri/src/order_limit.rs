//! The order limit (#363): the largest order allowed for an IBKR account, in its base currency.
//! Lowering it is always allowed; raising it needs Touch ID or the Mac password
//! (borrowing::confirm_owner), and the decision is made here, not by the page. Saved per account in
//! settings.json and sent to the backend, which checks every order against it (backend/trading.py).

use std::collections::BTreeMap;

/// Used until a limit is saved for the account (the same as the backend's ORDER_LIMIT_DEFAULT)
pub const DEFAULT: u64 = 10_000;
/// The largest limit that can be set (the backend's ORDER_LIMIT_MAX)
pub const MAX: u64 = 10_000_000;

/// The text macOS shows in its prompt, after "Portfolio Manager is trying to …"
pub const REASON: &str = "raise your order limit";

/// A limit can be any whole number from 1 to MAX. (Fractions, negatives and text never get here:
/// the command's u64 argument refuses them.)
pub fn validate(value: u64) -> Result<u64, String> {
    if (1..=MAX).contains(&value) {
        Ok(value)
    } else {
        Err(format!("Enter a whole number from 1 to {}.", group_digits(MAX)))
    }
}

/// The account's limit now: the saved one, or the default (also for a saved value out of range)
pub fn current(limits: &BTreeMap<String, u64>, account_id: &str) -> u64 {
    limits.get(account_id).copied().filter(|v| validate(*v).is_ok()).unwrap_or(DEFAULT)
}

/// Raising the limit makes orders riskier, so only that asks for the Mac's owner
pub fn needs_owner(current: u64, new: u64) -> bool {
    new > current
}

fn group_digits(value: u64) -> String {
    let digits = value.to_string();
    let mut out = String::new();
    for (i, c) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i) % 3 == 0 {
            out.push(',');
        }
        out.push(c);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn limits_are_whole_numbers_from_1_to_ten_million() {
        assert_eq!(validate(1), Ok(1));
        assert_eq!(validate(10_000_000), Ok(10_000_000));
        assert!(validate(0).is_err());
        assert_eq!(validate(10_000_001), Err("Enter a whole number from 1 to 10,000,000.".into()));
    }

    #[test]
    fn current_limit_per_account() {
        let limits = BTreeMap::from([("DU1".to_string(), 2_000), ("U9".to_string(), 50_000_000)]);
        assert_eq!(current(&limits, "DU1"), 2_000);
        assert_eq!(current(&limits, "DU2"), DEFAULT);
        // Out of range (edited by hand): the default, never the saved number
        assert_eq!(current(&limits, "U9"), DEFAULT);
    }

    #[test]
    fn only_raising_needs_the_owner() {
        assert!(needs_owner(10_000, 10_001));
        assert!(!needs_owner(10_000, 10_000));
        assert!(!needs_owner(10_000, 500));
    }

    #[test]
    fn the_command_refuses_fractions_negatives_and_text() {
        // What Tauri does with the page's JSON for a u64 argument
        for bad in ["2.5", "-5", "\"10000\"", "1e4", "true"] {
            assert!(serde_json::from_str::<u64>(bad).is_err(), "{bad}");
        }
        assert_eq!(serde_json::from_str::<u64>("10000").unwrap(), 10_000);
    }
}
