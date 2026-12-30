import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Game } from "../src/physics.js";
const { levels, models } = JSON.parse(
  readFileSync(
    new URL("../assets/Retro.json", import.meta.url),
  ),
);
const buffer = readFileSync(
  new URL("../assets/Retro.bin", import.meta.url),
);
test("All meshes, textures and animation frames are present", () => {
  for (const parts of Object.values(models))
    for (const p of parts) {
      assert.ok(p.offset + p.vertices * 32 + p.indices * 4 <= buffer.length);
      assert.ok(
        readFileSync(
          new URL(
            "../assets/" + p.texture + ".png",
            import.meta.url,
          ),
        ).length,
      );
    }
  for (const [name, n] of Object.entries({
    weihnachtsman_000_0: 12,
    weihnachtsman_000_2: 7,
    weihnachtsman_000_3: 7,
    weihnachtsman_000_4: 5,
    weihnachtsman_000_5: 54,
    schneemann_000_2: 27,
    winter_troll_000_0: 20,
    rabe_000_0: 10,
    waypoint_000_0: 61,
  }))
    for (let i = 0; i < n; i++) assert.ok(models[name + "_" + i]);
});
test("10 maps and 903 presents", () => {
  assert.equal(levels.length, 10);
  assert.equal(levels.flat().filter((o) => o.kind === "BONUS").length, 903);
});
for (const [i, map] of levels.entries())
  test(
    "Level " +
      (i + 1) +
      " starts, turns, jumps, respawns and recognizes its exit",
    () => {
      const g = new Game(map, i);
      for (const o of g.items)
        assert.ok(
          models[o.model] ||
            models[o.model + "_0_0"] ||
            models[o.model + "_2_0"],
          o.model,
        );
      for (let k = 0; k < 60; k++) g.advance(1 / 60);
      assert.equal(g.lives, 3);
      assert.ok(g.floor);
      for (const o of g.items) assert.ok(Number.isFinite(o.X + o.Y + o.Z));
      const yaw = g.yaw;
      g.orbit(0.75, 1);
      g.jump();
      for (let k = 0; k < 30; k++) g.advance(1 / 60);
      assert.ok(Math.abs(g.yaw - yaw - 0.75) < 0.001);
      g.fall();
      assert.equal(g.lives, 2);
      assert.equal(g.yaw, yaw);
      g.floor = g.exit;
      g.x = g.exit.X;
      g.z = g.exit.Z;
      g.y = g.exit.Y;
      g.advance(1 / 60);
      assert.equal(g.end, "won");
    },
  );
for (const hz of [30, 60, 120])
  test("Motion and unique gift collection at " + hz + "Hz", () => {
    const a = new Game(levels[0], 0),
      b = new Game(levels[0], 0);
    a.jump();
    let peak = 0;
    for (let i = 0; i < hz; i++) {
      a.advance(1 / hz);
      b.advance(1 / hz, 0, -1);
      peak = Math.max(peak, a.y);
    }
    assert.ok(Math.abs(peak - 1.103) < 0.005);
    assert.equal(b.count, 1);
    assert.ok(Math.abs(b.vz + 6.1125) < 0.002);
    const angle = b.yaw;
    b.advance(0.06, 1, 0);
    assert.equal(b.yaw, angle);
  });

import { transformFrames } from "../src/motion.js";
test("Frame compression restores every byte of the original geometry", () => {
  const packed = Buffer.from(buffer);
  transformFrames(packed, models);
  assert.ok(!packed.equals(buffer));
  transformFrames(packed, models);
  assert.ok(packed.equals(buffer));
});
test("Every swept platform and collectible is indexed, including across cell boundaries", () => {
  for (const [i, level] of levels.entries()) {
    const game = new Game(level, i);
    for (const o of game.tiles) {
      for (const frac of [0, 0.25, 0.5, 0.75, 1]) {
        const x = o.moves ? o.x + (o.u - o.x) * frac : o.x;
        const z = o.moves ? o.z + (o.w - o.z) * frac : o.z;
        for (const sign of [-1, 1])
          assert.ok(
            game
              .tilesAt(x + sign * (o.rx + 0.32), z - sign * (o.rz + 0.32))
              .includes(o),
          );
      }
    }
    for (const o of game.pickups)
      assert.ok(game.pickupsAt(o.x + 1.3, o.z - 1.3).includes(o));
  }
});

import { resolution } from "../src/quality.js";
test("Graphics presets respect native pixels and share the emergency floor", () => {
  assert.equal(resolution(2560, 1440, 1, "high", 0).high, 1080);
  assert.equal(resolution(2560, 1440, 1, "max", 0).high, 1440);
  for (const [width, height, dpr] of [
    [852, 393, 3],
    [393, 852, 3],
    [1920, 1080, 1],
    [375, 667, 1],
  ]) {
    for (const preset of ["eco", "high", "max"]) {
      let frame = resolution(width, height, dpr, preset, 0);
      assert.ok(frame.high <= height * dpr && frame.wide <= width * dpr);
      for (let i = 1; i <= frame.steps; i++) {
        const next = resolution(width, height, dpr, preset, i);
        assert.ok(next.high < frame.high);
        frame = next;
      }
      assert.equal(frame.high, resolution(width, height, dpr, "eco", 3).high);
    }
  }
});

import { localDelta } from "../src/mobile.js";
test("Joystick and camera follow landscape axes even with portrait lock", () => {
  assert.deepEqual(localDelta(8, -5, false), [8, -5]);
  assert.deepEqual(localDelta(5, 8, true), [8, -5]);
  assert.deepEqual(localDelta(12, 0, true), [0, -12]);
});
