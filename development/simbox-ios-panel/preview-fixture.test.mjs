import test from "node:test";
import assert from "node:assert/strict";
import { SyntheticPreview, syntheticFrames } from "./preview-fixture.mjs";

test("substitui cada frame pelo mais recente, sem acumular fila", () => {
  const preview = new SyntheticPreview();
  for (const frame of syntheticFrames) preview.publish(frame);
  assert.equal(preview.frame.id, "blue");
  assert.equal(Object.hasOwn(preview, "queue"), false);
});

test("fixture verde contém pixels RGBA sintéticos", () => {
  const green = syntheticFrames[1];
  assert.equal(green.width, 120);
  assert.equal(green.height, 180);
  assert.deepEqual([...green.rgba.slice(0, 4)], [0, 255, 0, 255]);
});

test("encaixa frame portrait sem distorcer, centralizado no viewport", () => {
  const preview = new SyntheticPreview();
  preview.publish(syntheticFrames[0]);
  preview.setViewport({ x: 10, y: 20, width: 300, height: 300 });
  const rect = preview.fittedRect();
  assert.ok(Math.abs(rect.x - (10 + (300 - 300 * 120 / 180) / 2)) < 1e-9);
  assert.equal(rect.y, 20);
  assert.equal(rect.x, 60);
  assert.ok(Math.abs(rect.width / rect.height - 120 / 180) < 1e-9);
  assert.equal(rect.height, 300);
});

test("mapeia coordenadas relativas à imagem e rejeita letterbox/fora do viewport", () => {
  const preview = new SyntheticPreview();
  preview.publish(syntheticFrames[0]);
  preview.setViewport({ x: 10, y: 20, width: 300, height: 300 });
  assert.deepEqual(preview.mapPointer({ x: 160, y: 170 }), { x: 60, y: 90 });
  assert.equal(preview.mapPointer({ x: 20, y: 170 }), null);
  assert.equal(preview.mapPointer({ x: 310, y: 170 }), null);
});

test("redimensiona o encaixe ao mudar o viewport sem alterar a proporção", () => {
  const preview = new SyntheticPreview();
  preview.publish(syntheticFrames[1]);
  preview.setViewport({ x: 0, y: 0, width: 400, height: 500 });
  const first = preview.fittedRect();
  preview.setViewport({ x: 0, y: 0, width: 300, height: 700 });
  const resized = preview.fittedRect();
  assert.notDeepEqual(resized, first);
  assert.ok(Math.abs(resized.width / resized.height - 120 / 180) < 1e-9);
  assert.ok(resized.width <= 300 && resized.height <= 700);
});

test("pausa publicação/captura em oculto e retoma ao ficar visível", () => {
  const preview = new SyntheticPreview();
  preview.publish(syntheticFrames[0]);
  preview.setVisible(false);
  assert.equal(preview.shouldRequestFrame(), false);
  assert.equal(preview.publish(syntheticFrames[1]), false);
  assert.equal(preview.frame.id, "red");
  preview.setVisible(true);
  assert.equal(preview.shouldRequestFrame(), true);
  assert.equal(preview.publish(syntheticFrames[2]), true);
  assert.equal(preview.frame.id, "blue");
});
