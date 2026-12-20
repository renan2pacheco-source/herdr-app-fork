// Presentation only: callers must still keep their task/status model up to date.
pub(crate) fn agent_outputs(enabled: bool, looking: bool, sounds: bool) -> (bool, bool) {
    (enabled && sounds, enabled && !looking)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn suppresses_only_the_selected_alert_and_keeps_old_visibility_rules() {
        for looking in [false, true] {
            for sounds in [false, true] {
                assert_eq!(agent_outputs(false, looking, sounds), (false, false));
                assert_eq!(agent_outputs(true, looking, sounds), (sounds, !looking));
            }
        }
    }
}
