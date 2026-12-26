//! Development-only consumer contract for a future, supported frame source.
//!
//! This crate defines no transport and has no x86sim implementation. A source
//! may be added only after x86sim documents a stable frame and cancellation API.

use std::{path::PathBuf, sync::Arc, time::Duration};

pub const MAX_DIMENSION: u32 = 4096;
pub const MAX_RGBA_BYTES: usize = 8 * 1024 * 1024;

/// Exact simulator identity; a device name alone is not sufficient.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DeviceIdentity {
    pub id: String,
    pub home: PathBuf,
    pub device_path: PathBuf,
}

/// Decoded pixels at the GPUI `videoFrame(width, height, rgba)` boundary.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct RgbaFrame {
    pub sequence: u64,
    /// Timestamp relative to the frame session, not wall clock.
    pub timestamp: Duration,
    pub width: u32,
    pub height: u32,
    pub rgba: Arc<[u8]>,
}

impl RgbaFrame {
    pub fn new(
        sequence: u64,
        timestamp: Duration,
        width: u32,
        height: u32,
        rgba: Arc<[u8]>,
    ) -> Result<Self, FrameError> {
        let bytes = width
            .checked_mul(height)
            .and_then(|pixels| pixels.checked_mul(4))
            .ok_or(FrameError::InvalidFrame)? as usize;
        if width == 0
            || height == 0
            || width > MAX_DIMENSION
            || height > MAX_DIMENSION
            || bytes > MAX_RGBA_BYTES
            || rgba.len() != bytes
        {
            return Err(FrameError::InvalidFrame);
        }
        Ok(Self {
            sequence,
            timestamp,
            width,
            height,
            rgba,
        })
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrameError {
    InvalidFrame,
    IdentityMismatch,
    SourceUnavailable,
    StopUnconfirmed,
}

/// Opens an already-running, exactly identified device. Must never boot or stop it.
pub trait FrameSource: Send + Sync {
    fn open_existing(&self, identity: &DeviceIdentity)
    -> Result<Box<dyn FrameSession>, FrameError>;
}

/// Bounded consumer boundary. Implementations keep at most the latest frame;
/// `receive_latest` waits at most `timeout` and never accumulates a frame queue.
pub trait FrameSession: Send {
    fn identity(&self) -> &DeviceIdentity;
    fn receive_latest(&mut self, timeout: Duration) -> Result<Option<RgbaFrame>, FrameError>;

    /// Idempotently requests worker cancellation. It must not stop the simulator.
    fn cancel(&mut self) -> Result<(), FrameError>;

    /// Joins/releases owned resources. `Ok(())` confirms worker exit and no later frames;
    /// `StopUnconfirmed` keeps the session owned so the caller can report the failure.
    fn join(&mut self, timeout: Duration) -> Result<(), FrameError>;
}
