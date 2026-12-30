import { resolution } from "./quality.js";
import * as T from "three";
const { PI, sin, cos, hypot, abs, min, max, exp } = Math;
const vec = () => new T.Vector3();
export function drawGame(canvas, overlay, models, bin, images, preset) {
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "default",
    stencil: false,
  });
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.08, 85);
  const ctx = overlay.getContext("2d"),
    materials = {},
    cache = new Map(),
    world = new T.Group();
  scene.add(world);
  scene.fog = new T.Fog(0x020310, 28, 60);
  scene.add(new T.HemisphereLight(0xfff8fe, 0x9695d4, 1.55));
  for (const [x, y, z, col, power] of [
    [6, 7, 3, 0xffe0c2, 1.58],
    [-5, 6, -5, 0x99b9ff, 1.18],
  ]) {
    const light = new T.DirectionalLight(col, power);
    light.position.set(x, y, z);
    scene.add(light);
  }
  const filtering = min(4, renderer.capabilities.getMaxAnisotropy());
  function parts(id) {
    if (cache.has(id)) return cache.get(id);
    const result = models[id].map((p) => {
      const geo = new T.BufferGeometry();
      const buffer = new T.InterleavedBuffer(
        new Float32Array(bin, p.offset, p.vertices * 8),
        8,
      );
      for (const [name, n, offset] of [
        ["position", 3, 0],
        ["normal", 3, 3],
        ["uv", 2, 6],
      ])
        geo.setAttribute(
          name,
          new T.InterleavedBufferAttribute(buffer, n, offset),
        );
      geo.setIndex(
        new T.BufferAttribute(
          new Uint32Array(bin, p.offset + p.vertices * 32, p.indices),
          1,
        ),
      );
      if (!materials[p.texture]) {
        const map = new T.Texture(images[p.texture]);
        map.anisotropy = filtering;
        map.flipY = false;
        map.wrapS = map.wrapT = T.RepeatWrapping;
        map.colorSpace = T.SRGBColorSpace;
        map.needsUpdate = true;
        materials[p.texture] = new T.MeshLambertMaterial({
          map,
          side: T.DoubleSide,
          alphaTest: 0.4,
        });
      }
      return { geo, material: materials[p.texture] };
    });
    cache.set(id, result);
    return result;
  }
  function make(name) {
    const list = parts(name).map(
      ({ geo, material }) => new T.Mesh(geo, material),
    );
    if (list.length === 1) return list[0];
    const group = new T.Group();
    group.add(...list);
    return group;
  }
  const santa = make("weihnachtsman_000_5_0");
  santa.scale.setScalar(0.0155);
  scene.add(santa);
  const mask = document.createElement("canvas");
  mask.width = mask.height = 64;
  const brush = mask.getContext("2d");
  const fade = brush.createRadialGradient(32, 32, 0, 32, 32, 32);
  fade.addColorStop(0, "#fff");
  fade.addColorStop(0.55, "#fffb");
  fade.addColorStop(1, "#fff0");
  brush.fillStyle = fade;
  brush.fillRect(0, 0, 64, 64);
  const shadow = new T.Mesh(
    new T.CircleGeometry(1, 24),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(mask),
      color: 0x130c26,
      opacity: 0.47,
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -PI / 2;
  shadow.scale.set(0.88, 0.65, 1);
  scene.add(shadow);
  let w = 1,
    h = 1,
    g,
    rise = 0,
    down = 0,
    clock = 0;
  // Lower the number of shaded pixels before reducing particles. Hysteresis
  // avoids repeated framebuffer changes on browsers locked to 30 Hz.
  let quality = 0,
    dirty = true,
    elapsed = 0,
    samples = 0,
    healthy = 0,
    slow = 0;
  let steps;
  function setGraphics(value) {
    preset = value;
    quality = elapsed = samples = healthy = slow = 0;
    resize();
  }
  function resize() {
    const ratio = max(1, canvas.clientWidth) / max(1, canvas.clientHeight);
    const size = resolution(
      canvas.clientWidth,
      canvas.clientHeight,
      devicePixelRatio,
      preset,
      quality,
    );
    const { wide, high } = size;
    ({ w, h, steps } = size);
    if (overlay.width !== w || overlay.height !== h) {
      overlay.width = w;
      overlay.height = h;
    }
    if (canvas.width !== wide || canvas.height !== high)
      renderer.setSize(wide, high, false);
    camera.aspect = ratio;
    camera.updateProjectionMatrix();
    dirty = true;
  }
  function adapt(ms) {
    if (ms <= 0 || ms > 200) return;
    elapsed += ms;
    samples++;
    if (elapsed < 1200) return;
    const avg = elapsed / samples;
    samples = elapsed = 0;
    slow = avg > 24 ? slow + 1 : 0;
    healthy = avg < 18 ? healthy + 1 : 0;
    if ((slow >= 2 && quality < steps) || (healthy >= 6 && quality > 0)) {
      quality += slow >= 2 ? 1 : -1;
      slow = healthy = 0;
      resize();
    }
  }
  resize();
  window.addEventListener("resize", resize);
  new ResizeObserver(resize).observe(canvas);
  canvas.addEventListener("webglcontextrestored", resize);
  const bursts = [],
    emitters = [],
    ray = new T.Ray(),
    target = vec(),
    projected = vec(),
    hit = vec();
  // Repeated scenery shares instanced draws. Only the visible transforms are
  // submitted. Animated meshes keep independent poses and geometry.
  const batches = [],
    frustum = new T.Frustum(),
    vp = new T.Matrix4();
  const dummy = new T.Object3D(),
    bounds = new Map(),
    nearby = [];
  let lastX = Infinity,
    lastZ = Infinity;
  function modelBounds(id) {
    if (!bounds.has(id)) {
      const box = new T.Box3();
      for (const { geo } of parts(id)) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        box.union(geo.boundingBox);
      }
      bounds.set(id, box);
    }
    return bounds.get(id);
  }
  function load(game) {
    g = game;
    for (const mesh of batches) mesh.dispose();
    batches.length = nearby.length = bursts.length = emitters.length = 0;
    lastX = lastZ = Infinity;
    world.clear();
    rise = down = 0;
    dirty = true;
    const templates = new Map();
    for (const o of g.items) {
      o.animated = o.kind.endsWith("ENEMY") && o.model.endsWith("_000");
      o.rotates = o.kind === "BONUS" || o.kind === "EXTRALIFE";
      o.dynamic = !!(o.moves || o.patrol || o.jumpHeight);
      o.angleRad = ((o.angle - o.turn) * PI) / 180;
      const id =
        o.kind === "SAVEPOINT"
          ? "waypoint_000_0_0"
          : o.animated
            ? o.model + (o.jumpHeight ? "_2_0" : "_0_0")
            : o.model;
      if (o.animated || o.kind === "SAVEPOINT" || o.dynamic) {
        const n = (o.node = make(id));
        n.position.set(o.X, o.Y, o.Z);
        n.rotation.y = o.angleRad;
        n.scale.setScalar(o.scale);
        world.add(n);
        continue;
      }
      dummy.position.set(o.X, o.Y, o.Z);
      dummy.rotation.y = o.angleRad;
      dummy.scale.setScalar(o.scale);
      dummy.updateMatrix();
      o.matrix = dummy.matrix.clone();
      const box = modelBounds(id).clone().applyMatrix4(o.matrix);
      o.bounds = box.getBoundingSphere(new T.Sphere());
      if (o.rotates) o.bounds.radius += 0.35;
      if (o.kind === "DECO" || o.kind === "RECTFORM")
        o.box = box.expandByScalar(0.18);
      if (!templates.has(id)) templates.set(id, []);
      templates.get(id).push(o);
    }
    for (const [id, objects] of templates) {
      const group = parts(id).map(({ geo, material }) => {
        const batch = new T.InstancedMesh(geo, material, objects.length);
        batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
        batch.frustumCulled = false;
        batch.matrixAutoUpdate = false;
        world.add(batch);
        batches.push(batch);
        return batch;
      });
      for (const o of objects) o.group = group;
    }
  }
  function burst(kind, o) {
    if (!o) return;
    bursts.push({
      kind,
      t: g.t,
      x: o.x,
      y: o.y + (kind === "fall" ? 1 : 0),
      z: o.z,
    });
    if (bursts.length > 6) bursts.shift();
  }
  function sprite(cell, x, y, z, size, alpha, tint = "") {
    if (size <= 0 || alpha <= 0.01) return;
    projected.set(x, y, z).project(camera);
    if (
      abs(projected.x) > 1.4 ||
      abs(projected.y) > 1.5 ||
      abs(projected.z) > 1 ||
      projected.z < 0.91
    )
      return;
    const depth =
      camera.projectionMatrix.elements[14] /
      (projected.z + camera.projectionMatrix.elements[10]);
    const r = (size * h * camera.projectionMatrix.elements[5]) / (2 * depth);
    const px = ((projected.x + 1) * w) / 2,
      py = ((1 - projected.y) * h) / 2;
    ctx.globalAlpha = min(1, alpha);
    ctx.drawImage(
      tint ? colored[tint + cell] : images.Retroeffects,
      tint ? 0 : (cell % 8) * 64,
      tint ? 0 : Math.floor(cell / 8) * 64,
      64,
      64,
      px - r / 2,
      py - r / 2,
      r,
      r,
    );
  }
  const colored = {};
  for (const [name, col, cells] of [
    ["gold", "#ffce32", [13, 14, 15, 19]],
    ["hot", "#ff6512", [0, 1, 2]],
    ["pink", "#ff9999", [0, 1, 2]],
    ["ice", "#aadaff", [0, 1, 2, 19]],
  ]) {
    for (const i of cells) {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const p = c.getContext("2d");
      p.drawImage(
        images.Retroeffects,
        (i % 8) * 64,
        Math.floor(i / 8) * 64,
        64,
        64,
        0,
        0,
        64,
        64,
      );
      p.globalCompositeOperation = "source-in";
      p.fillStyle = col;
      p.fillRect(0, 0, 64, 64);
      colored[name + i] = c;
    }
  }
  function fx(t) {
    ctx.clearRect(0, 0, w, h);
    for (const o of emitters) {
      const { X: x, Y: y, Z: z } = o;
      if (o.kind === "BONUS" || o.kind === "EXIT" || o.kind === "SAVEPOINT") {
        for (let i = 0; i < (o.kind === "BONUS" ? 3 : 6); i++) {
          const phase = t + abs(x + z) + i * 0.37,
            u = phase % 1,
            a = Math.floor(phase) * 2.33 + i * 2;
          sprite(
            14,
            x + cos(a) * 0.66,
            y + u - 0.32,
            z + sin(a) * 0.66,
            0.61 * sin(u * PI),
            1,
          );
        }
      } else if (o.model === "kamin" || o.model === "hill02") {
        const volcano = o.model === "hill02";
        for (let i = 0; i < 10; i++) {
          const u = (t / (volcano ? 4 : 3) + i / 10 + abs(x * 0.13)) % 1;
          sprite(
            i % 3,
            x + u * u * 2.2,
            y + (volcano ? 13.7 * o.scale : 0) + u * (volcano ? 7 : 4.5),
            z + 0.15 * cos(i + t),
            1 + u * (volcano ? 4 : 2),
            min(1, u * 15, (1 - u) * 10) * 0.75,
            volcano ? "pink" : "",
          );
        }
      } else if (o.kind === "JUMPER" || o.model === "platt_fire") {
        const fire = o.model === "platt_fire";
        for (let i = 0; i < 9; i++) {
          const u = (t / (fire ? 0.6 : 0.3) + i / 9) % 1;
          sprite(
            i % 3,
            x + sin(i * 4) * (fire ? 0.6 : 0.22),
            y + 0.14 + u * u * (fire ? 1.35 : 2.25),
            z,
            fire ? 1 + 1.5 * u : 1.5 + 0.4 * u,
            min(1, u * 5, (1 - u) * 3) * 0.76,
            fire ? "hot" : "ice",
          );
        }
      }
    }
    for (let j = bursts.length - 1; j >= 0; j--) {
      const { x, y, z, kind, t: start } = bursts[j],
        age = t - start;
      if (age > 2) {
        bursts.splice(j, 1);
        continue;
      }
      if (kind === "jumper01") {
        for (let i = 0; i < 12; i++) {
          const a = age - i * 0.02;
          if (a >= 0 && a < 0.45)
            sprite(
              i % 3,
              x + 0.35 * sin(i * 3.8),
              y + 8 * a,
              z,
              1.5 + a,
              1 - a / 0.45,
              "ice",
            );
        }
        continue;
      }
      const hurt = kind === "fall";
      const gift = kind === "pickup";
      sprite(19, x, y, z, 2.6 + age * 3, 1 - age * 2.5, hurt ? "ice" : "gold");
      if (!hurt && age < 0.82)
        sprite(
          13,
          x,
          y + 1.45 + age * 1.8,
          z,
          (gift ? 0.5 : 1) * (0.85 + 0.28 * sin(age * 3.8)),
          (0.82 - age) * 4,
          "gold",
        );
      for (let i = 0; i < 16; i++) {
        const a = age - i * 0.01;
        if (a <= 0) continue;
        const angle = i * 2.4,
          r = (0.7 + 0.42 * (i % 3)) * min(1, a * 3.5);
        sprite(
          hurt ? 19 : kind === "extralife" ? 13 : 14 + (i % 2),
          x + cos(angle) * r,
          y + 0.38 + a * (1.1 + (i % 5) * 0.56) - a * a,
          z + sin(angle) * r,
          (gift ? 0.7 : 1) *
            (0.6 + a * 0.2) *
            (0.68 + 0.32 * sin(a * 13 + angle)),
          min(1, a * 10) * (1 - a / 2),
          hurt ? "ice" : i % 2 ? "gold" : "",
        );
      }
    }
    for (let i = 0; i < (quality >= 2 ? 70 : 112); i++) {
      const near = i % 13 === 0,
        u =
          (clock / (near ? 3.7 : 5 + ((i * 17) % 43) / 10) + (i * 47) / 113) %
          1;
      const r = ((near ? 28 : 8 + ((i * 7) % 11)) * h) / 390,
        x =
          (((i * 73) % 113) / 113) * (w + 80) -
          20 +
          ((sin(i + u * 8) * 13 - 44 * u) * h) / 390,
        y = (h + 2 * r) * u - r;
      ctx.globalAlpha = near ? 0.78 : 0.5 + ((i * 23) % 42) / 100;
      ctx.drawImage(
        images.Retroeffects,
        192,
        128,
        64,
        64,
        x - r / 2,
        y - r / 2,
        r,
        r,
      );
      if (near) {
        ctx.globalAlpha = 0.52;
        ctx.drawImage(
          images.Retroeffects,
          128,
          64,
          64,
          64,
          x - r * 0.28,
          y - r * 0.28,
          r * 0.56,
          r * 0.56,
        );
      }
    }
    ctx.globalAlpha = 1;
  }
  function draw(dt, menu) {
    dirty = false;
    clock += dt;
    const t = menu ? clock : g.t;
    const speed = hypot(g.vx, g.vz),
      clip = menu
        ? 5
        : !g.floor
          ? g.vy > 0
            ? 2
            : 3
          : g.landed < 0.14
            ? 4
            : speed > 0.45
              ? 0
              : 5;
    const phase =
      clip === 0
        ? g.stride
        : clip === 5
          ? t * 20
          : clip === 4
            ? g.landed * 34
            : g.airborne * 17;
    santa.geometry = parts(
      "weihnachtsman_000_" +
        clip +
        "_" +
        (Math.floor(phase) % [12, 0, 7, 7, 5, 54][clip]),
    )[0].geo;
    santa.position.set(g.x, g.y + 0.015, g.z);
    santa.rotation.y = menu ? 0.3 : g.heading;
    santa.visible = menu || !g.safe || Math.floor(t * 9) % 2 === 0;
    shadow.visible = !!g.floor;
    shadow.position.set(g.x, g.y + 0.04, g.z);
    if (menu) {
      const portrait = w <= h;
      camera.position.set(portrait ? 1.1 : 1.8, 1.38, portrait ? 4.9 : 3.72);
      camera.lookAt(portrait ? 0 : 1.22, portrait ? 2.01 : 1.04, 0);
    } else {
      if (abs(rise - g.y) > 6 || g.safe >= 1.06) rise = g.y;
      rise +=
        (g.y - rise) * (1 - exp(-dt * (g.floor ? 11 : g.vy > 0 ? 3.8 : 6.5)));
      rise = max(g.y - 1.4, min(g.y + 1.3, rise));
      down += (max(0, min(1, (-g.vy - 3) / 10)) - down) * (1 - exp(-dt * 6));
      const d = 6.8 - g.lift * 0.38;
      camera.position.set(
        g.x + sin(g.yaw) * d,
        rise + 3.65 + g.lift + down * 0.8,
        g.z + cos(g.yaw) * d,
      );
      camera.rotation.set(
        -Math.atan2(2.92 + g.lift + down * 1.45, d + 1.65),
        g.yaw,
        0,
        "YXZ",
      );
    }
    camera.updateMatrixWorld();
    target.copy(santa.position);
    target.y += 1.1;
    ray.origin.copy(target);
    ray.direction.subVectors(camera.position, target);
    const rayLen = ray.direction.lengthSq();
    ray.direction.normalize();
    emitters.length = 0;
    vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(vp);
    for (const batch of batches) batch.count = 0;
    if ((g.x - lastX) ** 2 + (g.z - lastZ) ** 2 >= 16) {
      lastX = g.x;
      lastZ = g.z;
      nearby.length = 0;
      for (const o of g.items) {
        if (o.dynamic || (g.x - o.X) ** 2 + (g.z - o.Z) ** 2 < 64 * 64)
          nearby.push(o);
        else if (o.node) o.node.visible = false;
      }
    }
    for (const o of nearby) {
      const n = o.node,
        d = (g.x - o.X) ** 2 + (g.z - o.Z) ** 2;
      if (n) n.visible = !o.gone && d < 3600;
      if (o.gone || d >= 3600) continue;
      if (o.group) {
        const smoke = o.model === "hill02" || o.model === "kamin";
        const visible = frustum.intersectsSphere(o.bounds);
        if (!visible && !smoke) continue;
        if (
          o.box &&
          d < 225 &&
          (o.kind === "DECO" || o.y > g.y + 0.6) &&
          ray.intersectBox(o.box, hit) &&
          hit.distanceToSquared(target) < rayLen
        )
          continue;
        if (visible) {
          if (o.rotates) {
            dummy.position.set(o.x, o.y + 0.09 * sin(t * 3 + o.x), o.z);
            dummy.scale.setScalar(o.scale);
            dummy.rotation.y = t * 2;
            dummy.updateMatrix();
            o.matrix.copy(dummy.matrix);
          }
          for (const batch of o.group)
            batch.setMatrixAt(batch.count++, o.matrix);
        }
      } else if (o.dynamic) n.position.set(o.X, o.Y, o.Z);
      if (o.kind === "SAVEPOINT") {
        n.geometry = parts(
          "waypoint_000_0_" + (Math.floor(t * 24) % 61),
        )[0].geo;
        n.scale.setScalar(o.scale * (o === g.flag ? 1.25 : 1));
      }
      if (o.animated) {
        const count = o.jumpHeight ? 27 : o.model === "rabe_000" ? 10 : 20;
        n.geometry = parts(
          o.model +
            (o.jumpHeight ? "_2_" : "_0_") +
            (Math.floor(o.phase ?? t * 24) % count),
        )[0].geo;
        if (o.facing != null) {
          const a = o.facing - n.rotation.y;
          n.rotation.y += Math.atan2(sin(a), cos(a)) * min(1, dt * 16);
        }
      }
      if (
        !menu &&
        d < (o.model === "kamin" || o.model === "hill02" ? 1600 : 400)
      )
        emitters.push(o);
    }
    for (const mesh of batches) {
      mesh.visible = mesh.count > 0;
      if (mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    fx(t);
  }
  return {
    draw,
    load,
    burst,
    adapt,
    setGraphics,
    get dirty() {
      return dirty;
    },
  };
}
