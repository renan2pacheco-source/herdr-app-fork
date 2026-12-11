export function shouldPollTabList({ visible, active, hasBridge, pollTick }) {
  if (!visible) return false;
  const interval = active ? (hasBridge ? 1 : 25) : (hasBridge ? 6 : 63);
  return pollTick % interval === 0;
}

export function shouldRequestFrameCapture({
  windowVisible,
  paneTab,
  focusedTab,
  paneZoomed,
  hasZoomedSibling,
}) {
  return Boolean(
    windowVisible
    && paneTab
    && paneTab === focusedTab
    && (paneZoomed || !hasZoomedSibling)
  );
}

export function shouldSyncActiveTab({ tabChanged, customViewport, tab }) {
  return Boolean(tabChanged && tab && !customViewport && !tab.mobile);
}

export function queueLatestViewportSync(state, request) {
  return state.inFlight
    ? { ...state, queued: request }
    : { ...state, inFlight: request };
}
