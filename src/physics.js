// Coordinates, collision tolerances and 120 Hz step match Adventure.swift.
const { abs, min, max, hypot, sin, cos, atan2, PI, exp } = Math;
const step = 1 / 120,
  clamp = (x, a, b) => max(a, min(x, b));
const hop = [
  0, 19.426292, 49.50408, 84.451126, 118.48519, 145.82402, 160.68536, 164.03299,
  160.68538, 150.64255, 133.90445, 110.47118, 80.34268, 43.51895, 0,
];
function patrol(o, tiles) {
  const a = (o.angle * PI) / 180,
    dx = Math.round(sin(a)),
    dz = Math.round(cos(a));
  const close = tiles.filter(
    (q) =>
      abs(q.y - o.y) < 0.2 &&
      !q.moves &&
      !q.name.includes("wall") &&
      hypot(o.x - q.x, o.z - q.z) < 24,
  );
  function edge(s) {
    let d = 0;
    for (let i = 1; i <= 80; i++) {
      const x = o.x + (s * dx * i) / 4,
        z = o.z + (s * dz * i) / 4;
      if (
        !close.some((q) =>
          q.kind === "RECTFORM"
            ? max(abs(x - q.x), abs(z - q.z)) <= 1.51
            : hypot(x - q.x, z - q.z) <= q.radius,
        )
      )
        break;
      d = i / 4;
    }
    return max(0, d - 0.38);
  }
  const back = edge(-1),
    len = back + edge(1);
  o.patrol = (t) => {
    if (!len) return;
    const u = (t * o.speed + back) % (2 * len),
      dist = min(u, 2 * len - u) - back;
    o.X = o.x + dx * dist;
    o.Z = o.z + dz * dist;
    o.facing = a + (u > len ? PI : 0);
  };
}
function position(o, t) {
  o.oldX = o.X;
  o.oldZ = o.Z;
  o.oldY = o.Y;
  if (o.patrol) o.patrol(t);
  else if (o.moves) {
    const f = ((t * o.speed) / o.len) % 2,
      w = min(f, 2 - f);
    o.X = o.x + w * (o.u - o.x);
    o.Z = o.z + w * (o.w - o.z);
    o.Y = o.y + o.offset + w * (o.v - o.y);
    o.facing = atan2(o.u - o.x, o.w - o.z) + (f > 1 ? PI : 0);
  }
  if (o.jumpHeight) {
    const phase = ((t + abs(o.x) * 0.17) % 1.125) * 24,
      i = Math.floor(phase);
    o.phase = phase;
    o.Y =
      o.y +
      o.offset +
      (i < 14
        ? (o.jumpHeight * (hop[i] + (phase - i) * (hop[i + 1] - hop[i]))) /
          hop[7]
        : 0);
  }
}
function tile(o) {
  const hill = o.model.startsWith("hill"),
    rect = o.kind === "RECTFORM";
  o.rx = o.rz = hill ? o.scale * 1.02 : rect ? 1.5 : o.radius;
  if (o.model.startsWith("snow_straight"))
    [o.rx, o.rz] = abs(o.angle / 90) % 2 ? [2.15, 1.25] : [1.25, 2.15];
  if (o.model.startsWith("wall_singel")) o.rx = o.rz = 1.2;
  o.round = !rect && !o.model.startsWith("snow_");
  o.ice = o.name.includes("ice");
  o.depth = rect
    ? o.model.startsWith("wall_") && !o.model.endsWith("_a")
      ? 2
      : 1
    : o.scale * (o.moves ? 0.19 : 0.41);
  if (hill) {
    const cone = o.model === "hill01";
    o.slope = cone ? 1.33 : 1.55;
    o.rise = o.scale * (cone ? 1.355 : 0.137);
    o.depth = cone ? 0 : o.scale * 1.03;
  }
}
const surface = (o, x, z) =>
  o.Y +
  (o.slope
    ? min(o.rise, (o.rx - hypot(x - o.X, z - o.Z)) * o.slope - o.depth)
    : 0);
const inside = (o, x, z, pad = o.round ? 0.17 : 0.14) =>
  o.round
    ? hypot(x - o.X, z - o.Z) <= o.rx + pad
    : abs(x - o.X) <= o.rx + pad && abs(z - o.Z) <= o.rz + pad;
// Broad phase in map coordinates. A cell covers the entire swept path
// of any moving platform touching it. Keep original object order for seams.
const cell = (value) => Math.floor(value / 8);
const cellId = (x, z) => x * 65536 + z;
const empty = [];
function nearbyIndex(objects, isPickup = false) {
  const grid = new Map();
  for (const o of objects) {
    const ex = o.moves ? o.u : o.x,
      ez = o.moves ? o.w : o.z;
    const rx = isPickup ? 1.31 : o.rx + 1,
      rz = isPickup ? 1.31 : o.rz + 1;
    for (let x = cell(min(o.x, ex) - rx); x <= cell(max(o.x, ex) + rx); x++) {
      for (let z = cell(min(o.z, ez) - rz); z <= cell(max(o.z, ez) + rz); z++) {
        const key = cellId(x, z);
        if (!grid.has(key)) grid.set(key, []);
        grid.get(key).push(o);
      }
    }
  }
  return (x, z) => grid.get(cellId(cell(x), cell(z))) ?? empty;
}
export class Game {
  constructor(
    level,
    index,
    settings = { speed: 75, height: 50 },
    emit = () => {},
  ) {
    this.index = index;
    this.settings = settings;
    this.emit = emit;
    this.items = level.map((o) => ({
      ...o,
      X: o.x,
      Y: o.y + o.offset,
      Z: o.z,
      len: hypot(o.u - o.x, o.v - o.y, o.w - o.z),
    }));
    for (const o of this.items)
      o.moves = o.speed > 0 && o.kind !== "JUMPER" && o.len > 0;
    this.tiles = this.items.filter(
      (o) =>
        [
          "RECTFORM",
          "PLATTFORM",
          "MOVER",
          "ELEVATOR",
          "JUMPER",
          "EXIT",
        ].includes(o.kind) || o.model.startsWith("hill"),
    );
    this.tiles.forEach(tile);
    this.enemies = this.items.filter((o) => o.kind.endsWith("ENEMY"));
    for (const o of this.enemies)
      if (o.kind === "ENEMY" && o.speed > 0) patrol(o, this.tiles);
    this.dynamic = this.items.filter(
      (o) => o.moves || o.patrol || o.jumpHeight,
    );
    this.pickups = this.items.filter((o) =>
      ["BONUS", "EXTRALIFE", "SAVEPOINT"].includes(o.kind),
    );
    this.tilesAt = nearbyIndex(this.tiles);
    this.pickupsAt = nearbyIndex(this.pickups, true);
    this.gifts = this.pickups.filter((o) => o.kind === "BONUS");
    this.exit = this.items.find((o) => o.kind === "EXIT");
    this.bottom =
      min(...this.tiles.filter((o) => o.kind !== "DECO").map((o) => o.y)) - 4;
    this.yaw = [0, PI / 2, PI / 2, -0.55, 0, -1.2, -1.1, -PI / 4, 0, 0][index];
    this.startYaw = this.yaw;
    this.heading = this.yaw + PI;
    this.floor = this.checkpoint =
      this.tiles.find((o) => inside(o, 0, 0) && abs(o.y) < 0.1) ??
      this.tiles[0];
    for (const k of "x y z vx vz vy cx cz jumps grace buffer t lag lift turn targetLift safe count extra airborne stride call".split(
      " ",
    ))
      this[k] = 0;
    this.lives = 3;
    this.landed = 1;
  }
  get remaining() {
    return max(0, this.gifts.length * 5 - Math.floor(this.t));
  }
  get score() {
    return this.count * 100 + this.extra * 500 + this.remaining * 10;
  }
  orbit(dx, dy) {
    if (this.centering) this.stopCamera();
    this.turn += dx;
    this.targetLift = clamp(this.targetLift + dy, -1.25, 2.8);
  }
  center() {
    const d = this.heading - PI - this.yaw;
    this.turn = atan2(sin(d), cos(d));
    this.targetLift = 0;
    this.centering = true;
  }
  stopCamera() {
    this.turn = 0;
    this.targetLift = this.lift;
    this.centering = false;
  }
  jump() {
    if (this.end) return;
    if (this.jumps >= 2) {
      this.buffer = 0.12;
      return;
    }
    if (this.floor?.moves) {
      this.cx = (this.floor.X - this.floor.oldX) * 96 || 0;
      this.cz = (this.floor.Z - this.floor.oldZ) * 96 || 0;
    }
    this.floor = null;
    this.grace = this.airborne = 0;
    this.vy =
      (this.jumps++ ? 5.5 : 7.5) * Math.sqrt(this.settings.height / 100);
    this.emit("jump");
  }
  fall() {
    if (--this.lives <= 0) {
      this.end = "lost";
      this.emit("fall");
      return;
    }
    const q = (this.floor = this.checkpoint);
    this.x = this.flag ? q.X : 0;
    this.z = this.flag ? q.Z : 0;
    this.y = surface(q, this.x, this.z);
    this.vx =
      this.vz =
      this.cx =
      this.cz =
      this.vy =
      this.grace =
      this.buffer =
      this.jumps =
      this.lift =
      this.airborne =
        0;
    this.yaw = this.savedYaw ?? this.startYaw;
    this.heading = this.yaw + PI;
    this.stopCamera();
    this.safe = 1.1;
    this.emit("fall", this);
  }
  advance(dt, x = 0, z = 0) {
    this.lag += min(0.08, dt);
    while (this.lag >= step && !this.end) {
      this.lag -= step;
      this.tick(x, z);
    }
  }
  tick(x, z) {
    const dt = step;
    this.t += dt;
    this.landed += dt;
    this.safe = max(0, this.safe - dt);
    this.buffer = max(0, this.buffer - dt);
    this.grace = max(0, this.grace - dt);
    for (const o of this.dynamic) position(o, this.t);
    const f = this.floor;
    if (f) {
      if (f.moves) {
        this.x += f.X - f.oldX;
        this.z += f.Z - f.oldZ;
      }
      this.y = surface(f, this.x, this.z);
    }
    const gain = 1 - exp(-(this.centering ? 14 : 32) * dt),
      limit = (this.centering ? 9 : 15) * dt,
      change = clamp(this.turn * gain, -limit, limit);
    this.yaw += change;
    this.turn -= change;
    this.lift += (this.targetLift - this.lift) * gain;
    if (abs(this.turn) < 0.0002 && abs(this.targetLift - this.lift) < 0.001) {
      this.yaw += this.turn;
      this.lift = this.targetLift;
      this.stopCamera();
    }
    const len = hypot(x, z),
      active = len > 0.08,
      c = cos(this.yaw),
      s = sin(this.yaw),
      mx = x * c + z * s,
      mz = z * c - x * s;
    if (active) {
      const d = atan2(mx, mz) - this.heading;
      this.heading += atan2(sin(d), cos(d)) * 19 * dt;
    }
    const speed = active ? (8.15 * this.settings.speed) / 100 / max(1, len) : 0,
      dx = mx * speed - this.vx,
      dz = mz * speed - this.vz;
    const rate =
      f && !f.ice
        ? 1 - exp(-dt * (active ? 13 : 21))
        : min(
            1,
            (dt * (f ? (active ? 9 : 4.2) : active ? 29 : 36)) /
              max(0.001, hypot(dx, dz)),
          );
    this.vx += dx * rate;
    this.vz += dz * rate;
    if (hypot(this.vx, this.vz) < 0.01) this.vx = this.vz = 0;
    this.x += (this.vx + this.cx) * dt;
    this.z += (this.vz + this.cz) * dt;
    for (const o of this.tilesAt(this.x, this.z)) {
      if (
        o === f ||
        abs(this.x - o.X) > o.rx + 0.32 ||
        abs(this.z - o.Z) > o.rz + 0.32 ||
        this.y + 1.82 <= o.Y - o.depth + 0.001
      )
        continue;
      const h = surface(o, this.x, this.z);
      if (this.y >= h - 0.001) continue;
      const a = this.x - o.X,
        b = this.z - o.Z;
      let nx = 0,
        nz = 0,
        amount;
      if (o.round) {
        const r = hypot(a, b);
        amount = o.slope ? (h - this.y) / o.slope : o.rx + 0.32 - r;
        if (amount <= 0 || (o.slope && r >= o.rx)) continue;
        nx = r ? a / r : 1;
        nz = r ? b / r : 0;
      } else {
        const px = o.rx + 0.32 - abs(a),
          pz = o.rz + 0.32 - abs(b);
        if (px < pz) {
          nx = a < 0 ? -1 : 1;
          amount = px;
        } else {
          nz = b < 0 ? -1 : 1;
          amount = pz;
        }
      }
      this.x += nx * amount;
      this.z += nz * amount;
      const inward = min(0, nx * this.vx + nz * this.vz);
      this.vx -= nx * inward;
      this.vz -= nz * inward;
    }
    if (f?.slope) {
      const old = this.y;
      this.y = surface(f, this.x, this.z);
      for (const q of this.tilesAt(this.x, this.z))
        if (
          q !== f &&
          q.Y <= old &&
          q.Y >= this.y &&
          inside(q, this.x, this.z)
        ) {
          this.floor = q;
          this.y = q.Y;
        }
    }
    if (this.floor && !inside(this.floor, this.x, this.z)) {
      this.floor = null;
      this.grace = 0.115;
    }
    if (!this.floor) {
      if (!this.grace && !this.jumps) this.jumps = 1;
      const top = this.y;
      this.vy -= 12.5 * dt;
      this.y += this.vy * dt;
      let land,
        highest = -Infinity;
      for (const o of this.tilesAt(this.x, this.z)) {
        if (!inside(o, this.x, this.z, 0.32)) continue;
        const old = o.moves ? o.oldY : o.Y,
          under = o.Y - o.depth;
        if (
          this.vy > 0 &&
          top + 1.82 <= old - o.depth + 0.001 &&
          this.y + 1.82 >= under
        ) {
          this.y = under - 1.82;
          this.vy = 0;
        }
        const h = surface(o, this.x, this.z);
        if (
          this.vy <= 3.3 &&
          h > highest &&
          top >= (o.moves ? old : h) &&
          this.y <= h &&
          inside(o, this.x, this.z)
        ) {
          land = o;
          highest = h;
        }
      }
      if (land) {
        this.floor = land;
        this.y = highest;
        if (this.vy < -5) this.landed = 0;
        this.jumps = this.vy = this.cx = this.cz = 0;
        if (land.kind === "JUMPER") {
          this.jump();
          this.vy = 13;
          this.emit("jumper01", land);
        } else if (this.buffer) {
          this.buffer = 0;
          this.jump();
        }
      }
    }
    if (this.y < this.bottom) return this.fall();
    this.stride += hypot(this.vx, this.vz) * 3.7 * dt;
    this.airborne = this.floor ? 0 : this.airborne + dt;
    for (const o of this.pickupsAt(this.x, this.z)) {
      if (o.gone || abs(o.x - this.x) > 1.3 || abs(o.z - this.z) > 1.3)
        continue;
      const dist = hypot(this.x - o.x, this.z - o.z);
      if (o.kind === "BONUS" && dist < 1.3 && abs(o.y - this.y - 0.95) < 1.32) {
        o.gone = true;
        this.count++;
        this.emit("pickup", o);
      }
      if (o.kind === "EXTRALIFE" && dist < 1.2 && abs(o.y - this.y - 1) < 1.5) {
        o.gone = true;
        this.lives++;
        this.emit("extralife", o);
      }
      if (
        o.kind === "SAVEPOINT" &&
        this.floor &&
        this.flag !== o &&
        dist < 1.2 &&
        abs(o.y - this.y) < 1.5
      ) {
        this.flag = o;
        this.checkpoint = this.floor;
        this.savedYaw = this.yaw;
        this.emit("checkpoint", o);
      }
    }
    if (this.floor === this.exit) {
      this.end = "won";
      this.emit("win");
      return;
    }
    if (!this.safe)
      for (const o of this.enemies) {
        const a = abs(o.X - this.x),
          b = abs(o.Z - this.z),
          v = this.y - o.Y,
          r = o.radius,
          bird = o.model === "rabe_000";
        if (this.t > this.call && o.speed > 0 && a * a + b * b + v * v < 49) {
          this.call = this.t + 3.4;
          this.emit(bird ? "crow01" : o.jumpHeight ? "snow01" : "goblin01");
        }
        if (
          o.model === "platt_fire"
            ? max(a, b) < 1.39 && v < 1.32 && v > -1.65
            : v < r * (bird ? 0.42 : 1.28) &&
              v + 1.68 > (bird ? -r * 0.44 : 0) &&
              a * a + b * b < (r * 0.55 + 0.24) ** 2
        )
          return this.fall();
      }
  }
}
