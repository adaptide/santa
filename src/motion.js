// Lossless delta against the first mesh in each animation. Repeated indices,
// UVs and unchanged vertices become runs of zeroes before gzip. Applying the
// same transform again restores the original bytes in-place.
export function transformFrames(bytes, models) {
  const words = new Uint32Array(
    bytes.buffer,
    bytes.byteOffset,
    bytes.byteLength / 4,
  );
  for (const [name, parts] of Object.entries(models)) {
    if (!/_\d+_\d+_\d+$/.test(name) || parts.length !== 1) continue;
    const base = models[name.replace(/_\d+$/, "_0")]?.[0],
      frame = parts[0];
    if (
      !base ||
      base === frame ||
      base.vertices !== frame.vertices ||
      base.indices !== frame.indices
    )
      continue;
    const src = base.offset / 4,
      dest = frame.offset / 4;
    const count = frame.vertices * 8 + frame.indices;
    for (let i = 0; i < count; ++i) words[dest + i] ^= words[src + i];
  }
}
