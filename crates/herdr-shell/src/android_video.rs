use std::{
    collections::{HashMap, VecDeque},
    ffi::OsStr,
    fs::OpenOptions,
    io::{self, Read, Write},
    net::{Shutdown, TcpListener, TcpStream},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        Arc, Condvar, Mutex, Weak,
        atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering},
    },
    time::{Duration, Instant},
};

const FRAME_HEADER_BYTES: usize = 12;
const CODEC_META_BYTES: usize = 12;
const MAX_PACKET_BYTES: u32 = 16 * 1024 * 1024;
const MAX_VIDEO_DIMENSION: u32 = 16_384;
const CONFIG_FLAG: u64 = 1 << 63;
const KEY_FRAME_FLAG: u64 = 1 << 62;
const PTS_MASK: u64 = (1 << 62) - 1;

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum PacketKind {
    Config,
    KeyFrame,
    Delta,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ScrcpyPacket {
    pub kind: PacketKind,
    pub pts_us: u64,
    pub payload: Vec<u8>,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) struct ScrcpyVideoMeta {
    pub codec_id: [u8; 4],
    pub width: u32,
    pub height: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ParseError {
    InvalidCodecMetadata,
    UnsupportedCodec,
    InvalidDimensions,
    InvalidPacketSize,
    OversizedPacket,
}

impl ScrcpyVideoMeta {
    pub(crate) fn parse(bytes: &[u8]) -> Result<Self, ParseError> {
        if bytes.len() != CODEC_META_BYTES {
            return Err(ParseError::InvalidCodecMetadata);
        }
        let codec_id: [u8; 4] = bytes[..4]
            .try_into()
            .map_err(|_| ParseError::InvalidCodecMetadata)?;
        if codec_id != *b"h264" {
            return Err(ParseError::UnsupportedCodec);
        }
        let width = u32::from_be_bytes(
            bytes[4..8]
                .try_into()
                .map_err(|_| ParseError::InvalidCodecMetadata)?,
        );
        let height = u32::from_be_bytes(
            bytes[8..12]
                .try_into()
                .map_err(|_| ParseError::InvalidCodecMetadata)?,
        );
        if width == 0 || height == 0 || width > MAX_VIDEO_DIMENSION || height > MAX_VIDEO_DIMENSION
        {
            return Err(ParseError::InvalidDimensions);
        }
        Ok(Self {
            codec_id,
            width,
            height,
        })
    }
}

#[derive(Default)]
pub(crate) struct ScrcpyPacketParser {
    header: [u8; FRAME_HEADER_BYTES],
    header_len: usize,
    expected_payload_len: Option<usize>,
    pts_us: u64,
    kind: PacketKindState,
    payload: Vec<u8>,
}

#[derive(Clone, Copy, Default)]
enum PacketKindState {
    #[default]
    Delta,
    Config,
    KeyFrame,
}

impl ScrcpyPacketParser {
    /// Consume arbitrary socket chunks and return every complete packet.
    /// At most one 16 MiB payload plus its fixed header is retained.
    pub(crate) fn push(&mut self, mut input: &[u8]) -> Result<Vec<ScrcpyPacket>, ParseError> {
        let mut packets = Vec::new();
        while !input.is_empty() {
            if self.expected_payload_len.is_none() {
                let take = (FRAME_HEADER_BYTES - self.header_len).min(input.len());
                self.header[self.header_len..self.header_len + take]
                    .copy_from_slice(&input[..take]);
                self.header_len += take;
                input = &input[take..];
                if self.header_len != FRAME_HEADER_BYTES {
                    continue;
                }
                let flags_and_pts = u64::from_be_bytes(
                    self.header[..8]
                        .try_into()
                        .expect("fixed-size frame header"),
                );
                let payload_len = u32::from_be_bytes(
                    self.header[8..12]
                        .try_into()
                        .expect("fixed-size frame header"),
                );
                if payload_len == 0 {
                    self.reset();
                    return Err(ParseError::InvalidPacketSize);
                }
                if payload_len > MAX_PACKET_BYTES {
                    self.reset();
                    return Err(ParseError::OversizedPacket);
                }
                self.pts_us = flags_and_pts & PTS_MASK;
                self.kind = if flags_and_pts & CONFIG_FLAG != 0 {
                    PacketKindState::Config
                } else if flags_and_pts & KEY_FRAME_FLAG != 0 {
                    PacketKindState::KeyFrame
                } else {
                    PacketKindState::Delta
                };
                self.expected_payload_len = Some(payload_len as usize);
            }

            let remaining = self.expected_payload_len.unwrap() - self.payload.len();
            let take = remaining.min(input.len());
            self.payload.extend_from_slice(&input[..take]);
            input = &input[take..];
            if self.payload.len() == self.expected_payload_len.unwrap() {
                packets.push(ScrcpyPacket {
                    kind: match self.kind {
                        PacketKindState::Config => PacketKind::Config,
                        PacketKindState::KeyFrame => PacketKind::KeyFrame,
                        PacketKindState::Delta => PacketKind::Delta,
                    },
                    pts_us: self.pts_us,
                    payload: std::mem::take(&mut self.payload),
                });
                self.header_len = 0;
                self.expected_payload_len = None;
            }
        }
        Ok(packets)
    }

    pub(crate) fn pending_len(&self) -> usize {
        self.header_len + self.payload.len()
    }

    pub(crate) fn reset(&mut self) {
        self.header_len = 0;
        self.expected_payload_len = None;
        self.payload.clear();
        self.pts_us = 0;
        self.kind = PacketKindState::Delta;
    }
}

// Keep compressed backlog small enough to abandon an entire reference chain
// on overload, and match the renderer's decoded frame limits.
const MAX_QUEUED_PACKETS: usize = 8;
const MAX_QUEUED_BYTES: usize = MAX_PACKET_BYTES as usize;
const MAX_RGBA_BYTES: usize = 8 * 1024 * 1024;
const MAX_RGBA_DIMENSION: u32 = 4096;
const SCRCPY_SERVER_VERSION: &str = "2.4";
const SCRCPY_SERVER_DEVICE_PATH: &str = "/data/local/tmp/herdr-scrcpy-server-2.4.jar";
const SCRCPY_SERVER_24: &[u8] = include_bytes!("../assets/scrcpy-server-v2.4");

fn resolve_adb_executable(
    android_home: Option<&OsStr>,
    android_root: Option<&OsStr>,
    home: Option<&OsStr>,
    path: Option<&OsStr>,
) -> Result<PathBuf, String> {
    let sdk = android_home
        .or(android_root)
        .map(PathBuf::from)
        .or_else(|| home.map(|home| PathBuf::from(home).join("Android/Sdk")));
    if let Some(sdk) = sdk {
        let adb = sdk
            .join("platform-tools")
            .join(if cfg!(windows) { "adb.exe" } else { "adb" });
        if adb.is_file() {
            return Ok(adb);
        }
    }
    crate::process::resolve_executable("adb", path)
}

fn adb_prefix_args(endpoint: &AdbEndpoint, serial: &str) -> Vec<String> {
    let mut args = match endpoint {
        AdbEndpoint::Local => Vec::new(),
        AdbEndpoint::RemoteTcp { host, port } => {
            vec!["-H".to_owned(), host.clone(), "-P".to_owned(), port.to_string()]
        }
    };
    args.push("-s".to_owned());
    args.push(serial.to_owned());
    args
}

fn scrcpy_server_arguments(scid: u32) -> Vec<String> {
    scrcpy_server_arguments_for(scid, false)
}

fn scrcpy_server_arguments_for(scid: u32, tunnel_forward: bool) -> Vec<String> {
    [
        SCRCPY_SERVER_VERSION.to_owned(),
        format!("scid={:08x}", scid & 0x7fff_ffff),
        "log_level=info".to_owned(),
        "audio=false".to_owned(),
        "control=true".to_owned(),
        "cleanup=true".to_owned(),
        format!("tunnel_forward={tunnel_forward}"),
        "video_codec=h264".to_owned(),
        "max_size=1280".to_owned(),
        "video_bit_rate=8000000".to_owned(),
    ]
    .into()
}

fn adb_push_arguments(serial: &str, local_path: &str) -> Vec<String> {
    adb_push_arguments_for(&AdbEndpoint::Local, serial, local_path)
}

fn adb_push_arguments_for(endpoint: &AdbEndpoint, serial: &str, local_path: &str) -> Vec<String> {
    let mut args = adb_prefix_args(endpoint, serial);
    args.extend([
        "push".to_owned(),
        local_path.to_owned(),
        SCRCPY_SERVER_DEVICE_PATH.to_owned(),
    ]);
    args
}

fn adb_reverse_arguments(serial: &str, scid: u32, port: u16) -> Vec<String> {
    adb_reverse_arguments_for(&AdbEndpoint::Local, serial, scid, port)
}

fn adb_reverse_arguments_for(endpoint: &AdbEndpoint, serial: &str, scid: u32, port: u16) -> Vec<String> {
    let mut args = adb_prefix_args(endpoint, serial);
    args.extend([
        "reverse".to_owned(),
        format!("localabstract:scrcpy_{:08x}", scid & 0x7fff_ffff),
        format!("tcp:{port}"),
    ]);
    args
}

fn adb_remove_reverse_arguments(serial: &str, scid: u32) -> Vec<String> {
    adb_remove_reverse_arguments_for(&AdbEndpoint::Local, serial, scid)
}

fn adb_remove_reverse_arguments_for(endpoint: &AdbEndpoint, serial: &str, scid: u32) -> Vec<String> {
    let mut args = adb_prefix_args(endpoint, serial);
    args.extend([
        "reverse".to_owned(),
        "--remove".to_owned(),
        format!("localabstract:scrcpy_{:08x}", scid & 0x7fff_ffff),
    ]);
    args
}

fn adb_forward_arguments_for(endpoint: &AdbEndpoint, serial: &str, scid: u32, port: u16) -> Vec<String> {
    let mut args = adb_prefix_args(endpoint, serial);
    args.extend([
        "forward".to_owned(),
        format!("tcp:{port}"),
        format!("localabstract:scrcpy_{:08x}", scid & 0x7fff_ffff),
    ]);
    args
}

fn adb_remove_forward_arguments_for(endpoint: &AdbEndpoint, serial: &str, port: u16) -> Vec<String> {
    let mut args = adb_prefix_args(endpoint, serial);
    args.extend(["forward".to_owned(), "--remove".to_owned(), format!("tcp:{port}")]);
    args
}

fn adb_server_arguments(serial: &str, scid: u32) -> Vec<String> {
    adb_server_arguments_for(&AdbEndpoint::Local, serial, scid, false)
}

fn adb_server_arguments_for(endpoint: &AdbEndpoint, serial: &str, scid: u32, tunnel_forward: bool) -> Vec<String> {
    let mut arguments = adb_prefix_args(endpoint, serial);
    arguments.extend([
        "shell".to_owned(),
        format!("CLASSPATH={SCRCPY_SERVER_DEVICE_PATH}"),
        "app_process".to_owned(),
        "/".to_owned(),
        "com.genymobile.scrcpy.Server".to_owned(),
    ]);
    arguments.extend(scrcpy_server_arguments_for(scid, tunnel_forward));
    arguments
}

#[derive(Clone, Copy)]
pub(crate) enum TouchAction {
    Down,
    Up,
    Move,
    Cancel,
}

#[derive(Clone, Copy)]
pub(crate) enum KeyAction {
    Down,
    Up,
}

fn serialize_touch(action: TouchAction, x: u32, y: u32, width: u32, height: u32) -> [u8; 32] {
    let mut message = [0; 32];
    message[0] = 2; // SC_CONTROL_MSG_TYPE_INJECT_TOUCH_EVENT in scrcpy 2.4
    message[1] = match action {
        TouchAction::Down => 0, // AMOTION_EVENT_ACTION_DOWN
        TouchAction::Up => 1,   // AMOTION_EVENT_ACTION_UP
        TouchAction::Move => 2, // AMOTION_EVENT_ACTION_MOVE
        TouchAction::Cancel => 3,
    };
    message[2..10].copy_from_slice(&u64::MAX.wrapping_sub(1).to_be_bytes()); // generic finger
    message[10..14].copy_from_slice(&x.to_be_bytes());
    message[14..18].copy_from_slice(&y.to_be_bytes());
    message[18..20].copy_from_slice(&(width as u16).to_be_bytes());
    message[20..22].copy_from_slice(&(height as u16).to_be_bytes());
    let pressure = if matches!(action, TouchAction::Up | TouchAction::Cancel) {
        0
    } else {
        u16::MAX
    };
    message[22..24].copy_from_slice(&pressure.to_be_bytes());
    message
}

fn serialize_keycode(action: KeyAction, keycode: u32, repeat: u32, metastate: u32) -> [u8; 14] {
    let mut message = [0; 14];
    message[0] = 0; // SC_CONTROL_MSG_TYPE_INJECT_KEYCODE
    message[1] = match action {
        KeyAction::Down => 0,
        KeyAction::Up => 1,
    };
    message[2..6].copy_from_slice(&keycode.to_be_bytes());
    message[6..10].copy_from_slice(&repeat.to_be_bytes());
    message[10..14].copy_from_slice(&metastate.to_be_bytes());
    message
}

fn serialize_text(text: &str) -> Vec<u8> {
    let bytes = text.as_bytes();
    let len = bytes.len().min(300);
    let mut message = Vec::with_capacity(5 + len);
    message.push(1); // SC_CONTROL_MSG_TYPE_INJECT_TEXT
    message.extend_from_slice(&(len as u32).to_be_bytes());
    message.extend_from_slice(&bytes[..len]);
    message
}

fn serialize_scroll(
    x: u32,
    y: u32,
    width: u32,
    height: u32,
    hscroll: i16,
    vscroll: i16,
) -> [u8; 21] {
    let mut message = [0; 21];
    message[0] = 3; // SC_CONTROL_MSG_TYPE_INJECT_SCROLL_EVENT
    message[1..5].copy_from_slice(&x.to_be_bytes());
    message[5..9].copy_from_slice(&y.to_be_bytes());
    message[9..11].copy_from_slice(&(width as u16).to_be_bytes());
    message[11..13].copy_from_slice(&(height as u16).to_be_bytes());
    message[13..15].copy_from_slice(&hscroll.to_be_bytes());
    message[15..17].copy_from_slice(&vscroll.to_be_bytes());
    // buttons = 0 (bytes 17..21)
    message
}

fn serialize_set_clipboard(sequence: u64, text: &str, paste: bool) -> Vec<u8> {
    let bytes = text.as_bytes();
    let len = bytes.len().min(256 * 1024);
    let mut message = Vec::with_capacity(14 + len);
    message.push(9); // SC_CONTROL_MSG_TYPE_SET_CLIPBOARD
    message.extend_from_slice(&sequence.to_be_bytes());
    message.push(u8::from(paste));
    message.extend_from_slice(&(len as u32).to_be_bytes());
    message.extend_from_slice(&bytes[..len]);
    message
}

#[derive(Clone)]
pub(crate) struct ReadySurfaceFrame {
    pub width: u32,
    pub height: u32,
    pub image: Arc<gpui::RenderImage>,
}

pub(crate) fn bgra_to_render_image(width: u32, height: u32, bgra: &[u8]) -> Option<Arc<gpui::RenderImage>> {
    bgra_vec_to_render_image(width, height, bgra.to_vec())
}

pub(crate) fn bgra_vec_to_render_image(width: u32, height: u32, bgra: Vec<u8>) -> Option<Arc<gpui::RenderImage>> {
    let pixels = image::RgbaImage::from_raw(width, height, bgra)?;
    let frames = smallvec::smallvec![image::Frame::new(pixels)];
    Some(Arc::new(gpui::RenderImage::new(frames)))
}

#[derive(Debug)]
pub(crate) struct DecodedVideoFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Arc<[u8]>,
    pub surface: Option<Arc<gpui::RenderImage>>,
    pub pts_us: u64,
    pub decoded_at: Instant,
}

static NEXT_SESSION_ID: AtomicU64 = AtomicU64::new(1);

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum ScrcpySessionStatus {
    Starting,
    Ready,
    Disconnected,
    Stopped,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ScrcpySessionSnapshot {
    pub id: u64,
    pub serial: String,
    pub status: ScrcpySessionStatus,
    pub metadata: Option<ScrcpyVideoMeta>,
    pub error: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq)]
pub(crate) struct ScrcpyMetrics {
    pub codec: String,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub packets_received: u64,
    pub frames_decoded: u64,
    pub frames_handed_to_ui: u64,
    pub frames_dropped: u64,
    pub resyncs: u64,
    pub touch_attempts: u64,
    pub touch_events_sent: u64,
    pub touch_errors: u64,
    pub touch_acknowledged: Option<u64>,
    pub source_fps: Option<f64>,
    pub first_frame_ms: Option<u64>,
    pub frame_age_ms: Option<u64>,
    pub frames_presented: Option<u64>,
    pub decoder: String,
    pub last_error: Option<String>,
}

#[derive(Default)]
pub(crate) struct ScrcpySessionRegistry {
    sessions: Mutex<HashMap<String, Weak<ScrcpySessionShared>>>,
    by_id: Mutex<HashMap<u64, Weak<ScrcpySessionShared>>>,
}

#[derive(Clone)]
pub(crate) struct ScrcpySession(Arc<ScrcpySessionShared>);

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum AdbEndpoint {
    Local,
    RemoteTcp { host: String, port: u16 },
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) struct ParsedDeviceTarget {
    pub(crate) key: String,
    pub(crate) endpoint: AdbEndpoint,
    pub(crate) serial: String,
}

fn valid_adb_host(host: &str) -> bool {
    !host.is_empty()
        && host.len() <= 253
        && host
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._".contains(&b))
}

pub(crate) fn parse_device_target(raw: &str) -> Result<ParsedDeviceTarget, &'static str> {
    if let Some(serial) = raw.strip_prefix("local:") {
        if !valid_adb_serial(serial) {
            return Err("invalid Android device serial");
        }
        return Ok(ParsedDeviceTarget {
            key: format!("local:{serial}"),
            endpoint: AdbEndpoint::Local,
            serial: serial.to_owned(),
        });
    }
    if let Some(rest) = raw.strip_prefix("remote:") {
        let parts: Vec<&str> = rest.splitn(3, ':').collect();
        let (host, port, serial) = match parts.as_slice() {
            [host, port_str, serial] if port_str.chars().all(|c| c.is_ascii_digit()) => {
                let port = port_str
                    .parse::<u16>()
                    .ok()
                    .filter(|&p| p > 0)
                    .ok_or("invalid remote ADB port")?;
                (*host, port, *serial)
            }
            [host, serial] => (*host, 5037u16, *serial),
            _ => return Err("invalid remote Android device target"),
        };
        if !valid_adb_host(host) || !valid_adb_serial(serial) {
            return Err("invalid remote Android device target");
        }
        return Ok(ParsedDeviceTarget {
            key: format!("remote:{host}:{port}:{serial}"),
            endpoint: AdbEndpoint::RemoteTcp {
                host: host.to_owned(),
                port,
            },
            serial: serial.to_owned(),
        });
    }
    if !valid_adb_serial(raw) {
        return Err("invalid Android device serial");
    }
    Ok(ParsedDeviceTarget {
        key: format!("local:{raw}"),
        endpoint: AdbEndpoint::Local,
        serial: raw.to_owned(),
    })
}

struct ScrcpySessionShared {
    id: u64,
    serial: String,
    endpoint: AdbEndpoint,
    stopping: AtomicBool,
    owners: AtomicUsize,
    adb_cancellation: crate::process::Cancellation,
    control: Mutex<Option<TcpStream>>,
    state: Mutex<ScrcpySessionState>,
    changed: Condvar,
}

struct ScrcpySessionState {
    status: ScrcpySessionStatus,
    metadata: Option<ScrcpyVideoMeta>,
    error: Option<String>,
    latest: Option<DecodedVideoFrame>,
    surface: Option<ReadySurfaceFrame>,
    surface_dirty: bool,
    metrics: ScrcpyMetrics,
    started_at: Instant,
    last_decoded_at: Option<Instant>,
    pts_window: VecDeque<u64>,
    clipboard_seq: u64,
}

impl ScrcpySessionRegistry {
    /// Reserve one live session per exact (endpoint, serial) target. `started` is false when
    /// an active owner already exists and is reused.
    pub(crate) fn reserve(&self, target: &str) -> Result<(ScrcpySession, bool), &'static str> {
        let parsed = parse_device_target(target)?;
        let mut sessions = self.sessions.lock().unwrap();
        sessions.retain(|_, session| session.strong_count() > 0);
        if let Some(session) = sessions.get(&parsed.key).and_then(Weak::upgrade) {
            let active = matches!(
                session.state.lock().unwrap().status,
                ScrcpySessionStatus::Starting | ScrcpySessionStatus::Ready
            );
            if active {
                return Ok((ScrcpySession(session), false));
            }
        }
        let session = Arc::new(ScrcpySessionShared {
            id: NEXT_SESSION_ID.fetch_add(1, Ordering::Relaxed),
            serial: parsed.serial,
            endpoint: parsed.endpoint,
            stopping: AtomicBool::new(false),
            owners: AtomicUsize::new(0),
            adb_cancellation: crate::process::Cancellation::new(),
            control: Mutex::new(None),
            state: Mutex::new(ScrcpySessionState {
                status: ScrcpySessionStatus::Starting,
                metadata: None,
                error: None,
                latest: None,
                surface: None,
                surface_dirty: false,
                metrics: ScrcpyMetrics {
                    codec: "h264".to_owned(),
                    decoder: "probing".to_owned(),
                    ..ScrcpyMetrics::default()
                },
                started_at: Instant::now(),
                last_decoded_at: None,
                pts_window: VecDeque::with_capacity(30),
                clipboard_seq: 1,
            }),
            changed: Condvar::new(),
        });
        sessions.insert(parsed.key, Arc::downgrade(&session));
        let mut by_id = self.by_id.lock().unwrap();
        by_id.retain(|_, s| s.strong_count() > 0);
        by_id.insert(session.id, Arc::downgrade(&session));
        Ok((ScrcpySession(session), true))
    }

    pub(crate) fn get_by_id(&self, id: u64) -> Option<ScrcpySession> {
        let mut by_id = self.by_id.lock().unwrap();
        by_id.retain(|_, s| s.strong_count() > 0);
        by_id.get(&id).and_then(Weak::upgrade).map(ScrcpySession)
    }
}

pub(crate) fn lookup_scrcpy_session(id: u64) -> Option<ScrcpySession> {
    SCRCPY_SESSIONS.get()?.get_by_id(id)
}

fn valid_adb_serial(serial: &str) -> bool {
    !serial.is_empty()
        && serial.len() <= 256
        && serial
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-._:".contains(&byte))
}

impl ScrcpySession {
    pub(crate) fn id(&self) -> u64 {
        self.0.id
    }

    pub(crate) fn retain_owner(&self) {
        self.0.owners.fetch_add(1, Ordering::Relaxed);
    }

    pub(crate) fn release_owner(&self) {
        if self.0.owners.fetch_sub(1, Ordering::AcqRel) == 1 {
            self.stop();
        }
    }

    pub(crate) fn snapshot(&self) -> ScrcpySessionSnapshot {
        let state = self.0.state.lock().unwrap();
        ScrcpySessionSnapshot {
            id: self.0.id,
            serial: self.0.serial.clone(),
            status: state.status,
            metadata: state.metadata,
            error: state.error.clone(),
        }
    }

    pub(crate) fn metrics(&self) -> ScrcpyMetrics {
        let state = self.0.state.lock().unwrap();
        let mut metrics = state.metrics.clone();
        metrics.width = state.metadata.map(|meta| meta.width);
        metrics.height = state.metadata.map(|meta| meta.height);
        metrics.last_error = state.error.clone();
        metrics.frame_age_ms = state
            .last_decoded_at
            .map(|at| at.elapsed().as_millis().min(u64::MAX as u128) as u64);
        metrics
    }

    pub(crate) fn note_packet(&self, kind: PacketKind) {
        let mut state = self.0.state.lock().unwrap();
        state.metrics.packets_received = state.metrics.packets_received.saturating_add(1);
        if kind == PacketKind::Config {
            state.pts_window.clear();
            state.metrics.source_fps = None;
        }
    }

    pub(crate) fn note_resync(&self) {
        let mut state = self.0.state.lock().unwrap();
        state.metrics.resyncs = state.metrics.resyncs.saturating_add(1);
    }

    fn set_decoder(&self, decoder: &str) {
        self.0.state.lock().unwrap().metrics.decoder = decoder.to_owned();
    }

    /// Wait only for the first decoded frame, not merely for socket or codec
    /// metadata. Returns false on timeout or terminal lifecycle state.
    pub(crate) fn wait_ready(&self, timeout: Duration) -> bool {
        self.wait_ready_cancellable(timeout, &AtomicBool::new(false))
            .unwrap_or(false)
    }

    pub(crate) fn cancel_ready_wait(&self, cancelled: &AtomicBool) {
        cancelled.store(true, Ordering::Release);
        let _state = self.0.state.lock().unwrap();
        self.0.changed.notify_all();
    }

    pub(crate) fn wait_ready_cancellable(
        &self,
        timeout: Duration,
        cancelled: &AtomicBool,
    ) -> Result<bool, ()> {
        let deadline = Instant::now() + timeout;
        let state = self.0.state.lock().unwrap();
        let mut state = state;
        loop {
            if cancelled.load(Ordering::Acquire) {
                return Err(());
            }
            if state.status != ScrcpySessionStatus::Starting {
                return Ok(state.status == ScrcpySessionStatus::Ready);
            }
            let remaining = deadline.saturating_duration_since(Instant::now());
            if remaining.is_zero() {
                return Ok(false);
            }
            let (next, result) = self.0.changed.wait_timeout(state, remaining).unwrap();
            state = next;
            if result.timed_out() && state.status == ScrcpySessionStatus::Starting {
                return Ok(false);
            }
        }
    }

    pub(crate) fn set_metadata(&self, metadata: ScrcpyVideoMeta) {
        let mut state = self.0.state.lock().unwrap();
        if matches!(
            state.status,
            ScrcpySessionStatus::Starting | ScrcpySessionStatus::Ready
        ) {
            state.metadata = Some(metadata);
            state.status = ScrcpySessionStatus::Starting;
            state.latest = None;
            self.0.changed.notify_all();
        }
    }

    pub(crate) fn publish_frame(&self, frame: DecodedVideoFrame) {
        let mut state = self.0.state.lock().unwrap();
        if matches!(
            state.status,
            ScrcpySessionStatus::Starting | ScrcpySessionStatus::Ready
        ) {
            if state.latest.is_some() || state.surface_dirty {
                state.metrics.frames_dropped = state.metrics.frames_dropped.saturating_add(1);
            }
            let now = Instant::now();
            state.metrics.frames_decoded = state.metrics.frames_decoded.saturating_add(1);
            if state.metrics.first_frame_ms.is_none() {
                state.metrics.first_frame_ms = Some(
                    now.saturating_duration_since(state.started_at)
                        .as_millis()
                        .min(u64::MAX as u128) as u64,
                );
            }
            state.last_decoded_at = Some(frame.decoded_at);
            state.pts_window.push_back(frame.pts_us);
            while state.pts_window.len() > 30 {
                state.pts_window.pop_front();
            }
            if let (Some(first), Some(last)) = (state.pts_window.front(), state.pts_window.back())
                && last > first
            {
                state.metrics.source_fps = Some(
                    (state.pts_window.len().saturating_sub(1) as f64) * 1_000_000.0
                        / (*last - *first) as f64,
                );
            }
            if let Some(metadata) = &mut state.metadata {
                metadata.width = frame.width;
                metadata.height = frame.height;
            }
            state.status = ScrcpySessionStatus::Ready;
            if let Some(image) = frame.surface.clone() {
                state.surface = Some(ReadySurfaceFrame {
                    width: frame.width,
                    height: frame.height,
                    image,
                });
                state.surface_dirty = true;
            }
            state.latest = Some(frame);
            self.0.changed.notify_all();
        }
    }

    pub(crate) fn wait_surface_frame(&self, timeout: Duration) -> bool {
        let state = self.0.state.lock().unwrap();
        let (state, _) = self
            .0
            .changed
            .wait_timeout_while(state, timeout, |state| {
                !state.surface_dirty
                    && matches!(
                        state.status,
                        ScrcpySessionStatus::Starting | ScrcpySessionStatus::Ready
                    )
            })
            .unwrap();
        state.surface_dirty
    }

    pub(crate) fn current_surface(&self) -> Option<ReadySurfaceFrame> {
        let mut state = self.0.state.lock().unwrap();
        if state.surface_dirty {
            state.surface_dirty = false;
            state.metrics.frames_handed_to_ui = state.metrics.frames_handed_to_ui.saturating_add(1);
            state.metrics.frames_presented = Some(
                state.metrics.frames_presented.unwrap_or(0).saturating_add(1),
            );
        }
        state.surface.clone()
    }

    pub(crate) fn ptr_eq(&self, other: &Self) -> bool {
        Arc::ptr_eq(&self.0, &other.0)
    }

    pub(crate) fn send_keycode(
        &self,
        action: KeyAction,
        keycode: u32,
        repeat: u32,
        metastate: u32,
    ) -> Result<(), String> {
        self.write_control(&serialize_keycode(action, keycode, repeat, metastate))
    }

    pub(crate) fn send_text(&self, text: &str) -> Result<(), String> {
        if text.is_ascii() {
            self.write_control(&serialize_text(text))
        } else {
            self.set_clipboard_paste(text, true)
        }
    }

    pub(crate) fn set_clipboard_paste(&self, text: &str, paste: bool) -> Result<(), String> {
        let seq = {
            let mut state = self.0.state.lock().unwrap();
            let seq = state.clipboard_seq;
            state.clipboard_seq = state.clipboard_seq.wrapping_add(1);
            seq
        };
        self.write_control(&serialize_set_clipboard(seq, text, paste))
    }

    pub(crate) fn send_scroll(
        &self,
        x: u32,
        y: u32,
        hscroll: i16,
        vscroll: i16,
    ) -> Result<(), String> {
        let metadata = self
            .0
            .state
            .lock()
            .unwrap()
            .metadata
            .ok_or_else(|| "Android video session has no screen metadata".to_owned())?;
        if x >= metadata.width || y >= metadata.height {
            return Err("scroll coordinates are outside the Android screen".to_owned());
        }
        self.write_control(&serialize_scroll(
            x,
            y,
            metadata.width,
            metadata.height,
            hscroll,
            vscroll,
        ))
    }

    pub(crate) fn rotate_device(&self) -> Result<(), String> {
        self.write_control(&[11]) // SC_CONTROL_MSG_TYPE_ROTATE_DEVICE
    }

    fn write_control(&self, message: &[u8]) -> Result<(), String> {
        let mut control = self.0.control.lock().unwrap();
        let control = control
            .as_mut()
            .ok_or_else(|| "Android control socket is not connected".to_owned())?;
        control
            .write_all(message)
            .map_err(|_| "sending Android control event failed".to_owned())
    }

    pub(crate) fn take_latest_frame(&self) -> Option<DecodedVideoFrame> {
        let mut state = self.0.state.lock().unwrap();
        let frame = state.latest.take();
        if frame.is_some() {
            state.metrics.frames_handed_to_ui = state.metrics.frames_handed_to_ui.saturating_add(1);
        }
        frame
    }

    pub(crate) fn wait_frame(&self, timeout: Duration) -> Option<DecodedVideoFrame> {
        let state = self.0.state.lock().unwrap();
        let (mut state, _) = self
            .0
            .changed
            .wait_timeout_while(state, timeout, |state| {
                state.latest.is_none()
                    && matches!(
                        state.status,
                        ScrcpySessionStatus::Starting | ScrcpySessionStatus::Ready
                    )
            })
            .unwrap();
        let frame = state.latest.take();
        if frame.is_some() {
            state.metrics.frames_handed_to_ui = state.metrics.frames_handed_to_ui.saturating_add(1);
        }
        frame
    }

    pub(crate) fn disconnect(&self, error: String) {
        let mut state = self.0.state.lock().unwrap();
        if state.status != ScrcpySessionStatus::Stopped {
            state.status = ScrcpySessionStatus::Disconnected;
            state.error = Some(error);
            state.latest = None;
            self.0.changed.notify_all();
        }
    }

    pub(crate) fn stop(&self) {
        self.0.stopping.store(true, Ordering::Release);
        self.0.adb_cancellation.cancel();
        if let Some(control) = self.0.control.lock().unwrap().take() {
            let _ = control.shutdown(Shutdown::Both);
        }
        let mut state = self.0.state.lock().unwrap();
        state.status = ScrcpySessionStatus::Stopped;
        state.latest = None;
        self.0.changed.notify_all();
    }

    pub(crate) fn send_touch(&self, action: TouchAction, x: u32, y: u32) -> Result<(), String> {
        let result = self.send_touch_inner(action, x, y);
        let mut state = self.0.state.lock().unwrap();
        state.metrics.touch_attempts = state.metrics.touch_attempts.saturating_add(1);
        if result.is_ok() {
            state.metrics.touch_events_sent = state.metrics.touch_events_sent.saturating_add(1);
        } else {
            state.metrics.touch_errors = state.metrics.touch_errors.saturating_add(1);
        }
        result
    }

    fn send_touch_inner(&self, action: TouchAction, x: u32, y: u32) -> Result<(), String> {
        let metadata = self
            .0
            .state
            .lock()
            .unwrap()
            .metadata
            .ok_or_else(|| "Android video session has no screen metadata".to_owned())?;
        if x >= metadata.width || y >= metadata.height {
            return Err("touch coordinates are outside the Android screen".to_owned());
        }
        let message = serialize_touch(action, x, y, metadata.width, metadata.height);
        let mut control = self.0.control.lock().unwrap();
        let control = control
            .as_mut()
            .ok_or_else(|| "Android control socket is not connected".to_owned())?;
        control
            .write_all(&message)
            .map_err(|_| "sending Android touch event failed".to_owned())
    }
}

static SCRCPY_SESSIONS: std::sync::OnceLock<ScrcpySessionRegistry> = std::sync::OnceLock::new();

pub(crate) fn start_scrcpy_session(serial: &str) -> Result<(ScrcpySession, bool), String> {
    let registry = SCRCPY_SESSIONS.get_or_init(ScrcpySessionRegistry::default);
    let (session, started) = registry.reserve(serial).map_err(str::to_owned)?;
    if !started {
        return Ok((session, false));
    }
    let thread_session = session.clone();
    if let Err(error) = std::thread::Builder::new()
        .name(format!("scrcpy-{}", session.id()))
        .spawn(move || run_scrcpy_session(thread_session))
    {
        session.stop();
        return Err(format!("starting Android video session failed: {error}"));
    }
    Ok((session, true))
}

fn run_scrcpy_session(session: ScrcpySession) {
    if let Err(error) = run_scrcpy_session_inner(&session) {
        session.disconnect(error);
    }
}

fn run_scrcpy_session_inner(session: &ScrcpySession) -> Result<(), String> {
    let adb = resolve_adb_executable(
        std::env::var_os("ANDROID_HOME").as_deref(),
        std::env::var_os("ANDROID_SDK_ROOT").as_deref(),
        std::env::var_os("HOME")
            .or_else(|| std::env::var_os("USERPROFILE"))
            .as_deref(),
        std::env::var_os("PATH").as_deref(),
    )?;
    let (worker, frames) =
        DecoderWorker::start_for_session(Some(session.clone()))
            .map_err(|_| "starting H.264 decoder failed")?;
    let probe_deadline = Instant::now() + Duration::from_secs(10);
    loop {
        match worker.capabilities() {
            DecoderCapabilities::Hardware(kind) => {
                session.set_decoder(match kind {
                    HardwareDecoder::Cuda => "cuda",
                    HardwareDecoder::Vaapi => "vaapi",
                    HardwareDecoder::Software => "software",
                });
                break;
            }
            DecoderCapabilities::Unavailable(reason) => {
                session.set_decoder(match reason {
                    DecoderUnavailable::UnsupportedPlatform => "unsupported",
                    DecoderUnavailable::BuildDisabled => "build-disabled",
                    DecoderUnavailable::NoWorkingHardware => "unavailable",
                });
                return Err("no working hardware H.264 decoder is available".to_owned());
            }
            DecoderCapabilities::Probing if Instant::now() < probe_deadline => {
                if session.0.stopping.load(Ordering::Acquire) {
                    return Ok(());
                }
                std::thread::sleep(Duration::from_millis(5));
            }
            DecoderCapabilities::Probing => return Err("H.264 decoder probe timed out".to_owned()),
        }
    }

    let endpoint = session.0.endpoint.clone();
    let tunnel_forward = matches!(endpoint, AdbEndpoint::RemoteTcp { .. });
    let listener = TcpListener::bind(("127.0.0.1", 0))
        .map_err(|_| "opening the local scrcpy socket failed".to_owned())?;
    listener
        .set_nonblocking(true)
        .map_err(|_| "configuring the local scrcpy socket failed".to_owned())?;
    let port = listener
        .local_addr()
        .map_err(|_| "reading the local scrcpy port failed".to_owned())?
        .port();
    let scid = session.id() as u32 & 0x7fff_ffff;
    let artifact = materialize_scrcpy_server(session.id())?;
    run_adb(
        &adb,
        &adb_push_arguments_for(&endpoint, &session.0.serial, artifact.path_string()?),
        session.0.adb_cancellation.clone(),
    )?;
    drop(artifact);
    if tunnel_forward {
        drop(listener);
        run_adb(
            &adb,
            &adb_forward_arguments_for(&endpoint, &session.0.serial, scid, port),
            session.0.adb_cancellation.clone(),
        )?;
        if session.0.stopping.load(Ordering::Acquire) {
            let _ = run_adb(
                &adb,
                &adb_remove_forward_arguments_for(&endpoint, &session.0.serial, port),
                crate::process::Cancellation::new(),
            );
            return Ok(());
        }
        let mut cmd = Command::new(&adb);
        cmd.args(adb_server_arguments_for(&endpoint, &session.0.serial, scid, true))
            .env_clear()
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null());
        for key in ["PATH", "HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT", "ADB_SERVER_SOCKET", "ANDROID_ADB_SERVER_ADDRESS", "ANDROID_ADB_SERVER_PORT"] {
            if let Some(val) = std::env::var_os(key) {
                cmd.env(key, val);
            }
        }
        let mut server = match cmd.spawn() {
            Ok(server) => server,
            Err(_) => {
                let _ = run_adb(
                    &adb,
                    &adb_remove_forward_arguments_for(&endpoint, &session.0.serial, port),
                    crate::process::Cancellation::new(),
                );
                return Err("launching scrcpy on the selected device failed".to_owned());
            }
        };
        let result = serve_scrcpy_stream_with(
            session,
            ScrcpyTransport::Forward(port),
            &mut server,
            &worker,
            &frames,
        );
        let _ = server.kill();
        let _ = server.wait();
        let _ = run_adb(
            &adb,
            &adb_remove_forward_arguments_for(&endpoint, &session.0.serial, port),
            crate::process::Cancellation::new(),
        );
        return result;
    }

    run_adb(
        &adb,
        &adb_reverse_arguments_for(&endpoint, &session.0.serial, scid, port),
        session.0.adb_cancellation.clone(),
    )?;
    if session.0.stopping.load(Ordering::Acquire) {
        let _ = run_adb(
            &adb,
            &adb_remove_reverse_arguments_for(&endpoint, &session.0.serial, scid),
            crate::process::Cancellation::new(),
        );
        return Ok(());
    }

    let mut cmd = Command::new(&adb);
    cmd.args(adb_server_arguments_for(&endpoint, &session.0.serial, scid, false))
        .env_clear()
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null());
    for key in ["PATH", "HOME", "ANDROID_HOME", "ANDROID_SDK_ROOT", "ADB_SERVER_SOCKET", "ANDROID_ADB_SERVER_ADDRESS", "ANDROID_ADB_SERVER_PORT"] {
        if let Some(val) = std::env::var_os(key) {
            cmd.env(key, val);
        }
    }
    let mut server = match cmd.spawn() {
        Ok(server) => server,
        Err(_) => {
            let _ = run_adb(
                &adb,
                &adb_remove_reverse_arguments_for(&endpoint, &session.0.serial, scid),
                crate::process::Cancellation::new(),
            );
            return Err("launching scrcpy on the selected device failed".to_owned());
        }
    };
    let result = serve_scrcpy_stream(session, &listener, &mut server, &worker, &frames);
    let _ = server.kill();
    let _ = server.wait();
    let _ = run_adb(
        &adb,
        &adb_remove_reverse_arguments_for(&endpoint, &session.0.serial, scid),
        crate::process::Cancellation::new(),
    );
    result
}

struct TempServerArtifact(PathBuf);

impl TempServerArtifact {
    fn path_string(&self) -> Result<&str, String> {
        self.0
            .to_str()
            .ok_or_else(|| "temporary scrcpy artifact path is not UTF-8".to_owned())
    }
}

impl Drop for TempServerArtifact {
    fn drop(&mut self) {
        let _ = std::fs::remove_file(&self.0);
    }
}

fn materialize_scrcpy_server(session_id: u64) -> Result<TempServerArtifact, String> {
    let path = std::env::temp_dir().join(format!(
        "herdr-scrcpy-server-{}-{session_id}.jar",
        std::process::id()
    ));
    let mut file = OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|_| "creating the temporary scrcpy server file failed".to_owned())?;
    if let Err(error) = file.write_all(SCRCPY_SERVER_24).and_then(|()| file.flush()) {
        let _ = std::fs::remove_file(&path);
        return Err(format!("writing the scrcpy server file failed: {error}"));
    }
    Ok(TempServerArtifact(path))
}

fn classify_adb_error(stderr: &str, stdout: &str) -> String {
    let raw = if !stderr.trim().is_empty() { stderr } else { stdout };
    let lower = raw.to_ascii_lowercase();
    if lower.contains("unauthorized") {
        return "ADB device is unauthorized (accept USB/ADB debugging prompt)".to_owned();
    }
    if lower.contains("offline") {
        return "ADB device is offline".to_owned();
    }
    if lower.contains("not found") {
        return "ADB device was not found".to_owned();
    }
    if lower.contains("cannot bind") || lower.contains("address already in use") {
        return "ADB port forward failed (address already in use)".to_owned();
    }
    let line = raw
        .lines()
        .map(str::trim)
        .find(|l| !l.is_empty())
        .unwrap_or("ADB operation failed for the selected serial");
    let capped: String = line.chars().take(160).collect();
    format!("ADB error: {capped}")
}

fn run_adb(
    adb: &PathBuf,
    arguments: &[String],
    cancellation: crate::process::Cancellation,
) -> Result<(), String> {
    let command = adb
        .to_str()
        .ok_or_else(|| "ADB executable path is not UTF-8".to_owned())?;
    let output = crate::process::run_bounded(
        command,
        arguments,
        crate::process::Limits::default(),
        cancellation,
    )?;
    if output.code == 0 {
        Ok(())
    } else {
        Err(classify_adb_error(&output.stderr, &output.stdout))
    }
}

enum ScrcpyTransport<'a> {
    Reverse(&'a TcpListener),
    Forward(u16),
}

fn open_scrcpy_socket(
    transport: &ScrcpyTransport<'_>,
    session: &ScrcpySession,
    server: &mut Child,
    deadline: Instant,
) -> Result<TcpStream, String> {
    match transport {
        ScrcpyTransport::Reverse(listener) => accept_scrcpy_socket(listener, session, server, deadline),
        ScrcpyTransport::Forward(port) => connect_scrcpy_forward_socket(*port, session, server, deadline),
    }
}

fn connect_scrcpy_forward_socket(
    port: u16,
    session: &ScrcpySession,
    server: &mut Child,
    deadline: Instant,
) -> Result<TcpStream, String> {
    loop {
        if session.0.stopping.load(Ordering::Acquire) {
            return Err("session stopped during scrcpy startup".to_owned());
        }
        if server
            .try_wait()
            .map_err(|_| "checking scrcpy startup failed".to_owned())?
            .is_some()
        {
            return Err("scrcpy server exited before connecting".to_owned());
        }
        if let Ok(stream) = TcpStream::connect(("127.0.0.1", port)) {
            stream
                .set_read_timeout(Some(Duration::from_millis(100)))
                .map_err(|_| "configuring scrcpy socket reads failed".to_owned())?;
            stream
                .set_nodelay(true)
                .map_err(|_| "configuring scrcpy socket latency failed".to_owned())?;
            stream
                .set_write_timeout(Some(Duration::from_millis(250)))
                .map_err(|_| "configuring scrcpy control writes failed".to_owned())?;
            return Ok(stream);
        }
        if Instant::now() >= deadline {
            return Err("scrcpy forward connection timed out".to_owned());
        }
        std::thread::sleep(Duration::from_millis(20));
    }
}

fn accept_scrcpy_socket(
    listener: &TcpListener,
    session: &ScrcpySession,
    server: &mut Child,
    deadline: Instant,
) -> Result<TcpStream, String> {
    loop {
        if session.0.stopping.load(Ordering::Acquire) {
            return Err("session stopped during scrcpy startup".to_owned());
        }
        if server
            .try_wait()
            .map_err(|_| "checking scrcpy startup failed".to_owned())?
            .is_some()
        {
            return Err("scrcpy server exited before connecting".to_owned());
        }
        match listener.accept() {
            Ok((stream, _)) => {
                stream
                    .set_read_timeout(Some(Duration::from_millis(100)))
                    .map_err(|_| "configuring scrcpy socket reads failed".to_owned())?;
                stream
                    .set_nodelay(true)
                    .map_err(|_| "configuring scrcpy socket latency failed".to_owned())?;
                stream
                    .set_write_timeout(Some(Duration::from_millis(250)))
                    .map_err(|_| "configuring scrcpy control writes failed".to_owned())?;
                return Ok(stream);
            }
            Err(error) if error.kind() == io::ErrorKind::WouldBlock => {}
            Err(_) => return Err("accepting scrcpy socket failed".to_owned()),
        }
        if Instant::now() >= deadline {
            return Err("scrcpy server connection timed out".to_owned());
        }
        std::thread::sleep(Duration::from_millis(5));
    }
}

fn read_scrcpy_exact(
    stream: &mut TcpStream,
    bytes: &mut [u8],
    session: &ScrcpySession,
    server: &mut Child,
    deadline: Instant,
) -> Result<(), String> {
    let mut offset = 0;
    while offset < bytes.len() {
        if session.0.stopping.load(Ordering::Acquire) {
            return Err("session stopped during scrcpy handshake".to_owned());
        }
        if server
            .try_wait()
            .map_err(|_| "checking scrcpy startup failed".to_owned())?
            .is_some()
        {
            return Err("scrcpy server exited during handshake".to_owned());
        }
        match stream.read(&mut bytes[offset..]) {
            Ok(0) => return Err("scrcpy socket closed during handshake".to_owned()),
            Ok(read) => offset += read,
            Err(error)
                if matches!(
                    error.kind(),
                    io::ErrorKind::WouldBlock
                        | io::ErrorKind::TimedOut
                        | io::ErrorKind::Interrupted
                ) => {}
            Err(_) => return Err("reading scrcpy handshake failed".to_owned()),
        }
        if Instant::now() >= deadline {
            return Err("scrcpy handshake timed out".to_owned());
        }
    }
    Ok(())
}

fn serve_scrcpy_stream(
    session: &ScrcpySession,
    listener: &TcpListener,
    server: &mut Child,
    worker: &DecoderWorker,
    frames: &NewestFrameReceiver,
) -> Result<(), String> {
    serve_scrcpy_stream_with(session, ScrcpyTransport::Reverse(listener), server, worker, frames)
}

fn serve_scrcpy_stream_with(
    session: &ScrcpySession,
    transport: ScrcpyTransport<'_>,
    server: &mut Child,
    worker: &DecoderWorker,
    frames: &NewestFrameReceiver,
) -> Result<(), String> {
    let startup_deadline = Instant::now() + Duration::from_secs(15);
    let mut video = open_scrcpy_socket(&transport, session, server, startup_deadline)?;
    let mut device_name = [0; 64];
    read_scrcpy_exact(
        &mut video,
        &mut device_name,
        session,
        server,
        startup_deadline,
    )?;
    let mut metadata = [0; CODEC_META_BYTES];
    read_scrcpy_exact(&mut video, &mut metadata, session, server, startup_deadline)?;
    let metadata = ScrcpyVideoMeta::parse(&metadata)
        .map_err(|_| "scrcpy server sent invalid H.264 metadata".to_owned())?;
    session.set_metadata(metadata);

    let control = open_scrcpy_socket(&transport, session, server, startup_deadline)?;
    *session.0.control.lock().unwrap() = Some(control);

    let mut parser = ScrcpyPacketParser::default();
    let mut buffer = vec![0; 64 * 1024];
    loop {
        if session.0.stopping.load(Ordering::Acquire) {
            return Ok(());
        }
        if server
            .try_wait()
            .map_err(|_| "checking scrcpy session failed".to_owned())?
            .is_some()
        {
            return Err("scrcpy server disconnected".to_owned());
        }
        match video.read(&mut buffer) {
            Ok(0) => return Err("scrcpy video socket disconnected".to_owned()),
            Ok(read) => {
                let packets = parser
                    .push(&buffer[..read])
                    .map_err(|_| "scrcpy video packet was malformed".to_owned())?;
                for packet in packets {
                    session.note_packet(packet.kind);
                    if worker.submit(packet) == SubmitResult::Overloaded {
                        session.note_resync();
                    }
                    if let Some(frame) = frames.take_latest() {
                        session.publish_frame(frame);
                    }
                }
            }
            Err(error)
                if matches!(
                    error.kind(),
                    io::ErrorKind::WouldBlock
                        | io::ErrorKind::TimedOut
                        | io::ErrorKind::Interrupted
                ) => {}
            Err(_) => return Err("reading scrcpy video stream failed".to_owned()),
        }
        if let Some(frame) = frames.take_latest() {
            session.publish_frame(frame);
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum HardwareDecoder {
    Cuda,
    Vaapi,
    Software,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum DecoderUnavailable {
    UnsupportedPlatform,
    BuildDisabled,
    NoWorkingHardware,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub(crate) enum DecoderCapabilities {
    #[default]
    Probing,
    Hardware(HardwareDecoder),
    Unavailable(DecoderUnavailable),
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum SubmitResult {
    Queued,
    AwaitingConfig,
    AwaitingKeyFrame,
    Overloaded,
    Stopped,
}

pub(crate) struct DecoderWorker(Arc<DecoderShared>);
pub(crate) struct NewestFrameReceiver(Arc<DecoderShared>);

#[derive(Default)]
struct DecoderShared {
    state: Mutex<DecoderState>,
    input_ready: Condvar,
}

#[derive(Default)]
struct DecoderState {
    capabilities: DecoderCapabilities,
    stopped: bool,
    generation: u64,
    phase: DecoderPhase,
    queue: VecDeque<ScrcpyPacket>,
    queue_bytes: usize,
    latest: Option<DecodedVideoFrame>,
}

#[derive(Default)]
enum DecoderPhase {
    #[default]
    NeedsConfig,
    NeedsKeyFrame,
    Streaming,
}

impl DecoderState {
    fn invalidate(&mut self) {
        self.generation = self.generation.wrapping_add(1);
        self.phase = DecoderPhase::NeedsConfig;
        self.queue.clear();
        self.queue_bytes = 0;
        self.latest = None;
    }
}

impl NewestFrameReceiver {
    pub(crate) fn take_latest(&self) -> Option<DecodedVideoFrame> {
        self.0.state.lock().unwrap().latest.take()
    }

    #[cfg(test)]
    fn pending_pts(&self) -> Option<u64> {
        self.0
            .state
            .lock()
            .unwrap()
            .latest
            .as_ref()
            .map(|frame| frame.pts_us)
    }
}

trait VideoDecoder {
    // `config` starts a new decoder generation, and must be prepended to this
    // keyframe. Subsequent packets stay ordered, even if output is reordered.
    fn decode(
        &mut self,
        config: Option<&[u8]>,
        packet: &ScrcpyPacket,
        publish: &mut dyn FnMut(DecodedVideoFrame),
    ) -> Result<(), ()>;
}

impl DecoderWorker {
    pub(crate) fn start() -> io::Result<(Self, NewestFrameReceiver)> {
        Self::start_for_session(None)
    }

    pub(crate) fn start_for_session(
        session: Option<ScrcpySession>,
    ) -> io::Result<(Self, NewestFrameReceiver)> {
        #[cfg(all(target_os = "linux", feature = "android-video-ffmpeg"))]
        return Self::spawn_with_session(ffmpeg::probe, session);

        #[cfg(not(all(target_os = "linux", feature = "android-video-ffmpeg")))]
        {
            let _ = session;
            let shared = Arc::new(DecoderShared::default());
            let reason = if cfg!(target_os = "linux") {
                DecoderUnavailable::BuildDisabled
            } else {
                DecoderUnavailable::UnsupportedPlatform
            };
            let mut state = shared.state.lock().unwrap();
            state.capabilities = DecoderCapabilities::Unavailable(reason);
            state.stopped = true;
            drop(state);
            Ok((Self(shared.clone()), NewestFrameReceiver(shared)))
        }
    }

    fn spawn<D: VideoDecoder>(
        probe: impl FnOnce() -> Result<(HardwareDecoder, D), DecoderUnavailable> + Send + 'static,
    ) -> io::Result<(Self, NewestFrameReceiver)> {
        Self::spawn_with_session(probe, None)
    }

    fn spawn_with_session<D: VideoDecoder>(
        probe: impl FnOnce() -> Result<(HardwareDecoder, D), DecoderUnavailable> + Send + 'static,
        session: Option<ScrcpySession>,
    ) -> io::Result<(Self, NewestFrameReceiver)> {
        let shared = Arc::new(DecoderShared::default());
        let thread_shared = shared.clone();
        // Drop is a nonblocking stop signal; this thread exclusively owns all
        // FFmpeg and driver state, including teardown.
        std::thread::Builder::new()
            .name("android-video".into())
            .spawn(move || {
                let mut decoder = match probe() {
                    Ok((hardware, decoder)) => {
                        thread_shared.state.lock().unwrap().capabilities =
                            DecoderCapabilities::Hardware(hardware);
                        decoder
                    }
                    Err(reason) => {
                        let mut state = thread_shared.state.lock().unwrap();
                        state.capabilities = DecoderCapabilities::Unavailable(reason);
                        state.stopped = true;
                        state.invalidate();
                        return;
                    }
                };
                let mut config = None;
                let mut previous_generation = 0;
                loop {
                    let (packet, generation) = {
                        let state = thread_shared.state.lock().unwrap();
                        let mut state = thread_shared
                            .input_ready
                            .wait_while(state, |state| !state.stopped && state.queue.is_empty())
                            .unwrap();
                        if state.stopped {
                            return;
                        }
                        let packet = state.queue.pop_front().unwrap();
                        state.queue_bytes -= packet.payload.len();
                        (packet, state.generation)
                    };
                    if previous_generation != generation {
                        config = None;
                        previous_generation = generation;
                    }
                    if packet.kind == PacketKind::Config {
                        config = Some(packet.payload);
                        continue;
                    }
                    if decoder
                        .decode(config.take().as_deref(), &packet, &mut |frame| {
                            if let Some(session) = &session {
                                session.publish_frame(frame);
                            } else {
                                let mut state = thread_shared.state.lock().unwrap();
                                if state.generation == generation {
                                    state.latest = Some(frame);
                                }
                            }
                        })
                        .is_err()
                    {
                        let mut state = thread_shared.state.lock().unwrap();
                        if state.generation == generation {
                            state.invalidate();
                        }
                    }
                }
            })?;
        Ok((Self(shared.clone()), NewestFrameReceiver(shared)))
    }

    pub(crate) fn capabilities(&self) -> DecoderCapabilities {
        self.0.state.lock().unwrap().capabilities
    }

    pub(crate) fn needs_config(&self) -> bool {
        matches!(
            self.0.state.lock().unwrap().phase,
            DecoderPhase::NeedsConfig
        )
    }

    pub(crate) fn submit(&self, packet: ScrcpyPacket) -> SubmitResult {
        let mut state = self.0.state.lock().unwrap();
        if state.stopped {
            return SubmitResult::Stopped;
        }
        if packet.kind == PacketKind::Config {
            // A new SPS/PPS starts a new format epoch (e.g. rotation).
            state.invalidate();
        } else {
            match state.phase {
                DecoderPhase::NeedsConfig => return SubmitResult::AwaitingConfig,
                DecoderPhase::NeedsKeyFrame if packet.kind != PacketKind::KeyFrame => {
                    return SubmitResult::AwaitingKeyFrame;
                }
                _ => {}
            }
        }
        let len = packet.payload.len();
        if len == 0
            || len > MAX_QUEUED_BYTES - state.queue_bytes
            || state.queue.len() == MAX_QUEUED_PACKETS
        {
            state.invalidate();
            return SubmitResult::Overloaded;
        }
        state.phase = if packet.kind == PacketKind::Config {
            DecoderPhase::NeedsKeyFrame
        } else {
            DecoderPhase::Streaming
        };
        state.queue_bytes += len;
        state.queue.push_back(packet);
        self.0.input_ready.notify_one();
        SubmitResult::Queued
    }
}

impl Drop for DecoderWorker {
    fn drop(&mut self) {
        let mut state = self.0.state.lock().unwrap();
        state.stopped = true;
        state.invalidate();
        self.0.input_ready.notify_one();
    }
}

#[cfg(all(target_os = "linux", feature = "android-video-ffmpeg"))]
mod ffmpeg {
    use super::*;
    use ffmpeg_sys_next as av;
    use std::{ffi::CString, ptr, slice};

    // SPS/PPS and IDR from a synthetic 64x48 yuv420p black test stream.
    // Probe actual hardware output, not just the list of compiled-in decoders.
    pub(super) const PROBE_CONFIG: &[u8] =
        b"\0\0\0\x01\x67\x42\xc0\x0a\xda\x11\xec\x04\x40\0\0\x03\0\x40\0\0\x0f\x23\xc4\x89\xa8\0\0\0\x01\x68\xce\x0f\xc8";
    pub(super) const PROBE_IDR: &[u8] =
        b"\0\0\x01\x65\x88\x84\x3a\x26\x28\0\x09\x02\xc9\xc9\xc9\xd7\x5d\x75\xd7\x5d\x75\xe0";

    pub(super) fn probe() -> Result<(HardwareDecoder, FfmpegDecoder), DecoderUnavailable> {
        let packet = ScrcpyPacket {
            kind: PacketKind::KeyFrame,
            pts_us: 17,
            payload: PROBE_IDR.to_vec(),
        };
        let candidates = std::iter::once((HardwareDecoder::Cuda, "0".to_owned())).chain(
            (128..136)
                .map(|n| (HardwareDecoder::Vaapi, format!("/dev/dri/renderD{n}")))
                .filter(|(_, path)| std::path::Path::new(path).exists()),
        );
        for (hardware, device) in candidates {
            let Ok(mut decoder) = FfmpegDecoder::open(hardware, &device) else {
                continue;
            };
            let mut verified = false;
            if decoder
                .decode(Some(PROBE_CONFIG), &packet, &mut |frame| {
                    verified = (frame.width, frame.height, frame.pts_us) == (64, 48, 17);
                })
                .is_ok()
                && verified
            {
                return Ok((hardware, decoder));
            }
        }
        // Fallback to low-delay multi-threaded software H.264 decode so devices
        // without working VA-API / CUDA still stream cleanly.
        if let Ok(mut decoder) = FfmpegDecoder::open(HardwareDecoder::Software, "") {
            let mut verified = false;
            if decoder
                .decode(Some(PROBE_CONFIG), &packet, &mut |frame| {
                    verified = (frame.width, frame.height, frame.pts_us) == (64, 48, 17);
                })
                .is_ok()
                && verified
            {
                return Ok((HardwareDecoder::Software, decoder));
            }
        }
        Err(DecoderUnavailable::NoWorkingHardware)
    }

    pub(super) struct FfmpegDecoder {
        hardware: HardwareDecoder,
        device: *mut av::AVBufferRef,
        codec: *mut av::AVCodecContext,
        packet: *mut av::AVPacket,
        hardware_frame: *mut av::AVFrame,
        downloaded: *mut av::AVFrame,
        scaled: *mut av::AVFrame,
        scaler: *mut av::SwsContext,
    }

    impl FfmpegDecoder {
        fn open(hardware: HardwareDecoder, device: &str) -> Result<Self, ()> {
            let device_type = match hardware {
                HardwareDecoder::Cuda => Some(av::AVHWDeviceType::AV_HWDEVICE_TYPE_CUDA),
                HardwareDecoder::Vaapi => Some(av::AVHWDeviceType::AV_HWDEVICE_TYPE_VAAPI),
                HardwareDecoder::Software => None,
            };
            // SAFETY: allocations and frees use matching FFmpeg APIs. The
            // struct owns all returned pointers, including on partial failure.
            unsafe {
                let mut decoder = Self {
                    hardware,
                    device: ptr::null_mut(),
                    codec: ptr::null_mut(),
                    packet: av::av_packet_alloc(),
                    hardware_frame: av::av_frame_alloc(),
                    downloaded: av::av_frame_alloc(),
                    scaled: av::av_frame_alloc(),
                    scaler: av::sws_alloc_context(),
                };
                if decoder.packet.is_null()
                    || decoder.hardware_frame.is_null()
                    || decoder.downloaded.is_null()
                    || decoder.scaled.is_null()
                    || decoder.scaler.is_null()
                {
                    return Err(());
                }
                if let Some(device_type) = device_type {
                    let device = CString::new(device).map_err(|_| ())?;
                    if av::av_hwdevice_ctx_create(
                        &mut decoder.device,
                        device_type,
                        device.as_ptr(),
                        ptr::null_mut(),
                        0,
                    ) < 0
                    {
                        return Err(());
                    }
                }
                Ok(decoder)
            }
        }

        fn reset_codec(&mut self) -> Result<(), ()> {
            // SAFETY: `device` is a valid hardware-device reference when hardware
            // decoding is active. All use stays exclusively on this worker.
            unsafe {
                av::avcodec_free_context(&mut self.codec);
                let codec = av::avcodec_find_decoder(av::AVCodecID::AV_CODEC_ID_H264);
                if codec.is_null() {
                    return Err(());
                }
                self.codec = av::avcodec_alloc_context3(codec);
                if self.codec.is_null() {
                    return Err(());
                }
                let ctx = &mut *self.codec;
                if self.hardware != HardwareDecoder::Software {
                    ctx.hw_device_ctx = av::av_buffer_ref(self.device);
                    if ctx.hw_device_ctx.is_null() {
                        return Err(());
                    }
                    ctx.get_format = Some(hardware_only);
                    ctx.thread_count = 1;
                } else {
                    ctx.thread_count = 2;
                    ctx.thread_type = av::FF_THREAD_SLICE as i32;
                }
                ctx.flags |= av::AV_CODEC_FLAG_LOW_DELAY as i32;
                ctx.flags2 |= av::AV_CODEC_FLAG2_FAST as i32;
                ctx.max_pixels = (MAX_RGBA_BYTES / 4) as i64;
                ctx.err_recognition = av::AV_EF_EXPLODE;
                ctx.pkt_timebase = av::AVRational {
                    num: 1,
                    den: 1_000_000,
                };
                if av::avcodec_open2(self.codec, codec, ptr::null_mut()) < 0 {
                    return Err(());
                }
                Ok(())
            }
        }

        fn rgba(&mut self) -> Result<DecodedVideoFrame, ()> {
            // SAFETY: all frames are owned by us, and the decoded hardware
            // surface remains referenced until download and conversion end.
            unsafe {
                let hw = &*self.hardware_frame;
                let is_hw = self.hardware != HardwareDecoder::Software;
                if (is_hw && hw.hw_frames_ctx.is_null())
                    || hw.pts < 0
                    || hw.decode_error_flags != 0
                    || hw.flags & av::AV_FRAME_FLAG_CORRUPT != 0
                {
                    return Err(());
                }
                let (width, height) = (
                    u32::try_from(hw.width).map_err(|_| ())?,
                    u32::try_from(hw.height).map_err(|_| ())?,
                );
                if !(1..=MAX_RGBA_DIMENSION).contains(&width)
                    || !(1..=MAX_RGBA_DIMENSION).contains(&height)
                {
                    return Err(());
                }
                let row_bytes = width as usize * 4;
                let len = row_bytes * height as usize;
                if len > MAX_RGBA_BYTES {
                    return Err(());
                }
                av::av_frame_unref(self.downloaded);
                av::av_frame_unref(self.scaled);
                let src_frame = if is_hw {
                    if av::av_hwframe_transfer_data(self.downloaded, self.hardware_frame, 0) < 0
                        || av::av_frame_copy_props(self.downloaded, self.hardware_frame) < 0
                    {
                        return Err(());
                    }
                    self.downloaded
                } else {
                    self.hardware_frame
                };
                (*self.scaled).format = av::AVPixelFormat::AV_PIX_FMT_BGRA as i32;
                (*self.scaled).width = hw.width;
                (*self.scaled).height = hw.height;
                (*self.scaled).colorspace = av::AVColorSpace::AVCOL_SPC_RGB;
                (*self.scaled).color_range = av::AVColorRange::AVCOL_RANGE_JPEG;
                if av::sws_scale_frame(self.scaler, self.scaled, src_frame) < 0 {
                    return Err(());
                }
                let scaled = &*self.scaled;
                let stride = usize::try_from(scaled.linesize[0]).map_err(|_| ())?;
                if scaled.data[0].is_null() || stride < row_bytes {
                    return Err(());
                }
                let mut bgra = Vec::with_capacity(len);
                for y in 0..height as usize {
                    // The scaler allocates `height` rows of `stride` bytes.
                    bgra.extend_from_slice(slice::from_raw_parts(
                        scaled.data[0].add(y * stride),
                        row_bytes,
                    ));
                }
                let rgba: Arc<[u8]> = Arc::from(bgra.as_slice());
                let surface = bgra_to_render_image(width, height, &rgba);
                Ok(DecodedVideoFrame {
                    width,
                    height,
                    rgba,
                    surface,
                    pts_us: hw.pts as u64,
                    decoded_at: Instant::now(),
                })
            }
        }
    }

    unsafe extern "C" fn hardware_only(
        ctx: *mut av::AVCodecContext,
        mut formats: *const av::AVPixelFormat,
    ) -> av::AVPixelFormat {
        use av::{AVHWDeviceType::*, AVPixelFormat::*};
        // SAFETY: FFmpeg passes the live context and a NONE-terminated
        // format list. We install the callback only with a valid hw device.
        unsafe {
            let device = (*(*ctx).hw_device_ctx).data.cast::<av::AVHWDeviceContext>();
            let wanted = match (*device).type_ {
                AV_HWDEVICE_TYPE_CUDA => AV_PIX_FMT_CUDA,
                AV_HWDEVICE_TYPE_VAAPI => AV_PIX_FMT_VAAPI,
                _ => return AV_PIX_FMT_NONE,
            };
            while *formats != AV_PIX_FMT_NONE {
                if *formats == wanted {
                    return wanted;
                }
                formats = formats.add(1);
            }
            AV_PIX_FMT_NONE
        }
    }

    impl VideoDecoder for FfmpegDecoder {
        fn decode(
            &mut self,
            config: Option<&[u8]>,
            packet: &ScrcpyPacket,
            publish: &mut dyn FnMut(DecodedVideoFrame),
        ) -> Result<(), ()> {
            let config = if let Some(config) = config {
                self.reset_codec()?;
                config
            } else {
                &[]
            };
            let len = config.len() + packet.payload.len();
            if len > MAX_QUEUED_BYTES || self.codec.is_null() {
                return Err(());
            }
            let pts = i64::try_from(packet.pts_us).map_err(|_| ())?;
            // SAFETY: FFmpeg allocates the checked packet length plus zeroed
            // padding. The disjoint copies fill exactly the media payload.
            unsafe {
                av::av_packet_unref(self.packet);
                if av::av_new_packet(self.packet, len as i32) < 0 {
                    return Err(());
                }
                let data = (*self.packet).data;
                ptr::copy_nonoverlapping(config.as_ptr(), data, config.len());
                ptr::copy_nonoverlapping(
                    packet.payload.as_ptr(),
                    data.add(config.len()),
                    packet.payload.len(),
                );
                (*self.packet).pts = pts;
                (*self.packet).dts = pts;
                if packet.kind == PacketKind::KeyFrame {
                    (*self.packet).flags = av::AV_PKT_FLAG_KEY;
                }
                let status = av::avcodec_send_packet(self.codec, self.packet);
                av::av_packet_unref(self.packet);
                if status < 0 {
                    return Err(());
                }
                loop {
                    let status = av::avcodec_receive_frame(self.codec, self.hardware_frame);
                    if status == -libc::EAGAIN {
                        return Ok(());
                    }
                    if status < 0 {
                        return Err(());
                    }
                    let frame = self.rgba();
                    av::av_frame_unref(self.hardware_frame);
                    av::av_frame_unref(self.downloaded);
                    av::av_frame_unref(self.scaled);
                    publish(frame?);
                }
            }
        }
    }

    impl Drop for FfmpegDecoder {
        fn drop(&mut self) {
            // SAFETY: each pointer is null or exclusively owned by this
            // decoder. These FFmpeg destructors accept null pointers.
            unsafe {
                av::av_frame_free(&mut self.hardware_frame);
                av::av_frame_free(&mut self.downloaded);
                av::av_frame_free(&mut self.scaled);
                av::av_packet_free(&mut self.packet);
                av::avcodec_free_context(&mut self.codec);
                av::sws_freeContext(self.scaler);
                av::av_buffer_unref(&mut self.device);
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDecoder;

    impl VideoDecoder for TestDecoder {
        fn decode(
            &mut self,
            config: Option<&[u8]>,
            packet: &ScrcpyPacket,
            publish: &mut dyn FnMut(DecodedVideoFrame),
        ) -> Result<(), ()> {
            if packet.payload == [0xff] {
                return Err(());
            }
            let [width, height] = config.unwrap_or(&packet.payload) else {
                panic!("test packet must describe its dimensions");
            };
            publish(DecodedVideoFrame {
                width: u32::from(*width),
                height: u32::from(*height),
                rgba: vec![0; usize::from(*width) * usize::from(*height) * 4].into(),
                surface: None,
                pts_us: packet.pts_us,
                decoded_at: Instant::now(),
            });
            Ok(())
        }
    }

    fn test_worker() -> (DecoderWorker, NewestFrameReceiver) {
        let (worker, frames) =
            DecoderWorker::spawn(|| Ok((HardwareDecoder::Cuda, TestDecoder))).unwrap();
        wait_until(|| {
            worker.capabilities() == DecoderCapabilities::Hardware(HardwareDecoder::Cuda)
        });
        (worker, frames)
    }

    fn submit(
        worker: &DecoderWorker,
        kind: PacketKind,
        pts_us: u64,
        payload: &[u8],
    ) -> SubmitResult {
        worker.submit(ScrcpyPacket {
            kind,
            pts_us,
            payload: payload.to_vec(),
        })
    }

    fn wait_until(mut condition: impl FnMut() -> bool) {
        let deadline = Instant::now() + std::time::Duration::from_secs(5);
        while !condition() {
            assert!(Instant::now() < deadline, "decoder worker timed out");
            std::thread::sleep(std::time::Duration::from_millis(1));
        }
    }

    #[test]
    fn scrcpy_sessions_reuse_only_the_same_serial_owner() {
        let sessions = ScrcpySessionRegistry::default();
        let (first, started) = sessions.reserve("emulator-5554").unwrap();
        assert!(started);
        let (reused, started) = sessions.reserve("emulator-5554").unwrap();
        assert!(!started);
        assert_eq!(first.id(), reused.id());

        let (other, started) = sessions.reserve("emulator-5556").unwrap();
        assert!(started);
        assert_ne!(first.id(), other.id());
        assert_eq!(other.snapshot().serial, "emulator-5556");
    }

    #[test]
    fn scrcpy_session_stops_when_its_last_handle_owner_releases_it() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        let (shared, started) = sessions.reserve("emulator-5554").unwrap();
        assert!(!started);
        session.retain_owner();
        shared.retain_owner();

        session.release_owner();
        assert_eq!(shared.snapshot().status, ScrcpySessionStatus::Starting);
        shared.release_owner();
        assert_eq!(shared.snapshot().status, ScrcpySessionStatus::Stopped);
    }

    #[test]
    fn cancelling_one_ready_wait_does_not_stop_a_reused_session() {
        let sessions = ScrcpySessionRegistry::default();
        let (first, _) = sessions.reserve("emulator-5554").unwrap();
        let (second, started) = sessions.reserve("emulator-5554").unwrap();
        assert!(!started);
        first.retain_owner();
        second.retain_owner();

        let cancelled = Arc::new(AtomicBool::new(false));
        first.cancel_ready_wait(&cancelled);
        assert!(
            first
                .wait_ready_cancellable(Duration::ZERO, &cancelled)
                .is_err()
        );
        assert_eq!(second.snapshot().status, ScrcpySessionStatus::Starting);

        second.publish_frame(DecodedVideoFrame {
            width: 64,
            height: 48,
            rgba: vec![0; 64 * 48 * 4].into(),
            surface: None,
            pts_us: 123,
            decoded_at: Instant::now(),
        });
        assert!(
            second
                .wait_ready_cancellable(Duration::ZERO, &AtomicBool::new(false),)
                .unwrap()
        );
        assert_eq!(second.snapshot().status, ScrcpySessionStatus::Ready);
    }

    #[test]
    fn scrcpy_session_readiness_requires_a_decoded_frame_and_disconnect_is_final() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        let metadata = ScrcpyVideoMeta {
            codec_id: *b"h264",
            width: 64,
            height: 48,
        };
        session.set_metadata(metadata);
        assert_eq!(session.snapshot().status, ScrcpySessionStatus::Starting);
        assert!(!session.wait_ready(Duration::ZERO));

        session.publish_frame(DecodedVideoFrame {
            width: 64,
            height: 48,
            rgba: vec![0; 64 * 48 * 4].into(),
            surface: None,
            pts_us: 123,
            decoded_at: Instant::now(),
        });
        assert_eq!(session.snapshot().status, ScrcpySessionStatus::Ready);
        assert!(session.wait_ready(Duration::ZERO));
        assert_eq!(session.snapshot().metadata, Some(metadata));
        session.set_metadata(ScrcpyVideoMeta {
            width: 48,
            height: 64,
            ..metadata
        });
        assert_eq!(session.snapshot().status, ScrcpySessionStatus::Starting);
        assert!(session.take_latest_frame().is_none());
        session.publish_frame(DecodedVideoFrame {
            width: 48,
            height: 64,
            rgba: vec![0; 48 * 64 * 4].into(),
            surface: None,
            pts_us: 456,
            decoded_at: Instant::now(),
        });
        assert_eq!(
            (
                session.snapshot().metadata.unwrap().width,
                session.snapshot().metadata.unwrap().height
            ),
            (48, 64)
        );

        session.disconnect("test disconnect".to_owned());
        assert_eq!(session.snapshot().status, ScrcpySessionStatus::Disconnected);
        assert_eq!(session.snapshot().error.as_deref(), Some("test disconnect"));
        session.stop();
        assert_eq!(session.snapshot().status, ScrcpySessionStatus::Stopped);
    }

    #[test]
    fn session_metrics_are_bounded_monotonic_and_never_claim_compositor_presentation() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        session.note_packet(PacketKind::Delta);
        session.note_packet(PacketKind::KeyFrame);
        session.note_resync();
        let before_frame = session.metrics();
        assert_eq!(before_frame.packets_received, 2);
        assert_eq!(before_frame.resyncs, 1);
        assert_eq!(before_frame.frames_decoded, 0);
        assert_eq!(before_frame.frames_handed_to_ui, 0);
        assert_eq!(before_frame.frames_presented, None);

        session.publish_frame(DecodedVideoFrame {
            width: 64,
            height: 48,
            rgba: vec![0; 64 * 48 * 4].into(),
            surface: None,
            pts_us: 1_000_000,
            decoded_at: Instant::now(),
        });
        let _ = session.take_latest_frame();
        let after_frame = session.metrics();
        assert_eq!(after_frame.frames_decoded, 1);
        assert_eq!(after_frame.frames_handed_to_ui, 1);
        assert_eq!(after_frame.frames_presented, None);
        assert!(after_frame.first_frame_ms.is_some());
        assert!(after_frame.frame_age_ms.is_some());
        assert!(after_frame.packets_received >= before_frame.packets_received);
        assert!(after_frame.resyncs >= before_frame.resyncs);
    }

    #[test]
    fn session_metrics_reset_with_a_new_serial_owned_session() {
        let sessions = ScrcpySessionRegistry::default();
        let (first, _) = sessions.reserve("emulator-5554").unwrap();
        first.note_packet(PacketKind::KeyFrame);
        first.note_resync();
        first.stop();

        let (next, started) = sessions.reserve("emulator-5554").unwrap();
        assert!(started);
        assert_ne!(first.id(), next.id());
        assert_eq!(next.metrics().packets_received, 0);
        assert_eq!(next.metrics().resyncs, 0);
    }

    #[test]
    fn touch_metrics_count_attempts_and_failures_without_claiming_device_ack() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        assert!(session.send_touch(TouchAction::Down, 0, 0).is_err());
        let metrics = session.metrics();
        assert_eq!(metrics.touch_attempts, 1);
        assert_eq!(metrics.touch_events_sent, 0);
        assert_eq!(metrics.touch_errors, 1);
        assert_eq!(metrics.touch_acknowledged, None);
    }

    #[test]
    fn session_metrics_track_source_cadence_and_overwritten_frames() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        for pts_us in [1_000_000, 1_040_000] {
            session.publish_frame(DecodedVideoFrame {
                width: 64,
                height: 48,
                rgba: vec![0; 64 * 48 * 4].into(),
                surface: None,
                pts_us,
                decoded_at: Instant::now(),
            });
        }
        let metrics = session.metrics();
        assert_eq!(metrics.frames_decoded, 2);
        assert_eq!(metrics.frames_dropped, 1);
        assert_eq!(metrics.source_fps, Some(25.0));
    }

    #[test]
    fn scrcpy_session_writes_only_valid_screen_coordinates_to_its_control_socket() {
        let sessions = ScrcpySessionRegistry::default();
        let (session, _) = sessions.reserve("emulator-5554").unwrap();
        session.set_metadata(ScrcpyVideoMeta {
            codec_id: *b"h264",
            width: 1080,
            height: 1920,
        });
        let listener = TcpListener::bind(("127.0.0.1", 0)).unwrap();
        let client = TcpStream::connect(listener.local_addr().unwrap()).unwrap();
        let (control, _) = listener.accept().unwrap();
        *session.0.control.lock().unwrap() = Some(control);

        assert!(session.send_touch(TouchAction::Down, 1080, 100).is_err());
        session.send_touch(TouchAction::Down, 1079, 1919).unwrap();
        let mut message = [0; 32];
        (&client).read_exact(&mut message).unwrap();
        assert_eq!(
            message,
            serialize_touch(TouchAction::Down, 1079, 1919, 1080, 1920)
        );
    }

    #[test]
    fn scrcpy_session_rejects_invalid_serials_before_launch() {
        let sessions = ScrcpySessionRegistry::default();
        for serial in ["", " emulator-5554", "emulator-5554\n", "device\0arg"] {
            assert!(sessions.reserve(serial).is_err(), "accepted {serial:?}");
        }
    }

    #[test]
    fn scrcpy_server_profile_is_version_pinned_and_uncapped() {
        let args = scrcpy_server_arguments(1234);
        assert_eq!(args[0], "2.4");
        assert!(args.contains(&"max_size=1280".to_owned()));
        assert!(args.contains(&"video_bit_rate=8000000".to_owned()));
        assert!(args.contains(&"video_codec=h264".to_owned()));
        assert!(args.contains(&"audio=false".to_owned()));
        assert!(args.contains(&"control=true".to_owned()));
        assert!(args.contains(&"scid=000004d2".to_owned()));
        assert!(!args.iter().any(|arg| arg.starts_with("max_fps=")));
    }

    #[test]
    fn adb_commands_are_always_scoped_to_the_requested_serial() {
        let push = adb_push_arguments("emulator-5554", "/tmp/server.jar");
        assert_eq!(
            push,
            [
                "-s",
                "emulator-5554",
                "push",
                "/tmp/server.jar",
                "/data/local/tmp/herdr-scrcpy-server-2.4.jar"
            ]
        );
        let reverse = adb_reverse_arguments("emulator-5554", 1234, 27183);
        assert_eq!(
            reverse,
            [
                "-s",
                "emulator-5554",
                "reverse",
                "localabstract:scrcpy_000004d2",
                "tcp:27183"
            ]
        );
        let remove = adb_remove_reverse_arguments("emulator-5554", 1234);
        assert_eq!(
            remove,
            [
                "-s",
                "emulator-5554",
                "reverse",
                "--remove",
                "localabstract:scrcpy_000004d2"
            ]
        );
        let server = adb_server_arguments("emulator-5554", 1234);
        assert_eq!(
            &server[..7],
            [
                "-s",
                "emulator-5554",
                "shell",
                "CLASSPATH=/data/local/tmp/herdr-scrcpy-server-2.4.jar",
                "app_process",
                "/",
                "com.genymobile.scrcpy.Server"
            ]
        );
        assert_eq!(server[7], "2.4");
    }

    #[test]
    fn parse_device_target_separates_local_and_remote_endpoints() {
        let bare = parse_device_target("emulator-5554").unwrap();
        assert_eq!(bare.key, "local:emulator-5554");
        assert_eq!(bare.endpoint, AdbEndpoint::Local);
        assert_eq!(bare.serial, "emulator-5554");

        let explicit_local = parse_device_target("local:emulator-5554").unwrap();
        assert_eq!(explicit_local, bare);

        let remote = parse_device_target("remote:10.0.0.2:5555:emulator-5554").unwrap();
        assert_eq!(remote.key, "remote:10.0.0.2:5555:emulator-5554");
        assert_eq!(
            remote.endpoint,
            AdbEndpoint::RemoteTcp {
                host: "10.0.0.2".to_owned(),
                port: 5555,
            }
        );
        assert_eq!(remote.serial, "emulator-5554");

        let default_port = parse_device_target("remote:vps-host:emulator-5554").unwrap();
        assert_eq!(
            default_port.endpoint,
            AdbEndpoint::RemoteTcp {
                host: "vps-host".to_owned(),
                port: 5037,
            }
        );
        assert!(parse_device_target("remote:vps:0:emulator-5554").is_err());
    }

    #[test]
    fn scrcpy_sessions_isolate_local_and_remote_with_same_serial() {
        let sessions = ScrcpySessionRegistry::default();
        let (local, started_local) = sessions.reserve("local:emulator-5554").unwrap();
        let (remote, started_remote) = sessions.reserve("remote:10.0.0.2:5037:emulator-5554").unwrap();
        assert!(started_local);
        assert!(started_remote);
        assert_ne!(local.id(), remote.id());
        let (reused_local, restarted) = sessions.reserve("emulator-5554").unwrap();
        assert!(!restarted);
        assert_eq!(reused_local.id(), local.id());
    }

    #[test]
    fn classify_adb_error_preserves_sanitized_cause() {
        assert!(classify_adb_error("error: device offline\n", "").contains("offline"));
        assert!(classify_adb_error("error: device unauthorized.", "").contains("unauthorized"));
        assert!(classify_adb_error("adb: device 'emulator-5554' not found", "").contains("not found"));
        assert!(classify_adb_error("adb: error: cannot bind listener: Address already in use", "").contains("forward"));
        assert_eq!(classify_adb_error("custom failure line\nsecond line", ""), "ADB error: custom failure line");
    }

    #[test]
    fn remote_endpoint_uses_adb_host_port_and_tunnel_forward() {
        let endpoint = AdbEndpoint::RemoteTcp {
            host: "10.0.0.2".to_owned(),
            port: 5037,
        };
        let forward = adb_forward_arguments_for(&endpoint, "emulator-5554", 1234, 27183);
        assert_eq!(
            forward,
            [
                "-H",
                "10.0.0.2",
                "-P",
                "5037",
                "-s",
                "emulator-5554",
                "forward",
                "tcp:27183",
                "localabstract:scrcpy_000004d2"
            ]
        );
        let server = adb_server_arguments_for(&endpoint, "emulator-5554", 1234, true);
        assert!(server.contains(&"tunnel_forward=true".to_owned()));
        assert_eq!(&server[..6], ["-H", "10.0.0.2", "-P", "5037", "-s", "emulator-5554"]);
    }

    #[test]
    fn scrcpy_touch_message_matches_the_pinned_v24_protocol() {
        let message = serialize_touch(TouchAction::Down, 100, 200, 1080, 1920);
        assert_eq!(
            message,
            [
                2, // touch event
                0, // down
                255, 255, 255, 255, 255, 255, 255, 254, // generic finger
                0, 0, 0, 100, // x
                0, 0, 0, 200, // y
                4, 56, // width
                7, 128, // height
                255, 255, // full pressure
                0, 0, 0, 0, // action button
                0, 0, 0, 0, // buttons
            ]
        );
        let up = serialize_touch(TouchAction::Up, 100, 200, 1080, 1920);
        assert_eq!(&up[1..2], &[1]);
        assert_eq!(&up[22..24], &[0, 0]);
    }

    #[test]
    fn scrcpy_touch_serialization_preserves_each_action_and_closes_pressure() {
        for (action, expected, pressure) in [
            (TouchAction::Down, 0, [255, 255]),
            (TouchAction::Up, 1, [0, 0]),
            (TouchAction::Move, 2, [255, 255]),
            (TouchAction::Cancel, 3, [0, 0]),
        ] {
            let message = serialize_touch(action, 0, 0, 64, 48);
            assert_eq!(message[1], expected);
            assert_eq!(&message[22..24], &pressure);
        }
    }

    #[test]
    fn adb_discovery_prefers_sdk_tools_then_searches_path() {
        let root = std::env::temp_dir().join(format!(
            "herdr-adb-discovery-{}-{}",
            std::process::id(),
            NEXT_SESSION_ID.fetch_add(1, Ordering::Relaxed)
        ));
        let sdk_adb = root.join("sdk/platform-tools/adb");
        let path_adb = root
            .join("path")
            .join(if cfg!(windows) { "adb.exe" } else { "adb" });
        std::fs::create_dir_all(sdk_adb.parent().unwrap()).unwrap();
        std::fs::create_dir_all(path_adb.parent().unwrap()).unwrap();
        std::fs::write(&sdk_adb, []).unwrap();
        std::fs::write(&path_adb, []).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt as _;
            std::fs::set_permissions(&path_adb, std::fs::Permissions::from_mode(0o755)).unwrap();
        }
        let search_path = std::env::join_paths([path_adb.parent().unwrap()]).unwrap();

        assert_eq!(
            resolve_adb_executable(
                Some(root.join("sdk").as_os_str()),
                None,
                None,
                Some(&search_path),
            )
            .unwrap(),
            sdk_adb
        );
        assert_eq!(
            resolve_adb_executable(None, None, None, Some(&search_path)).unwrap(),
            path_adb
        );
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn decoder_unavailable_leaves_fallback_to_caller() {
        let (worker, frames) = DecoderWorker::spawn(
            || -> Result<(HardwareDecoder, TestDecoder), DecoderUnavailable> {
                Err(DecoderUnavailable::NoWorkingHardware)
            },
        )
        .unwrap();
        wait_until(|| {
            worker.capabilities()
                == DecoderCapabilities::Unavailable(DecoderUnavailable::NoWorkingHardware)
        });
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 2]),
            SubmitResult::Stopped
        );
        assert!(frames.take_latest().is_none());
    }

    #[test]
    fn decoder_keeps_only_one_pending_frame() {
        let (worker, frames) = test_worker();
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 10, &[2, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::Delta, 31, &[2, 2]),
            SubmitResult::Queued
        );
        wait_until(|| frames.pending_pts() == Some(31));
        assert_eq!(frames.take_latest().unwrap().pts_us, 31);
        assert!(frames.take_latest().is_none());
    }

    #[test]
    fn decoder_rotation_invalidates_old_frame_and_preserves_pts() {
        let (worker, frames) = test_worker();
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 3]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 901, &[1, 1]),
            SubmitResult::Queued
        );
        wait_until(|| frames.pending_pts() == Some(901));
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[3, 2]),
            SubmitResult::Queued
        );
        assert!(frames.take_latest().is_none());
        assert_eq!(
            submit(&worker, PacketKind::Delta, 902, &[1, 1]),
            SubmitResult::AwaitingKeyFrame
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 903, &[1, 1]),
            SubmitResult::Queued
        );
        wait_until(|| frames.pending_pts() == Some(903));
        let frame = frames.take_latest().unwrap();
        assert_eq!(
            (frame.width, frame.height, frame.rgba.len(), frame.pts_us),
            (3, 2, 24, 903)
        );
    }

    #[test]
    fn decoder_error_requires_fresh_config_and_keyframe() {
        let (worker, frames) = test_worker();
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 100, &[2, 2]),
            SubmitResult::Queued
        );
        wait_until(|| frames.pending_pts() == Some(100));
        assert_eq!(
            submit(&worker, PacketKind::Delta, 101, &[0xff]),
            SubmitResult::Queued
        );
        wait_until(|| worker.needs_config());
        assert!(frames.take_latest().is_none());
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 102, &[2, 2]),
            SubmitResult::AwaitingConfig
        );
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::Delta, 103, &[2, 2]),
            SubmitResult::AwaitingKeyFrame
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 104, &[2, 2]),
            SubmitResult::Queued
        );
        wait_until(|| frames.pending_pts() == Some(104));
    }

    #[test]
    fn decoder_overload_abandons_entire_reference_chain() {
        struct HeldDecoder {
            entered: std::sync::mpsc::Sender<()>,
            resume: std::sync::mpsc::Receiver<()>,
            calls: std::sync::mpsc::Sender<u64>,
        }

        impl VideoDecoder for HeldDecoder {
            fn decode(
                &mut self,
                config: Option<&[u8]>,
                packet: &ScrcpyPacket,
                publish: &mut dyn FnMut(DecodedVideoFrame),
            ) -> Result<(), ()> {
                self.calls.send(packet.pts_us).unwrap();
                if packet.pts_us == 1 {
                    self.entered.send(()).unwrap();
                    self.resume
                        .recv_timeout(std::time::Duration::from_secs(5))
                        .unwrap();
                }
                TestDecoder.decode(config, packet, publish)
            }
        }

        let (entered_tx, entered_rx) = std::sync::mpsc::channel();
        let (resume_tx, resume_rx) = std::sync::mpsc::channel();
        let (calls_tx, calls_rx) = std::sync::mpsc::channel();
        let (worker, frames) = DecoderWorker::spawn(move || {
            Ok((
                HardwareDecoder::Cuda,
                HeldDecoder {
                    entered: entered_tx,
                    resume: resume_rx,
                    calls: calls_tx,
                },
            ))
        })
        .unwrap();
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[2, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 1, &[2, 2]),
            SubmitResult::Queued
        );
        entered_rx
            .recv_timeout(std::time::Duration::from_secs(5))
            .unwrap();
        for pts in 2..2 + MAX_QUEUED_PACKETS as u64 {
            assert_eq!(
                submit(&worker, PacketKind::Delta, pts, &[2, 2]),
                SubmitResult::Queued
            );
        }
        assert_eq!(
            submit(&worker, PacketKind::Delta, 20, &[2, 2]),
            SubmitResult::Overloaded
        );
        assert_eq!(
            submit(&worker, PacketKind::Delta, 21, &[2, 2]),
            SubmitResult::AwaitingConfig
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 22, &[2, 2]),
            SubmitResult::AwaitingConfig
        );
        assert!(frames.take_latest().is_none());
        assert_eq!(
            submit(&worker, PacketKind::Config, 0, &[3, 2]),
            SubmitResult::Queued
        );
        assert_eq!(
            submit(&worker, PacketKind::Delta, 23, &[2, 2]),
            SubmitResult::AwaitingKeyFrame
        );
        assert_eq!(
            submit(&worker, PacketKind::KeyFrame, 24, &[2, 2]),
            SubmitResult::Queued
        );
        resume_tx.send(()).unwrap();
        wait_until(|| frames.pending_pts() == Some(24));
        assert_eq!(calls_rx.try_iter().collect::<Vec<_>>(), [1, 24]);
        drop(worker);
        assert!(frames.take_latest().is_none());
    }

    #[cfg(not(all(target_os = "linux", feature = "android-video-ffmpeg")))]
    #[test]
    fn decoder_without_opt_in_is_unavailable() {
        let (worker, receiver) = DecoderWorker::start().unwrap();
        assert!(matches!(
            worker.capabilities(),
            DecoderCapabilities::Unavailable(_)
        ));
        assert!(receiver.take_latest().is_none());
    }

    #[cfg(all(target_os = "linux", feature = "android-video-ffmpeg"))]
    #[test]
    #[ignore = "requires a working CUDA or VA-API H.264 decoder"]
    fn decoder_hardware_preserves_scrcpy_pts_and_rotation() {
        let (worker, frames) = DecoderWorker::start().unwrap();
        wait_until(|| worker.capabilities() != DecoderCapabilities::Probing);
        let capability = worker.capabilities();
        eprintln!("probe: {capability:?}");
        assert!(matches!(capability, DecoderCapabilities::Hardware(_)));
        // A second 48x64 config/IDR pair exercises a resolution change. Pixel
        // equality is intentionally not asserted: hardware color conversion
        // belongs to decoder/A-B validation with a live stream.
        let portrait_config =
            b"\0\0\0\x01\x67\x64\0\x0a\xac\xb2\x19\x36\x02\x20\0\0\x03\0\x20\0\0\x07\x91\xe2\x44\xc9\0\0\0\x01\x68\xeb\xc3\xcb\x22\xc0";
        let portrait_idr =
            b"\0\0\x01\x65\x88\x84\x27\xd9\x67\x4d\x62\x78\xc6\xcf\x07\xac\xf2\x6c\x1d\x66\x76\x04\x39\xd8\x19\xb2\x9b\x6e\xf1\x32\xf9\x7d\xea\x92\xe6\x99\x8a\x6b\x3d\x85\xd6\xf6\x0b\x0a\xf4\x53\x14\x0e\xe9\xc5\x7a\xbc\xf4\x0e\x7d\xc2\x5e\x89\xc8\x38\x0f\x55\x3a\x31\x03\x5b\x01\xd3\x6d\xe1\xa8\x26\x2a\x0a\xb2\x10\x14\x7b\x4a\xf3\xb5\x2a\xac\xc4\xc2\x56\xe4\x09\xd0\x9c\x7b\x49\xd6\x5b\xf6\xbb\x5c\xfe\x79\xda\x32\x29\x74\xfb\x42\xc8\xce\x3c\x37\x93\xfb\x19\x12\x4e\x31\x64\x0e\x5e\xe8\xff\x39\x46\x7c\x52\xa8\x51\x12\x7f\x3a\xa2\x41\x1c\x76\xb9\x9a\x9c\x8a\xd1\x3c\xf2\xe7\x84\xd5\x0b\x48\xd1\x88\x9f\x7b\x18\x2e\x99\x22\x85\x05\x9e\xc7\x0c\x24\xba\x1e\xf6\x8f\x38\xba\x06\x05\x87\x13\x07\x36\x30\xbf\x22\x7b\x3d\x5e\x9d\x41\x5d\xad\x92\xa2\xca\xf6\x77\xb8\xb0\x29\x48\xac\xcf\xdd\xd9\x42\x50\x27\x8e\x49\x55\x59\x82\x17\xe8\x60\xe6\xe5\x2d\x12\x7f\x5d\x06\x08\x81\x17\x2b\x31\x1a\x9e\x0f\x47\x31\x34\x6c\x19\x66\xc9\xd3\x3c\x5d\xfa\xc8\x20\xe5\x64\x0b\xf7\x3d\xbc\xac\x62\xa9\x22\xfd\x64\x6a\x2c\x8e\x20\x04\x96\xb0\xed\xb6\xe8\xf0\xf8\xd4\x42\x02\xe0\xcc\xe2\xff\x2d\xbe\x4f\xff\x78\xa3\xf4\x88\xee\x2b\x05\x61\x26\x29\x78\x98\x43\x6c\x10\x42\xa9\x14\x10\x72\x21\x85\xb4\x1e\xa4\x41\x8d\x2c\x10\x74\x66\x9e\xed\x02\x96\xd6\x0d\xa7\xc6\x70\x52\x1e\x7f\xaa\xd1\xd0\x57\x1a\x48\x0b\xd7\xda\xa4\x84\x45\xdd\xb7\x5a\x60\x5b\x87\x0e\x0a\x6a\xfc\xea\xb0\x31\x73\xf3\xe2\x82\xcd\xb7\x67\x4f\xd0\x73\x2d\x16\x6a\xf3\x5f\xea\x8e\x60\xc5\xce\x5c\x1a\xa9\x0b\xb3\x27\x9c\xce\x0a\xc9\x3d\xb5\xfe\xe2\x75\x32\x61\x64\x79\x55\xce\x93\x34\xa4\xf4\x21\x05\x86\x76\xa2\x0a\x04\xaf\xaa\x0d\xdd\x72\x40\x52\xf1\x8a\xda\xae\x2a\xb1\xda\x08\x68\x25\x62\x81\xaa\x81\xf5\xaa\x28\x8e\x35\xc8\x03\x9f\x69\xc0\x09\xf5\xaa\x8f\xc6\x7b\x9e\xa9\x88\x21\xa6\xad\xbe\x57\x68\x3c\x1e\xcc\xbb\xd8\x17\x56\x2d\xd0\x90\xe3\xb8\x32\x77\xc9\xf3\xdd\x59\x95\x49\xd5\x14\x01\x48\x4b\x17\x8b\x3b\x1b\xdf\x64\xdf\x56\xce\xb6\x4a\xc8\x0c\x46\x96\x21\xa9\xae\x06\xa8\x04\x1f\xaf\x6d\x61\x9b\xfe\x42\x88\x10\xb4\x6d\x41\x53\x2d\x12\x73\x0b\x1a\xec\x11\xdd\xaf\x65\xcf\x76\x24\xf1\x42\xc1\x42\x38\xb9\x57\x3c\xa0\x5a\x75\x58\x21\x26\x0a\xbd\x8c\xd9\x1f\x99\x8d\x8e\x89\x0b\xb7\x0b\xcd\xf9\x95\xd0\x78\x12\x75\xac\xd0\x8f\x3e\xb8\x00\x8b\x63\x82\x13\xea\x37\x22\x38\xda\x78\x73\xbd\x87\xb9\xa9\x59\xd7\x36\x50\xcf\xb5\x59\x9c\x4a\x1e\x1d\xc9\xc8\xc2\xcf\x3d\xae\xf0\xca\x0a\x5c\x8c\x7b\xa1\xf0\x47\x77\xe0\x0f\x98\x23\x42\x6b\xd0\x2a\x20\x8d\xe1\xd4\x79\x1b\x24\x57\xc5\xb1\xa6\xac\x01\x39\x68\x36\x0c\xd4\x05\xca\x03\x69\xd7\x0a\xd7\x78\xab\x25\xf7\x40\x66\x4b\x08\xa8\xad\xda\x63\x44\x18\xec\x3c\xa2\x4c\xca\xf6\x23\xa6\xcf\x14\xfd\xfa\x62\xd8\xc1\x76\x55\xc5\x39\xc6\xd7\xde\x38\x56\xf7\xb3\x97\x92\x50\xc1\xc8\x11\x26\xb7\x4c\x30\x6f\x86\xf6\x7a\x06\xbf\xa7\x9c\x9a\x9f\xda\x91\x9e\xa6\xaf\xac\x3b\x3e\x6b\x38\xe2\xc3\xa2\x1a\x4e\x91\x03\x67\x19\x8e\xfd\xb3\x25\x97\x6f\xe6\x13\x01\xf7\x85\x9f\x18\x9a\xbf\x9b\xb9\x37\xce\x67\xcf\xfe\x78\xbd\xdb\x9b\x5f\xc0\x78\xdc\x33\xc5\x7b\x57\x79\x64\x3f\xef\x86\xb2\x22\x73\x7e\x2b\x97\xac\xde\xad\xfa\xfc\x8e\x40\x6f\x02\x85\x66\x2b\xad\x72\xce\x58\x9e\x1d\x0d\xe9\x2f\x81\x90\x4d\x64\x5c\x82\x97\x4c\x73\x56\xf5\xea\x34\xde\x57\x10\x0f\xd2\x03\x8a\xe8\xa2\xf4\xc7\xd9\x31\xe6\x67\x27\x86\xf7\x46\x8c\xb1\xc7\x32\xd1\xcb\xd7\xd8\x16\x8c\x7d\x84\x2d\xb5\xb2\xde\x54\xfc\x1f\x44\x9b\xd6\xaa\xf4\x24\x8b\xd7\x78\x82\x25\x6a\x20\xe6\x7d\x69\x3c\x1a\xe1\xad\x58\x71\xdf\x6a\xf0\x93\x1d\x05\x92\xdc\x4f\x92\xd2\x7f\xc1";
        for (config, idr, (width, height), pts_us) in [
            (ffmpeg::PROBE_CONFIG, ffmpeg::PROBE_IDR, (64, 48), 1_234_567),
            (&portrait_config[..], &portrait_idr[..], (48, 64), 9_876_543),
        ] {
            assert_eq!(
                submit(&worker, PacketKind::Config, 0, config),
                SubmitResult::Queued
            );
            assert_eq!(
                submit(&worker, PacketKind::KeyFrame, pts_us, idr),
                SubmitResult::Queued
            );
            wait_until(|| frames.pending_pts() == Some(pts_us));
            let frame = frames.take_latest().unwrap();
            assert_eq!(
                (frame.width, frame.height, frame.rgba.len()),
                (width, height, 12_288)
            );
            eprintln!("decoded {width}x{height}, key PTS={}", frame.pts_us);
        }
    }

    fn packet(flags: u64, pts_us: u64, payload: &[u8]) -> Vec<u8> {
        let mut bytes = (flags | pts_us).to_be_bytes().to_vec();
        bytes.extend_from_slice(&(payload.len() as u32).to_be_bytes());
        bytes.extend_from_slice(payload);
        bytes
    }

    #[test]
    fn parser_retains_split_header_and_payload() {
        let bytes = packet(KEY_FRAME_FLAG, 42, &[1, 2, 3, 4]);
        let mut parser = ScrcpyPacketParser::default();
        assert!(parser.push(&bytes[..5]).unwrap().is_empty());
        assert_eq!(parser.pending_len(), 5);
        assert!(parser.push(&bytes[5..14]).unwrap().is_empty());
        assert_eq!(parser.pending_len(), 14);
        let parsed = parser.push(&bytes[14..]).unwrap();
        assert_eq!(
            parsed,
            vec![ScrcpyPacket {
                kind: PacketKind::KeyFrame,
                pts_us: 42,
                payload: vec![1, 2, 3, 4],
            }]
        );
        assert_eq!(parser.pending_len(), 0);
    }

    #[test]
    fn parser_emits_multiple_config_key_and_delta_packets_in_order() {
        let mut bytes = packet(KEY_FRAME_FLAG, 3, &[0xaa]);
        bytes.extend(packet(CONFIG_FLAG, 4, &[0xbb, 0xcc]));
        bytes.extend(packet(0, 5, &[0xdd]));
        let mut parser = ScrcpyPacketParser::default();
        let parsed = parser.push(&bytes).unwrap();
        assert_eq!(
            parsed.iter().map(|packet| packet.kind).collect::<Vec<_>>(),
            [PacketKind::KeyFrame, PacketKind::Config, PacketKind::Delta]
        );
        assert_eq!(
            parsed
                .iter()
                .map(|packet| packet.pts_us)
                .collect::<Vec<_>>(),
            [3, 4, 5]
        );
    }

    #[test]
    fn codec_metadata_accepts_h264_and_rejects_bad_dimensions_or_codec() {
        assert_eq!(
            ScrcpyVideoMeta::parse(b"h264\0\0\x05\x00\0\0\x02\xd0").unwrap(),
            ScrcpyVideoMeta {
                codec_id: *b"h264",
                width: 1280,
                height: 720,
            }
        );
        assert!(ScrcpyVideoMeta::parse(b"h264\0\0\0\0\0\0\0\x01").is_err());
        assert!(ScrcpyVideoMeta::parse(b"nope\0\0\x05\x00\0\0\x02\xd0").is_err());
        assert!(ScrcpyVideoMeta::parse(b"h264\0\0\x05").is_err());
    }

    #[test]
    fn parser_rejects_oversized_or_zero_packets_and_resets() {
        let mut parser = ScrcpyPacketParser::default();
        let oversized = ((1u64 << 32) - 1).to_be_bytes();
        let mut header = oversized.to_vec();
        header.extend_from_slice(&((MAX_PACKET_BYTES + 1) as u32).to_be_bytes());
        assert!(parser.push(&header).is_err());
        assert_eq!(parser.pending_len(), 0);
        assert_eq!(
            parser.push(&packet(KEY_FRAME_FLAG, 7, &[0x42])).unwrap()[0].pts_us,
            7
        );

        let mut zero = 0u64.to_be_bytes().to_vec();
        zero.extend_from_slice(&0u32.to_be_bytes());
        assert!(parser.push(&zero).is_err());
        assert_eq!(parser.pending_len(), 0);
        assert!(parser.push(&packet(0, 8, &[0x43])).is_ok());
    }
}
