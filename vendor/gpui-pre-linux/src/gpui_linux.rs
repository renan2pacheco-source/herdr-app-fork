#![cfg(any(target_os = "linux", target_os = "freebsd"))]
mod linux;

#[cfg(feature = "wayland")]
pub use linux::{
    PresentationFeedbackRecord, drain_presentation_feedback, presentation_feedback_available,
    set_presentation_feedback_enabled,
};
pub use linux::{current_platform, linux_platform};
