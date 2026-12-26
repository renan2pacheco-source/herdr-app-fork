import test from "node:test";
import assert from "node:assert/strict";
import { BoundedScreenshotSequence } from "./screenshot-sequence-fixture.mjs";

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test("política limita duração, frequência e ignora ticks enquanto captura está ocupada", async () => {
  const pending = deferred(), published = [];
  let calls = 0;
  const seq = new BoundedScreenshotSequence({
    capture: () => { calls += 1; return calls === 1 ? pending.promise : Promise.resolve({ id: calls }); },
    publish: frame => published.push(frame.id),
  });
  seq.start(0);
  const first = seq.poll(0);
  assert.equal(seq.poll(500), null); // Backpressure: no overlapping command or queued tick.
  pending.resolve({ id: 1 });
  assert.equal(await first, true);
  assert.equal(seq.poll(499), null);
  assert.equal(await seq.poll(500), true);
  assert.equal(seq.poll(10_000), null); // Hard duration cap.
  assert.equal(calls, 2);
  assert.deepEqual(published, [1, 2]);
});

test("stop durante captura não publica resultado nem inicia outra chamada", async () => {
  const pending = deferred(), published = [];
  const seq = new BoundedScreenshotSequence({ capture: () => pending.promise, publish: f => published.push(f) });
  seq.start(100);
  const first = seq.poll(100);
  seq.stop();
  pending.resolve("late frame");
  assert.equal(await first, false);
  assert.equal(seq.poll(1000), null);
  assert.deepEqual(published, []);
});

test("pane oculto pausa novas capturas e não publica conclusão tardia", async () => {
  const pending = deferred(), published = [];
  let calls = 0;
  const seq = new BoundedScreenshotSequence({
    capture: () => (++calls === 1 ? pending.promise : Promise.resolve("visible frame")),
    publish: f => published.push(f),
  });
  seq.start(0);
  const first = seq.poll(0);
  seq.setVisible(false);
  assert.equal(seq.poll(1000), null);
  pending.resolve("hidden frame");
  assert.equal(await first, false);
  seq.setVisible(true);
  assert.equal(await seq.poll(1000), true);
  assert.deepEqual(published, ["visible frame"]);
});

test("teto de quantidade encerra antes de exceder vinte chamadas", async () => {
  let calls = 0;
  const seq = new BoundedScreenshotSequence({
    capture: () => Promise.resolve(++calls), publish: () => {}, maxFrames: 2,
  });
  seq.start(0);
  assert.equal(await seq.poll(0), true);
  assert.equal(await seq.poll(500), true);
  assert.equal(seq.poll(1000), null);
  assert.equal(calls, 2);
});
