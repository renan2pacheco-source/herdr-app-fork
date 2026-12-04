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

#[cfg(test)]
mod tests {
    use super::*;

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
