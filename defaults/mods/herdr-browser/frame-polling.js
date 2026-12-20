export function canPollBrowser({ closed, hasConsumer }) {
  return Boolean(!closed && hasConsumer);
}

export function withConsumerId(params, consumerId) {
  return consumerId ? { ...params, consumer_id: consumerId } : { ...params };
}

export class PendingRpcDrain {
  pending = 0;
  waiters = [];

  begin() {
    this.pending++;
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      this.pending--;
      if (this.pending === 0) this.waiters.splice(0).forEach((resolve) => resolve());
    };
  }

  wait() {
    return this.pending === 0 ? Promise.resolve() : new Promise((resolve) => this.waiters.push(resolve));
  }
}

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

export function frameCaptureParams({ frameCaptureVisible, active }) {
  return { capture_demand: Boolean(frameCaptureVisible && active) };
}

export function shouldSyncActiveTab({ tabChanged, customViewport, tab }) {
  return Boolean(tabChanged && tab && !customViewport && !tab.mobile);
}

export function queueLatestViewportSync(state, request) {
  return state.inFlight
    ? { ...state, queued: request }
    : { ...state, inFlight: request };
}

export class ViewportSyncQueue {
  constructor(send, settled, shouldSend = () => true) {
    this.send = send;
    this.settled = settled;
    this.shouldSend = shouldSend;
    this.inFlight = null;
    this.queued = null;
  }

  enqueue(request) {
    const next = queueLatestViewportSync(
      { inFlight: this.inFlight, queued: this.queued },
      request,
    );
    this.inFlight = next.inFlight;
    this.queued = next.queued;
    if (this.inFlight === request) this.dispatch(request);
  }

  dispatch(request) {
    Promise.resolve()
      .then(() => this.send(request))
      .then(
        (result) => this.finish(request, result, null),
        (error) => this.finish(request, null, error),
      );
  }

  finish(request, result, error) {
    if (this.inFlight !== request) return;
    this.inFlight = null;
    this.settled(request, result, error);
    const next = this.queued;
    this.queued = null;
    if (next && this.shouldSend(next)) {
      this.inFlight = next;
      this.dispatch(next);
    }
  }
}
