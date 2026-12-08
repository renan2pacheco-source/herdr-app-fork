use std::sync::atomic::AtomicBool;
use std::{sync::Arc, time::Duration};

use rquickjs::{
    Ctx, Exception, IntoJs, Object, Promise, Result, TypedArray, Value,
    function::{Func, Opt},
    module::{Declarations, Exports, ModuleDef},
    object::Accessor,
};

use super::super::scheduler;
use crate::android_video::{
    DecodedVideoFrame, KeyAction, ScrcpyMetrics, ScrcpySession, ScrcpySessionStatus, TouchAction,
    start_scrcpy_session,
};

pub(super) struct AndroidVideoModule;

impl ModuleDef for AndroidVideoModule {
    fn declare(declarations: &Declarations) -> Result<()> {
        declarations.declare("default")?;
        declarations.declare("start")?;
        Ok(())
    }

    fn evaluate<'js>(ctx: &Ctx<'js>, exports: &Exports<'js>) -> Result<()> {
        let api = Object::new(ctx.clone())?;
        api.set("start", Func::from(start))?;
        exports.export("start", api.get::<_, Value>("start")?)?;
        exports.export("default", api.into_value())?;
        Ok(())
    }
}

fn start<'js>(ctx: Ctx<'js>, serial: String) -> Result<Value<'js>> {
    if serial.is_empty() || serial.len() > 256 {
        return Err(Exception::throw_type(
            &ctx,
            "Android serial must contain 1 to 256 characters",
        ));
    }
    let (session, _) = start_scrcpy_session(&serial)
        .map_err(|message| Exception::throw_message(&ctx, &message))?;
    AndroidVideoHandle(Arc::new(SessionLease::new(session))).into_js(&ctx)
}

struct SessionLease(ScrcpySession);

impl SessionLease {
    fn new(session: ScrcpySession) -> Self {
        session.retain_owner();
        Self(session)
    }
}

impl Drop for SessionLease {
    fn drop(&mut self) {
        self.0.release_owner();
    }
}

struct AndroidVideoHandle(Arc<SessionLease>);

impl<'js> IntoJs<'js> for AndroidVideoHandle {
    fn into_js(self, ctx: &Ctx<'js>) -> Result<Value<'js>> {
        let object = Object::new(ctx.clone())?;
        object.set("__sessionId", self.0.0.id() as f64)?;
        let status_session = self.0.clone();
        object.prop(
            "status",
            Accessor::from(move || match status_session.0.snapshot().status {
                ScrcpySessionStatus::Starting => "starting",
                ScrcpySessionStatus::Ready => "ready",
                ScrcpySessionStatus::Disconnected => "disconnected",
                ScrcpySessionStatus::Stopped => "stopped",
            }),
        )?;
        let metrics_session = self.0.clone();
        object.set(
            "metrics",
            Func::from(move |ctx: Ctx<'js>| -> Result<Value<'js>> {
                MetricsValue(metrics_session.0.metrics()).into_js(&ctx)
            }),
        )?;
        let ready_session = self.0.clone();
        object.set(
            "ready",
            Func::from(move |ctx: Ctx<'js>, timeout_ms: Opt<u32>| -> Result<Promise<'js>> {
                let timeout =
                    Duration::from_millis(timeout_ms.0.unwrap_or(30_000).min(30_000) as u64);
                let cancelled = Arc::new(AtomicBool::new(false));
                let waiting = ready_session.clone();
                let cancel_session = ready_session.clone();
                let cancel_signal = cancelled.clone();
                scheduler::blocking_cancellable(
                    &ctx,
                    "android.video.ready()",
                    move || cancel_session.0.cancel_ready_wait(&cancel_signal),
                    move || {
                        match waiting.0.wait_ready_cancellable(timeout, &cancelled) {
                            Err(()) => Ok(()),
                            Ok(true) => Ok(()),
                            Ok(false) => {
                                let snapshot = waiting.0.snapshot();
                                Err(match snapshot.status {
                                    ScrcpySessionStatus::Disconnected => snapshot.error.unwrap_or_else(|| {
                                        "Android video session disconnected before its first frame".to_owned()
                                    }),
                                    ScrcpySessionStatus::Stopped => {
                                        "Android video session stopped before its first frame".to_owned()
                                    }
                                    _ => "timed out waiting for the first decoded Android video frame".to_owned(),
                                })
                            }
                        }
                    },
                )
            }),
        )?;
        let frame_session = self.0.clone();
        object.set(
            "nextFrame",
            Func::from(
                move |ctx: Ctx<'js>, timeout_ms: Opt<u32>| -> Result<Promise<'js>> {
                    let timeout =
                        Duration::from_millis(timeout_ms.0.unwrap_or(100).min(1000) as u64);
                    let waiting = frame_session.clone();
                    scheduler::blocking(&ctx, "android.video.nextFrame()", move || {
                        Ok(FrameValue(waiting.0.wait_frame(timeout)))
                    })
                },
            ),
        )?;
        let touch_session = self.0.clone();
        object.set(
            "touch",
            Func::from(
                move |ctx: Ctx<'js>, action: String, x: u32, y: u32| -> Result<Promise<'js>> {
                    let action = match action.as_str() {
                        "down" => TouchAction::Down,
                        "move" => TouchAction::Move,
                        "up" => TouchAction::Up,
                        "cancel" => TouchAction::Cancel,
                        _ => {
                            return Err(Exception::throw_type(
                                &ctx,
                                "touch action must be down, move, up, or cancel",
                            ));
                        }
                    };
                    let session = touch_session.0.clone();
                    scheduler::blocking(&ctx, "android.video.touch()", move || {
                        session.send_touch(action, x, y)
                    })
                },
            ),
        )?;
        let wait_surface_session = self.0.clone();
        object.set(
            "waitFrame",
            Func::from(
                move |ctx: Ctx<'js>, timeout_ms: Opt<u32>| -> Result<Promise<'js>> {
                    let timeout =
                        Duration::from_millis(timeout_ms.0.unwrap_or(100).min(1000) as u64);
                    let waiting = wait_surface_session.clone();
                    scheduler::blocking(&ctx, "android.video.waitFrame()", move || {
                        Ok(waiting.0.wait_surface_frame(timeout))
                    })
                },
            ),
        )?;
        let key_session = self.0.clone();
        object.set(
            "key",
            Func::from(
                move |ctx: Ctx<'js>,
                      action: String,
                      keycode: u32,
                      repeat: Opt<u32>,
                      metastate: Opt<u32>|
                      -> Result<Promise<'js>> {
                    let action = match action.as_str() {
                        "down" => KeyAction::Down,
                        "up" => KeyAction::Up,
                        _ => {
                            return Err(Exception::throw_type(
                                &ctx,
                                "key action must be down or up",
                            ));
                        }
                    };
                    let session = key_session.0.clone();
                    let repeat = repeat.0.unwrap_or(0);
                    let metastate = metastate.0.unwrap_or(0);
                    scheduler::blocking(&ctx, "android.video.key()", move || {
                        session.send_keycode(action, keycode, repeat, metastate)
                    })
                },
            ),
        )?;
        let text_session = self.0.clone();
        object.set(
            "text",
            Func::from(move |ctx: Ctx<'js>, text: String| -> Result<Promise<'js>> {
                let session = text_session.0.clone();
                scheduler::blocking(&ctx, "android.video.text()", move || {
                    session.send_text(&text)
                })
            }),
        )?;
        let scroll_session = self.0.clone();
        object.set(
            "scroll",
            Func::from(
                move |ctx: Ctx<'js>,
                      x: u32,
                      y: u32,
                      hscroll: i32,
                      vscroll: i32|
                      -> Result<Promise<'js>> {
                    let session = scroll_session.0.clone();
                    let h = hscroll.clamp(i16::MIN as i32, i16::MAX as i32) as i16;
                    let v = vscroll.clamp(i16::MIN as i32, i16::MAX as i32) as i16;
                    scheduler::blocking(&ctx, "android.video.scroll()", move || {
                        session.send_scroll(x, y, h, v)
                    })
                },
            ),
        )?;
        let rotate_session = self.0.clone();
        object.set(
            "rotate",
            Func::from(move |ctx: Ctx<'js>| -> Result<Promise<'js>> {
                let session = rotate_session.0.clone();
                scheduler::blocking(&ctx, "android.video.rotate()", move || {
                    session.rotate_device()
                })
            }),
        )?;
        let stop_session = self.0;
        object.set("stop", Func::from(move || stop_session.0.stop()))?;
        Ok(object.into_value())
    }
}

struct FrameValue(Option<DecodedVideoFrame>);

struct MetricsValue(ScrcpyMetrics);

impl<'js> IntoJs<'js> for MetricsValue {
    fn into_js(self, ctx: &Ctx<'js>) -> Result<Value<'js>> {
        let metrics = Object::new(ctx.clone())?;
        metrics.set("packetsReceived", self.0.packets_received as f64)?;
        metrics.set("framesDecoded", self.0.frames_decoded as f64)?;
        metrics.set("framesHandedToUi", self.0.frames_handed_to_ui as f64)?;
        metrics.set("framesDropped", self.0.frames_dropped as f64)?;
        metrics.set("resyncs", self.0.resyncs as f64)?;
        metrics.set("touchAttempts", self.0.touch_attempts as f64)?;
        metrics.set("touchEventsSent", self.0.touch_events_sent as f64)?;
        metrics.set("touchErrors", self.0.touch_errors as f64)?;
        metrics.set(
            "touchAcknowledged",
            optional_u64(ctx, self.0.touch_acknowledged),
        )?;
        metrics.set("codec", self.0.codec)?;
        metrics.set("width", optional_u64(ctx, self.0.width.map(u64::from)))?;
        metrics.set("height", optional_u64(ctx, self.0.height.map(u64::from)))?;
        metrics.set("sourceFps", optional_number(ctx, self.0.source_fps))?;
        metrics.set("firstFrameMs", optional_u64(ctx, self.0.first_frame_ms))?;
        metrics.set("frameAgeMs", optional_u64(ctx, self.0.frame_age_ms))?;
        metrics.set(
            "framesPresented",
            optional_u64(ctx, self.0.frames_presented),
        )?;
        metrics.set("decoder", self.0.decoder)?;
        metrics.set("lastError", optional_string(ctx, self.0.last_error)?)?;
        Ok(metrics.into_value())
    }
}

fn optional_number<'js>(ctx: &Ctx<'js>, value: Option<f64>) -> Value<'js> {
    value.map_or_else(
        || Value::new_null(ctx.clone()),
        |value| Value::new_number(ctx.clone(), value),
    )
}

fn optional_u64<'js>(ctx: &Ctx<'js>, value: Option<u64>) -> Value<'js> {
    optional_number(ctx, value.map(|value| value as f64))
}

fn optional_string<'js>(ctx: &Ctx<'js>, value: Option<String>) -> Result<Value<'js>> {
    match value {
        Some(value) => value.into_js(ctx),
        None => Ok(Value::new_null(ctx.clone())),
    }
}

impl<'js> IntoJs<'js> for FrameValue {
    fn into_js(self, ctx: &Ctx<'js>) -> Result<Value<'js>> {
        let Some(frame) = self.0 else {
            return Ok(Value::new_null(ctx.clone()));
        };
        let object = Object::new(ctx.clone())?;
        object.set("width", frame.width)?;
        object.set("height", frame.height)?;
        object.set("ptsUs", frame.pts_us as f64)?;
        object.set(
            "rgba",
            TypedArray::<u8>::new(ctx.clone(), frame.rgba.to_vec())?.into_value(),
        )?;
        Ok(object.into_value())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn android_video_session_status_is_a_live_string_property() {
        let runtime = rquickjs::Runtime::new().expect("runtime");
        let context = rquickjs::Context::full(&runtime).expect("context");
        context.with(|ctx| {
            let registry = crate::android_video::ScrcpySessionRegistry::default();
            let (session, _) = registry.reserve("emulator-5554").expect("session");
            session.set_metadata(crate::android_video::ScrcpyVideoMeta {
                codec_id: *b"h264",
                width: 64,
                height: 48,
            });
            let value = AndroidVideoHandle(Arc::new(SessionLease::new(session.clone())))
                .into_js(&ctx)
                .expect("handle");
            ctx.globals().set("session", value).expect("install handle");
            assert!(
                ctx.eval::<bool, _>(
                    "typeof session.status === 'string' && session.status === 'starting'"
                )
                .expect("starting status expression")
            );
            session.publish_frame(DecodedVideoFrame {
                width: 64,
                height: 48,
                rgba: vec![0; 64 * 48 * 4].into(),
                surface: None,
                pts_us: 1,
                decoded_at: std::time::Instant::now(),
            });
            assert!(
                ctx.eval::<bool, _>("session.status === 'ready'")
                    .expect("ready status expression")
            );
        });
    }

    #[test]
    fn android_video_metrics_are_json_compatible_and_presentation_is_unknown() {
        let runtime = rquickjs::Runtime::new().expect("runtime");
        let context = rquickjs::Context::full(&runtime).expect("context");
        context.with(|ctx| {
            let registry = crate::android_video::ScrcpySessionRegistry::default();
            let (session, _) = registry.reserve("emulator-5554").expect("session");
            session.set_metadata(crate::android_video::ScrcpyVideoMeta {
                codec_id: *b"h264",
                width: 64,
                height: 48,
            });
            let value = AndroidVideoHandle(Arc::new(SessionLease::new(session.clone())))
                .into_js(&ctx)
                .expect("handle");
            ctx.globals().set("session", value).expect("install handle");
            session.publish_frame(DecodedVideoFrame {
                width: 64,
                height: 48,
                rgba: vec![0; 64 * 48 * 4].into(),
                surface: None,
                pts_us: 1,
                decoded_at: std::time::Instant::now(),
            });
            let _ = session.take_latest_frame();
            assert!(
                ctx.eval::<bool, _>(
                    "const m = session.metrics(); JSON.stringify(m) !== undefined && m.framesDecoded === 1 && m.framesHandedToUi === 1 && m.framesPresented === null && m.touchAcknowledged === null && m.decoder === 'probing' && !('serial' in m)"
                )
                .expect("metrics JSON expression")
            );
        });
    }
}
