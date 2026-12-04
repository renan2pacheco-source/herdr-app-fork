use std::{
    collections::VecDeque,
    io,
    sync::{Arc, Condvar, Mutex},
    time::Instant,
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

#[derive(Debug)]
pub(crate) struct DecodedVideoFrame {
    pub width: u32,
    pub height: u32,
    pub rgba: Vec<u8>,
    pub pts_us: u64,
    pub decoded_at: Instant,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum HardwareDecoder {
    Cuda,
    Vaapi,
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
        #[cfg(all(target_os = "linux", feature = "android-video-ffmpeg"))]
        return Self::spawn(ffmpeg::probe);

        #[cfg(not(all(target_os = "linux", feature = "android-video-ffmpeg")))]
        {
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
                            let mut state = thread_shared.state.lock().unwrap();
                            if state.generation == generation {
                                state.latest = Some(frame);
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
        Err(DecoderUnavailable::NoWorkingHardware)
    }

    pub(super) struct FfmpegDecoder {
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
            let device = CString::new(device).map_err(|_| ())?;
            let device_type = match hardware {
                HardwareDecoder::Cuda => av::AVHWDeviceType::AV_HWDEVICE_TYPE_CUDA,
                HardwareDecoder::Vaapi => av::AVHWDeviceType::AV_HWDEVICE_TYPE_VAAPI,
            };
            // SAFETY: allocations and frees use matching FFmpeg APIs. The
            // struct owns all returned pointers, including on partial failure.
            unsafe {
                let mut decoder = Self {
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
                    || av::av_hwdevice_ctx_create(
                        &mut decoder.device,
                        device_type,
                        device.as_ptr(),
                        ptr::null_mut(),
                        0,
                    ) < 0
                {
                    return Err(());
                }
                Ok(decoder)
            }
        }

        fn reset_codec(&mut self) -> Result<(), ()> {
            // SAFETY: `device` is a valid hardware-device reference. The
            // context takes its own reference; all use stays on this worker.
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
                ctx.hw_device_ctx = av::av_buffer_ref(self.device);
                if ctx.hw_device_ctx.is_null() {
                    return Err(());
                }
                ctx.get_format = Some(hardware_only);
                ctx.thread_count = 1;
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
                if hw.hw_frames_ctx.is_null()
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
                if av::av_hwframe_transfer_data(self.downloaded, self.hardware_frame, 0) < 0
                    || av::av_frame_copy_props(self.downloaded, self.hardware_frame) < 0
                {
                    return Err(());
                }
                (*self.scaled).format = av::AVPixelFormat::AV_PIX_FMT_RGBA as i32;
                (*self.scaled).width = hw.width;
                (*self.scaled).height = hw.height;
                (*self.scaled).colorspace = av::AVColorSpace::AVCOL_SPC_RGB;
                (*self.scaled).color_range = av::AVColorRange::AVCOL_RANGE_JPEG;
                if av::sws_scale_frame(self.scaler, self.scaled, self.downloaded) < 0 {
                    return Err(());
                }
                let scaled = &*self.scaled;
                let stride = usize::try_from(scaled.linesize[0]).map_err(|_| ())?;
                if scaled.data[0].is_null() || stride < row_bytes {
                    return Err(());
                }
                let mut rgba = Vec::with_capacity(len);
                for y in 0..height as usize {
                    // The scaler allocates `height` rows of `stride` bytes.
                    rgba.extend_from_slice(slice::from_raw_parts(
                        scaled.data[0].add(y * stride),
                        row_bytes,
                    ));
                }
                Ok(DecodedVideoFrame {
                    width,
                    height,
                    rgba,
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
                rgba: vec![0; usize::from(*width) * usize::from(*height) * 4],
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
