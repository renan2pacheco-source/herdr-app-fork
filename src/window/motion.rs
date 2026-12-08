//! Native UI motion driven by `rune_motion`: retargetable springs for
//! collapsible sidebars/panels and modal/popup/toast presence transitions.

use super::OverlayKind;
use rune_motion::{Anim, AnimationStore, NodeId, Prop, PropClass, TrackId, motion};
use std::collections::{HashMap, HashSet};
use std::time::Instant;

const PROP_PRESENCE: Prop<f32> = Prop::custom(64, PropClass::Presence);
const PROP_SHARE: Prop<f32> = Prop::custom(65, PropClass::Presence);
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
    pub finished_panes: Vec<String>,
}

pub struct MotionRuntime {
    store: AnimationStore,
    start: Instant,
    node_tracks: HashMap<String, (NodeId, TrackId)>,
    overlay_tracks: HashMap<String, (NodeId, TrackId)>,
    exiting_nodes: HashMap<String, f32>,
    closing_overlays: HashSet<String>,
    closing_panes: HashSet<String>,
    share_tracks: HashMap<String, (NodeId, TrackId)>,
    zoom: Option<(String, NodeId, TrackId)>,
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
            closing_panes: HashSet::new(),
            share_tracks: HashMap::new(),
            zoom: None,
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
        let nid = self
            .node_tracks
            .get(id)
            .map(|&(nid, _)| nid)
            .unwrap_or_else(|| node_id("node", id));
        let active = self
            .node_tracks
            .get(id)
            .is_some_and(|&(_, tid)| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_PRESENCE, 0.0_f32);
        }
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 1.0_f32, Anim::from(motion::GLIDE));
        self.node_tracks.insert(id.to_owned(), (nid, tid));
    }

    /// Starts an animated hide; returns `true` when the node should remain
    /// rendered until the spring settles to 0.
    pub fn hide_node(&mut self, id: &str, target_px: f32) -> bool {
        if !self.enabled() {
            return false;
        }
        let nid = self
            .node_tracks
            .get(id)
            .map(|&(nid, _)| nid)
            .unwrap_or_else(|| node_id("node", id));
        let active = self
            .node_tracks
            .get(id)
            .is_some_and(|&(_, tid)| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_PRESENCE, 1.0_f32);
        }
        self.exiting_nodes.insert(id.to_owned(), target_px);
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 0.0_f32, Anim::from(motion::GLIDE_EXIT));
        self.node_tracks.insert(id.to_owned(), (nid, tid));
        true
    }

    pub fn node_presence(&self, id: &str) -> Option<f32> {
        let entry = self.node_tracks.get(id).copied();
        let active = entry.is_some_and(|(_, tid)| self.store.is_active(tid));
        if active || self.exiting_nodes.contains_key(id) {
            let v = entry
                .and_then(|(nid, _)| self.store.get(nid, PROP_PRESENCE))
                .unwrap_or(1.0);
            Some(v.clamp(0.0, 1.0))
        } else {
            None
        }
    }

    /// Current animated share of a newly split pane: `Some` while it is
    /// growing from zero, `None` once the spring settles to its final size.
    /// Starts an animated pane close; returns `true` when the pane should stay
    /// rendered until its share shrinks to 0.
    pub fn exit_pane(&mut self, id: &str) -> bool {
        if !self.enabled() {
            return false;
        }
        if self.closing_panes.insert(id.to_owned()) {
            self.animate_share(id, 1.0, 0.0);
        }
        true
    }

    pub fn split_share(&self, id: &str) -> Option<f32> {
        let (nid, tid) = *self.share_tracks.get(id)?;
        if !self.store.is_active(tid) {
            return None;
        }
        let value = self.store.get(nid, PROP_SHARE)?;
        Some(value.clamp(0.0, 1.0))
    }

    /// Starts (or retargets) a pane's share animation from its current value.
    pub fn animate_share(&mut self, id: &str, from: f32, to: f32) {
        if !self.enabled() {
            return;
        }
        let nid = self
            .share_tracks
            .get(id)
            .map(|&(nid, _)| nid)
            .unwrap_or_else(|| node_id("share", id));
        let active = self
            .share_tracks
            .get(id)
            .is_some_and(|&(_, tid)| self.store.is_active(tid));
        if !active {
            self.store.set(nid, PROP_SHARE, from);
        }
        let anim = Anim::from(if to < from { motion::GLIDE_EXIT } else { motion::GLIDE });
        let anim = if active {
            anim
        } else {
            let mut a = anim;
            a.velocity = rune_motion::Velocity::Zero;
            a
        };
        let tid = self.store.animate(nid, PROP_SHARE, to, anim);
        self.share_tracks.insert(id.to_owned(), (nid, tid));
    }

    /// Target and progress of an in-flight zoom transition: 0 = normal layout,
    /// 1 = the target pane fills the tab.
    pub fn zoom_transition(&self) -> Option<(&str, f32)> {
        let (target, nid, tid) = self.zoom.as_ref()?;
        if !self.store.is_active(*tid) {
            return None;
        }
        let value = self.store.get(*nid, PROP_SHARE)?;
        Some((target, value.clamp(0.0, 1.0)))
    }

    /// Starts or retargets a zoom (progress to 1) or unzoom (progress to 0).
    pub fn animate_zoom(&mut self, target: &str, from: f32, to: f32) {
        if !self.enabled() {
            return;
        }
        let nid = self
            .zoom
            .as_ref()
            .map(|&(_, nid, _)| nid)
            .unwrap_or_else(|| node_id("share", "zoom"));
        let active = self
            .zoom
            .as_ref()
            .is_some_and(|(_, _, tid)| self.store.is_active(*tid));
        if !active {
            self.store.set(nid, PROP_SHARE, from);
        }
        let anim = Anim::from(if to < from { motion::GLIDE_EXIT } else { motion::GLIDE });
        let anim = if active {
            anim
        } else {
            let mut a = anim;
            a.velocity = rune_motion::Velocity::Zero;
            a
        };
        let tid = self.store.animate(nid, PROP_SHARE, to, anim);
        self.zoom = Some((target.to_owned(), nid, tid));
    }

    pub fn enter_overlay(&mut self, id: &str, kind: OverlayKind) {
        let was_closing = self.closing_overlays.remove(id);
        if !self.enabled() {
            return;
        }
        let nid = self
            .overlay_tracks
            .get(id)
            .map(|&(nid, _)| nid)
            .unwrap_or_else(|| node_id("overlay", id));
        let active = self
            .overlay_tracks
            .get(id)
            .is_some_and(|&(_, tid)| self.store.is_active(tid));
        if !active && !was_closing {
            self.store.set(nid, PROP_PRESENCE, 0.0_f32);
        }
        let spring = match kind {
            OverlayKind::Dialog | OverlayKind::Window => motion::SETTLE,
            OverlayKind::Popup => motion::SNAP,
            OverlayKind::Toast => motion::POP,
        };
        let tid = self
            .store
            .animate(nid, PROP_PRESENCE, 1.0_f32, Anim::from(spring));
        self.overlay_tracks.insert(id.to_owned(), (nid, tid));
    }

    /// Starts an animated overlay exit; returns `true` when the overlay should
    /// stay mounted until it fades out.
    pub fn exit_overlay(&mut self, id: &str, kind: OverlayKind) -> bool {
        if !self.enabled() {
            return false;
        }
        let nid = self
            .overlay_tracks
            .get(id)
            .map(|&(nid, _)| nid)
            .unwrap_or_else(|| node_id("overlay", id));
        let active = self
            .overlay_tracks
            .get(id)
            .is_some_and(|&(_, tid)| self.store.is_active(tid));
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
        self.overlay_tracks.insert(id.to_owned(), (nid, tid));
        true
    }

    pub fn overlay_presence(&self, id: &str) -> f32 {
        let entry = self.overlay_tracks.get(id).copied();
        let active = entry.is_some_and(|(_, tid)| self.store.is_active(tid));
        if active || self.closing_overlays.contains(id) {
            entry
                .and_then(|(nid, _)| self.store.get(nid, PROP_PRESENCE))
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
            let entry = self.node_tracks.get(id).copied();
            let active = entry.is_some_and(|(_, tid)| self.store.is_active(tid));
            let val = entry
                .and_then(|(nid, _)| self.store.get(nid, PROP_PRESENCE))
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
            let entry = self.overlay_tracks.get(id).copied();
            let active = entry.is_some_and(|(_, tid)| self.store.is_active(tid));
            let val = entry
                .and_then(|(nid, _)| self.store.get(nid, PROP_PRESENCE))
                .unwrap_or(0.0);
            if !active && val <= SETTLED_EPS {
                finished_overlays.push(id.clone());
                false
            } else {
                true
            }
        });
        let mut finished_panes = Vec::new();
        self.closing_panes.retain(|id| {
            let entry = self.share_tracks.get(id).copied();
            let active = entry.is_some_and(|(_, tid)| self.store.is_active(tid));
            let val = entry
                .and_then(|(nid, _)| self.store.get(nid, PROP_SHARE))
                .unwrap_or(0.0);
            if !active && val <= SETTLED_EPS {
                finished_panes.push(id.clone());
                false
            } else {
                true
            }
        });
        MotionTick {
            active: self.store.active_len() > 0,
            finished_hidden_nodes,
            finished_overlays,
            finished_panes,
        }
    }
}

impl super::AppWindow {
    pub(super) fn tick_motion(&mut self, window: &mut gpui::Window, cx: &mut gpui::Context<Self>) {
        let tick = self.motion.tick();
        let mut needs_sync = false;
        if !tick.finished_hidden_nodes.is_empty() {
            for id in &tick.finished_hidden_nodes {
                if let Some(n) = self.chrome_mut().find_mut(id) {
                    n.hidden = true;
                }
            }
            needs_sync = true;
        }
        for pane in &tick.finished_panes {
            let addr = self.model.address_of(pane);
            self.model.remove_pane(pane);
            self.close_terminals(addr.into_iter().collect(), cx);
            needs_sync = true;
        }
        if needs_sync {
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
    fn unsized_node_presence_can_hide_and_show() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        assert!(m.hide_node("weighted-panel", 0.0));
        assert!(m.is_exiting_node("weighted-panel"));
        assert!(m.tick_at(0.10).active);
        assert!(m.node_presence("weighted-panel").unwrap() < 1.0);

        let done = m.tick_at(1.0);
        assert_eq!(done.finished_hidden_nodes, vec!["weighted-panel"]);
        assert_eq!(m.node_presence("weighted-panel"), None);

        m.show_node("weighted-panel");
        assert!(!m.is_exiting_node("weighted-panel"));
        assert!(!m.tick_at(2.0).active);
        assert!(m.node_presence("weighted-panel").is_none());
    }

    #[test]
    fn split_pane_share_grows_from_zero_and_settles() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.animate_share("pane-new", 0.0, 1.0);
        assert_eq!(m.split_share("pane-new"), Some(0.0));
        assert!(m.tick_at(0.10).active);
        let mid = m.split_share("pane-new").unwrap();
        assert!(mid > 0.0 && mid < 1.0, "expected mid-flight split share, got {mid}");

        assert!(!m.tick_at(1.0).active);
        assert_eq!(m.split_share("pane-new"), None);
    }

    #[test]
    fn split_pane_share_retargets_from_current_value() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.animate_share("pane-new", 0.0, 1.0);
        assert!(m.tick_at(0.10).active);
        let before = m.split_share("pane-new").unwrap();
        m.animate_share("pane-new", before, 0.0);
        assert!(m.tick_at(0.12).active);
        // Inherited velocity carries the share briefly upward before the
        // exit spring reverses it.
        let continued = m.split_share("pane-new").unwrap();
        assert!(continued > before, "expected inherited-velocity continuation from {before}, got {continued}");
        assert!(m.tick_at(0.20).active);
        let reversed = m.split_share("pane-new").unwrap();
        assert!(reversed < before, "expected reversal from {before}, got {reversed}");
        assert!(!m.tick_at(1.0).active);
        assert_eq!(m.split_share("pane-new"), None);
    }

    #[test]
    fn zoom_transition_retargets_both_directions() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.animate_zoom("p1", 0.0, 1.0);
        assert_eq!(m.zoom_transition().unwrap().0, "p1");
        assert_eq!(m.zoom_transition().unwrap().1, 0.0);
        assert!(m.tick_at(0.10).active);
        let growing = m.zoom_transition().unwrap().1;
        assert!(growing > 0.0 && growing < 1.0, "expected mid zoom, got {growing}");

        m.animate_zoom("p1", growing, 0.0);
        assert!(m.tick_at(0.12).active);
        // Inherited velocity carries the zoom briefly upward before the
        // exit spring reverses it.
        let continued = m.zoom_transition().unwrap().1;
        assert!(continued > growing, "expected inherited-velocity continuation from {growing}, got {continued}");
        assert!(m.tick_at(0.20).active);
        let shrinking = m.zoom_transition().unwrap().1;
        assert!(shrinking < growing, "expected unzoom reversal, got {shrinking}");
        assert!(!m.tick_at(1.0).active);
        assert_eq!(m.zoom_transition(), None);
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

    #[test]
    fn share_and_zoom_retarget_preserve_velocity() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.animate_share("pane-new", 0.0, 1.0);
        assert!(m.tick_at(0.10).active);
        let before = m.split_share("pane-new").unwrap();
        let nid = node_id("share", "pane-new");
        let vel_before = m.store.sample_velocity(nid, PROP_SHARE).unwrap();
        assert!(vel_before > 0.0, "expected growing share, velocity {vel_before}");

        m.animate_share("pane-new", before, 0.0);
        let vel_after = m.store.sample_velocity(nid, PROP_SHARE).unwrap();
        assert!(
            (vel_after - vel_before).abs() < 1e-4,
            "share retarget must preserve velocity, was {vel_before}, got {vel_after}"
        );

        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;
        m.animate_zoom("p1", 0.0, 1.0);
        assert!(m.tick_at(0.10).active);
        let growing = m.zoom_transition().unwrap().1;
        let znid = node_id("share", "zoom");
        let zvel_before = m.store.sample_velocity(znid, PROP_SHARE).unwrap();
        assert!(zvel_before > 0.0, "expected growing zoom, velocity {zvel_before}");

        m.animate_zoom("p1", growing, 0.0);
        let zvel_after = m.store.sample_velocity(znid, PROP_SHARE).unwrap();
        assert!(
            (zvel_after - zvel_before).abs() < 1e-4,
            "zoom retarget must preserve velocity, was {zvel_before}, got {zvel_after}"
        );
    }

    #[test]
    fn overlay_reenter_during_exit_does_not_reset_to_zero() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        m.enter_overlay("palette", OverlayKind::Popup);
        assert!(m.tick_at(0.08).active);
        let mid = m.overlay_presence("palette");
        assert!(mid > 0.0 && mid < 1.0, "expected mid-flight overlay, got {mid}");

        assert!(m.exit_overlay("palette", OverlayKind::Popup));
        assert!(m.tick_at(0.14).active);
        let exiting = m.overlay_presence("palette");
        assert!(
            exiting > 0.0 && exiting < mid,
            "expected fading overlay, got {exiting} (mid {mid})"
        );

        m.enter_overlay("palette", OverlayKind::Popup);
        let reentered = m.overlay_presence("palette");
        assert!(
            reentered >= exiting - 1e-6,
            "re-enter during exit must not reset to 0.0, was exiting {exiting}, got {reentered}"
        );
        assert!(reentered > 0.0, "re-enter during exit reset to zero");

        let done = m.tick_at(1.0);
        assert!(!done.active);
        assert!(done.finished_overlays.is_empty());
        assert_eq!(m.overlay_presence("palette"), 1.0);
    }

    #[test]
    fn pane_exit_settle_lifecycle() {
        let mut m = MotionRuntime::new();
        m.animate_in_tests = true;

        assert!(m.exit_pane("p2"));
        let mid = m.tick_at(0.10);
        assert!(mid.active);
        assert!(mid.finished_panes.is_empty());
        let s = m.split_share("p2").unwrap();
        assert!(s > 0.0 && s < 1.0, "expected shrinking share, got {s}");

        let done = m.tick_at(1.0);
        assert!(!done.active);
        assert_eq!(done.finished_panes, vec!["p2"]);
    }
}
