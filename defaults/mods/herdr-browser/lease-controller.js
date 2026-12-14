export function isDaemonNotRunningError(err) {
  const msg = String(err && err.message ? err.message : err || "");
  return msg.includes("daemon_not_running");
}

export function isLeaseLostError(err) {
  const msg = String(err && err.message ? err.message : err || "").toLowerCase();
  return (
    msg.includes("daemon_not_running")
    || msg.includes("consumer lease")
    || msg.includes("invalid consumer")
    || msg.includes("unknown consumer")
    || msg.includes("consumer not found")
    || msg.includes("lease expired")
  );
}

export function shouldFallbackToCli(method, err, cliFallbackArgs) {
  return Boolean(
    method === "consumer.acquire"
    && cliFallbackArgs
    && isDaemonNotRunningError(err)
  );
}

export class BrowserLeaseController {
  constructor({
    rpc,
    resyncTabs,
    onLeaseLost = () => {},
    onTabsResynced = () => {},
    onEmptyDaemon = () => {},
    onRecoveryState = () => {},
    now = () => Date.now(),
    sleep = () => Promise.resolve(),
    renewIntervalMs = 500,
    maxReacquireAttempts = 3,
    retryDelayMs = 150,
  }) {
    this.rpc = rpc;
    this.resyncTabs = resyncTabs;
    this.onLeaseLost = onLeaseLost;
    this.onTabsResynced = onTabsResynced;
    this.onEmptyDaemon = onEmptyDaemon;
    this.onRecoveryState = onRecoveryState;
    this.now = now;
    this.sleep = sleep;
    this.renewIntervalMs = renewIntervalMs;
    this.maxReacquireAttempts = maxReacquireAttempts;
    this.retryDelayMs = retryDelayMs;

    this.epoch = 0;
    this.consumerId = null;
    this.closed = false;
    this.lastRenewAt = 0;
    this.renewInFlight = null;
    this.reacquireInFlight = null;
    this.recoveryState = null;
  }

  get hasLiveLease() {
    return Boolean(!this.closed && this.consumerId && !this.reacquireInFlight);
  }

  async acquireInitial() {
    if (this.closed) return null;
    const epoch = ++this.epoch;
    const lease = await this.rpc("consumer.acquire", {}, ["consumer", "acquire"]);
    const consumerId = lease?.consumer_id || null;
    if (!consumerId) {
      throw new Error("browser consumer lease was not acquired");
    }
    if (this.closed || epoch !== this.epoch) {
      await this.releaseBestEffort(consumerId);
      return null;
    }
    this.consumerId = consumerId;
    this.lastRenewAt = this.now();
    this.recoveryState = null;
    return consumerId;
  }

  maybeRenew() {
    if (
      this.closed
      || !this.consumerId
      || this.renewInFlight
      || this.reacquireInFlight
      || this.recoveryState?.kind === "reacquire_failed"
    ) {
      return null;
    }
    const current = this.now();
    if (current - this.lastRenewAt < this.renewIntervalMs) {
      return null;
    }
    this.lastRenewAt = current;
    const epoch = this.epoch;
    const consumerId = this.consumerId;

    const promise = Promise.resolve()
      .then(() => this.rpc("consumer.renew", { consumer_id: consumerId }, null))
      .then(
        (result) => {
          if (this.renewInFlight === promise) this.renewInFlight = null;
          if (this.closed || epoch !== this.epoch || this.consumerId !== consumerId) {
            return { stale: true };
          }
          if (!result?.renewed) {
            return this.reacquire("lease_expired");
          }
          return { renewed: true, epoch };
        },
        (err) => {
          if (this.renewInFlight === promise) this.renewInFlight = null;
          if (this.closed || epoch !== this.epoch || this.consumerId !== consumerId) {
            return { stale: true };
          }
          return this.reacquire("renew_failed", err);
        },
      );

    this.renewInFlight = promise;
    return promise;
  }

  handleRpcError(err, rpcEpoch = this.epoch) {
    if (this.closed || rpcEpoch !== this.epoch) return null;
    if (!isLeaseLostError(err)) return null;
    return this.reacquire("rpc_error", err);
  }

  reacquire(reason = "lease_lost", err = null) {
    if (this.closed) return Promise.resolve({ closed: true });
    if (this.reacquireInFlight) return this.reacquireInFlight;

    const promise = this._runReacquire(reason, err).finally(() => {
      if (this.reacquireInFlight === promise) {
        this.reacquireInFlight = null;
      }
    });
    this.reacquireInFlight = promise;
    return promise;
  }

  async _runReacquire(reason, triggerErr = null) {
    const epoch = ++this.epoch;
    this.consumerId = null;
    this.recoveryState = null;
    const daemonLost = isDaemonNotRunningError(triggerErr);
    this.onLeaseLost(epoch, reason, { daemonLost });

    let lastError = null;
    for (let attempt = 1; attempt <= this.maxReacquireAttempts; attempt++) {
      if (this.closed || epoch !== this.epoch) {
        return { stale: true };
      }
      let acquiredId = null;
      try {
        const lease = await this.rpc("consumer.acquire", {}, ["consumer", "acquire"]);
        const consumerId = lease?.consumer_id || null;
        if (!consumerId) {
          throw new Error("browser consumer lease was not acquired");
        }
        acquiredId = consumerId;
        if (this.closed || epoch !== this.epoch) {
          await this.releaseBestEffort(acquiredId);
          return { stale: true, released: acquiredId };
        }

        this.consumerId = acquiredId;
        this.lastRenewAt = this.now();

        const tabs = await this.resyncTabs(acquiredId, epoch);
        if (this.closed || epoch !== this.epoch) {
          this.consumerId = null;
          await this.releaseBestEffort(acquiredId);
          return { stale: true, released: acquiredId };
        }

        if (Array.isArray(tabs) && tabs.length > 0) {
          this.recoveryState = null;
          this.onRecoveryState(null);
          this.onTabsResynced(tabs, epoch);
          return { ok: true, consumerId: acquiredId, epoch, tabs };
        }

        const state = {
          kind: "empty_daemon",
          message: "O processo do navegador foi reiniciado sem abas abertas.",
        };
        this.recoveryState = state;
        this.onEmptyDaemon(epoch, state);
        this.onRecoveryState(state);
        return { ok: true, empty: true, consumerId: acquiredId, epoch };
      } catch (err) {
        lastError = err;
        this.consumerId = null;
        if (acquiredId) {
          await this.releaseBestEffort(acquiredId);
        }
        if (this.closed || epoch !== this.epoch) {
          return { stale: true };
        }
        if (attempt < this.maxReacquireAttempts && this.retryDelayMs > 0) {
          await this.sleep(this.retryDelayMs);
        }
      }
    }

    if (this.closed || epoch !== this.epoch) {
      return { stale: true };
    }

    const state = {
      kind: "reacquire_failed",
      message: "Não foi possível reconectar ao navegador. Clique em Reconectar para tentar novamente.",
      error: lastError ? String(lastError.message || lastError) : null,
    };
    this.recoveryState = state;
    this.onRecoveryState(state);
    return { ok: false, state };
  }

  clearRecovery() {
    this.recoveryState = null;
    this.onRecoveryState(null);
  }

  async releaseBestEffort(consumerId) {
    if (!consumerId) return;
    await this.rpc("consumer.release", { consumer_id: consumerId }, null).catch(() => {});
  }

  async close(waitDrain = () => Promise.resolve()) {
    this.closed = true;
    this.epoch++;
    await waitDrain();
    const consumerId = this.consumerId;
    this.consumerId = null;
    if (consumerId) {
      await this.releaseBestEffort(consumerId);
    }
  }
}
