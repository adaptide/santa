const profiles = {
  eco: [600, 840000, 3],
  high: [1080, 2073600, 5],
  max: [1440, 3686400, 6],
};
export function resolution(width, height, dpr, preset, step) {
  const ratio = Math.max(1, width) / Math.max(1, height);
  const native = Math.max(1, height * dpr);
  const limit = (lines, pixels) =>
    Math.min(native, lines, Math.sqrt(pixels / ratio));
  const [lines, pixels, steps] = profiles[preset];
  const top = limit(lines, pixels);
  // All presets can fall back to the same low-cost framebuffer.
  const floor = limit(600, 840000) * 0.56;
  const target = top * Math.pow(floor / top, step / steps);
  const size = (n) => Math.max(1, Math.round(n));
  const overlay = Math.min(limit(1080, 2073600), target * 1.2);
  return {
    steps,
    wide: size(target * ratio),
    high: size(target),
    w: size(overlay * ratio),
    h: size(overlay),
  };
}
