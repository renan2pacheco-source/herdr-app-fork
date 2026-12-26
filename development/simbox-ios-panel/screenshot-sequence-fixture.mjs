// Test-only policy for a possible bounded sequence of one-shot screenshots.
// It has no subprocess, x86sim, timer, network, or GPUI dependency.
export class BoundedScreenshotSequence {
  constructor({ capture, publish, durationMs = 10_000, intervalMs = 500, maxFrames = 20 }) {
    this.capture = capture;
    this.publish = publish;
    this.durationMs = durationMs;
    this.intervalMs = intervalMs;
    this.maxFrames = maxFrames;
    this.startedAt = null;
    this.nextAt = null;
    this.launched = 0;
    this.inFlight = false;
    this.visible = true;
    this.stopped = true;
  }

  start(now) {
    this.startedAt = now;
    this.nextAt = now;
    this.launched = 0;
    this.inFlight = false;
    this.stopped = false;
  }

  poll(now) {
    if (this.stopped || !this.visible || this.inFlight || this.launched >= this.maxFrames ||
        now >= this.startedAt + this.durationMs || now < this.nextAt) return null;

    this.inFlight = true;
    this.launched += 1;
    this.nextAt = now + this.intervalMs; // No catch-up burst after a slow capture.
    return Promise.resolve().then(() => this.capture()).then(frame => {
      if (this.stopped || !this.visible) return false;
      this.publish(frame); // Consumer owns only the latest frame.
      return true;
    }).finally(() => { this.inFlight = false; });
  }

  setVisible(visible) { this.visible = visible; }
  stop() { this.stopped = true; }
}
