// Transport-free preview contract. Frames are synthetic rasters described by
// dimensions and marker colors; this intentionally has no x86sim/GPUI imports.
function solidFrame(id, rgb) {
  const width = 120, height = 180, rgba = new Uint8Array(width * height * 4);
  for (let i = 0; i < rgba.length; i += 4) rgba.set([...rgb, 255], i);
  return { id, width, height, rgba };
}

export const syntheticFrames = [
  solidFrame("red", [255, 0, 0]),
  solidFrame("green", [0, 255, 0]),
  solidFrame("blue", [0, 0, 255]),
];

export function fitFrame(frame, viewport) {
  if (!frame || viewport.width <= 0 || viewport.height <= 0) return null;
  const scale = Math.min(viewport.width / frame.width, viewport.height / frame.height);
  const width = frame.width * scale, height = frame.height * scale;
  return { x: viewport.x + (viewport.width - width) / 2,
    y: viewport.y + (viewport.height - height) / 2, width, height };
}

export function mapPointer(frame, viewport, point) {
  const rect = fitFrame(frame, viewport);
  if (!rect || point.x < rect.x || point.y < rect.y ||
      point.x >= rect.x + rect.width || point.y >= rect.y + rect.height) return null;
  return { x: (point.x - rect.x) * frame.width / rect.width,
    y: (point.y - rect.y) * frame.height / rect.height };
}

export class SyntheticPreview {
  constructor() {
    this.frame = null;
    this.visible = true;
    this.viewport = { x: 0, y: 0, width: 0, height: 0 };
  }

  publish(frame) {
    if (!this.visible) return false;
    this.frame = frame; // Replace in place: no frame queue can grow.
    return true;
  }

  setVisible(visible) { this.visible = visible; }
  shouldRequestFrame() { return this.visible; }
  setViewport(viewport) { this.viewport = viewport; }

  fittedRect() {
    return fitFrame(this.frame, this.viewport);
  }

  mapPointer(point) {
    return mapPointer(this.frame, this.viewport, point);
  }
}
