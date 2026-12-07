//! Native UI motion driven by `rune_motion`: retargetable springs for
//! collapsible sidebars/panels and modal/popup/toast presence transitions.

use super::OverlayKind;
use rune_motion::{Anim, AnimationStore, NodeId, Prop, PropClass, TrackId, motion};
use std::collections::{HashMap, HashSet};
use std::time::Instant;

const PROP_PRESENCE: Prop<f32> = Prop::custom(64, PropClass::Presence);
const SETTLED_EPS: f32 = 0.01;

fn node_id(prefix: &str, key: &str) -> NodeId {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in prefix.as_bytes().iter().chain(b":").chain(key.as_bytes()) {
        h ^= u64::from(*b);
        h = h.wrapping_mul(0x100000001b3);
    }
    NodeId(h)
}

pub struct MotionTick {
    pub active: bool,
    pub finished_hidden_nodes: Vec<String>,
    pub finished_overlays: Vec<String>,
}

pub struct MotionRuntime {
    store: AnimationStore,
    start: Instant,
    node_tracks: HashMap<String, TrackId>,
    overlay_tracks: HashMap<String, TrackId>,
    exiting_nodes: HashMap<String, f32>,
    closing_overlays: HashSet<String>,
    animate_in_tests: bool,
}

impl MotionRuntime {
    pub fn new() -> Self {
        Self {
            store: AnimationStore::new(),
            start: Instant::now(),
            node_tracks: HashMap::new(),
            overlay_tracks: HashMap::new(),
            exiting_nodes: HashMap::new(),
            closing_overlays: HashSet::new(),
            animate_in_tests: false,
        }
    }

    fn enabled(&self) -> bool {
        !cfg!(test) || self.animate_in_tests
    }

    fn now_secs(&self) -> f64 {
        self.start.elapsed().as_secs_f64()
    }

    pub fn is_exiting_node(&self, id: &str) -> bool {
        self.exiting_nodes.contains_key(id)
    }

    pub fn show_node(&mut self, id: &str) {
        self.exiting_nodes.remove(id);
        if !self.enabled() {
            return;
        }
        let nid = node_id("node", id);
        let active = self
            .node_tracks
            .get(id)
            .is_some_and(|&tid| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_PRESENCE, 0.0_f32);
        }
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 1.0_f32, Anim::from(motion::GLIDE));
        self.node_tracks.insert(id.to_owned(), tid);
    }

    /// Starts an animated hide; returns `true` when the node should remain
    /// rendered until the spring settles to 0.
    pub fn hide_node(&mut self, id: &str, target_px: f32) -> bool {
        if !self.enabled() {
            return false;
        }
        let nid = node_id("node", id);
        let active = self
            .node_tracks
            .get(id)
            .is_some_and(|&tid| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_PRESENCE, 1.0_f32);
        }
        self.exiting_nodes.insert(id.to_owned(), target_px);
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 0.0_f32, Anim::from(motion::GLIDE_EXIT));
        self.node_tracks.insert(id.to_owned(), tid);
        true
    }

    pub fn node_presence(&self, id: &str) -> Option<f32> {
        let active = self
            .node_tracks
            .get(id)
            .is_some_and(|&tid| self.store.is_active(tid));
        if active || self.exiting_nodes.contains_key(id) {
            let v = self
                .store
                .get(node_id("node", id), PROP_PRESENCE)
                .unwrap_or(1.0);
            Some(v.clamp(0.0, 1.0))
        } else {
            None
        }
    }

    pub fn enter_overlay(&mut self, id: &str, kind: OverlayKind) {
        self.closing_overlays.remove(id);
        if !self.enabled() {
            return;
        }
        let nid = node_id("overlay", id);
        self.store.set(nid, PROP_PRESENCE, 0.0_f32);
        let spring = match kind {
            OverlayKind::Dialog | OverlayKind::Window => motion::SETTLE,
            OverlayKind::Popup => motion::SNAP,
            OverlayKind::Toast => motion::POP,
        };
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 1.0_f32, Anim::from(spring));
        self.overlay_tracks.insert(id.to_owned(), tid);
    }

    /// Starts an animated overlay exit; returns `true` when the overlay should
    /// stay mounted until it fades out.
    pub fn exit_overlay(&mut self, id: &str, kind: OverlayKind) -> bool {
        if !self.enabled() {
            return false;
        }
        let nid = node_id("overlay", id);
        let active = self
            .overlay_tracks
            .get(id)
            .is_some_and(|&tid| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_PRESENCE, 1.0_f32);
        }
        self.closing_overlays.insert(id.to_owned());
        let spring = match kind {
            OverlayKind::Dialog | OverlayKind::Window => motion::SETTLE_EXIT,
            OverlayKind::Popup => motion::SNAP_EXIT,
            OverlayKind::Toast => motion::POP_EXIT,
        };
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 0.0_f32, Anim::from(spring));
        self.overlay_tracks.insert(id.to_owned(), tid);
        true
    }

    pub fn overlay_presence(&self, id: &str) -> f32 {
        let active = self
            .overlay_tracks
            .get(id)
            .is_some_and(|&tid| self.store.is_active(tid));
        if active || self.closing_overlays.contains(id) {
            self.store
                .get(node_id("overlay", id), PROP_PRESENCE)
                .unwrap_or(1.0)
                .clamp(0.0, 1.0)
        } else {
            1.0
        }
    }

    pub fn tick(&mut self) -> MotionTick {
        self.tick_at(self.now_secs())
    }

    pub fn tick_at(&mut self, now_secs: f64) -> MotionTick {
        self.store.tick_at(now_secs);
        let mut finished_hidden_nodes = Vec::new();
        self.exiting_nodes.retain(|id, _| {
            let active = self
                .node_tracks
                .get(id)
                .is_some_and(|&tid| self.store.is_active(tid));
            let val = self
                .store
                .get(node_id("node", id), PROP_PRESENCE)
                .unwrap_or(0.0);
            if !active && val <= SETTLED_EPS {
                finished_hidden_nodes.push(id.clone());
                false
            } else {
                true
            }
        });
        let mut finished_overlays = Vec::new();
        self.closing_overlays.retain(|id| {
            let active = self
                .overlay_tracks
                .get(id)
                .is_some_and(|&tid| self.store.is_active(tid));
            let val = self
                .store
                .get(node_id("overlay", id), PROP_PRESENCE)
                .unwrap_or(0.0);
            if !active && val <= SETTLED_EPS {
                finished_overlays.push(id.clone());
                false
            } else {
                true
            }
        });
        MotionTick {
            active: self.store.active_len() > 0,
            finished_hidden_nodes,
            finished_overlays,
        }
    }
}

impl super::AppWindow {
    pub(super) fn tick_motion(&mut self, window: &mut gpui::Window, cx: &mut gpui::Context<Self>) {
        let tick = self.motion.tick();
        if !tick.finished_hidden_nodes.is_empty() {
            for id in &tick.finished_hidden_nodes {
                if let Some(n) = self.chrome_mut().find_mut(id) {
                    n.hidden = true;
                }
            }
            self.sync(window, cx);
        }
        for id in tick.finished_overlays {
            self.remove_overlay(&id, window, cx);
        }
        if tick.active {
            window.request_animation_frame();
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn node_retarget_and_settle_lifecycle() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        assert!(m.hide_node("sidebar", 220.0));
        assert!(m.is_exiting_node("sidebar"));
        let mid = m.tick_at(0.10);
        assert!(mid.active);
        assert!(mid.finished_hidden_nodes.is_empty());
        let p = m.node_presence("sidebar").unwrap();
        assert!(p > 0.0 && p < 1.0, "expected mid-flight presence, got {p}");

        // Retarget back to shown mid-exit without snapping.
        m.show_node("sidebar");
        assert!(!m.is_exiting_node("sidebar"));
        let retarget = m.tick_at(0.12);
        assert!(retarget.active);
        assert!(retarget.finished_hidden_nodes.is_empty());

        // Settle open, then close completely.
        let open = m.tick_at(1.0);
        assert!(!open.active);
        assert!(m.hide_node("sidebar", 220.0));
        let closed = m.tick_at(2.0);
        assert!(!closed.active);
        assert_eq!(closed.finished_hidden_nodes, vec!["sidebar"]);
        assert!(m.node_presence("sidebar").is_none());
    }

    #[test]
    fn overlay_enter_and_exit_settle() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.enter_overlay("palette", OverlayKind::Popup);
        let mid = m.tick_at(0.08);
        assert!(mid.active);
        let p = m.overlay_presence("palette");
        assert!(p > 0.0 && p < 1.0);

        assert!(m.exit_overlay("palette", OverlayKind::Popup));
        let done = m.tick_at(1.0);
        assert!(!done.active);
        assert_eq!(done.finished_overlays, vec!["palette"]);
    }
}
