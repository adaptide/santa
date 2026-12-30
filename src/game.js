import { setupMobile, localDelta } from "./mobile.js";
import { transformFrames } from "./motion.js";
import { Game } from "./physics.js";
import { drawGame } from "./scene.js";
const $ = (id) => document.getElementById(id),
  ctx = (el) => el.getContext("2d");
const { min, max, abs, cos, sin, PI, hypot } = Math;
const prefs = {
  speed: 75,
  height: 50,
  index: 0,
  music: true,
  audio: true,
  best: {},
};
try {
  Object.assign(prefs, JSON.parse(localStorage.getItem("santa2002.web.8")));
} catch {}
const graphics = $("graphics");
graphics.value = prefs.graphics;
if (!graphics.value) graphics.value = "high";
graphics.onchange = () => {
  prefs.graphics = graphics.value;
  scene.setGraphics(graphics.value);
  save();
};
function save() {
  try {
    localStorage.setItem("santa2002.web.8", JSON.stringify(prefs));
  } catch {}
}
const images = {},
  sounds = {},
  music = new Audio(),
  urls = {},
  font = {};
let db,
  bin,
  scene,
  game,
  mode = "load",
  choice = 0,
  total = 0,
  toExit = false,
  toastUntil = 0,
  guideAt = 0;
const keys = new Set();
const icons = {
  audio: "M3 9H7L12 5V19L7 15H3Z M16 8Q20 12 16 16 M19 5Q26 12 19 19",
  music: "M9 17V6L20 3V15 M9 17a3 3 0 1 0 0 .1 M20 15a3 3 0 1 0 0 .1",
  settings:
    "M3 6H7M11 6H21M3 12H13M17 12H21M3 18H6M10 18H21 M7 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M13 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0 M6 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
  center: "M12 3L4 21L12 16L20 21Z",
  full: "M4 9V4H9M15 4H20V9M4 15V20H9M15 20H20V15",
};
for (const [id, d] of Object.entries(icons))
  $(id).innerHTML = '<svg viewBox="0 0 24 24"><path d="' + d + '"/></svg>';
music.loop = true;
music.volume = 0.34;
function play(name) {
  const a = sounds[name];
  if (a && prefs.audio) {
    a.currentTime = 0;
    a.play().catch(() => {});
  }
}
function syncMusic() {
  if (music.src && prefs.music && !document.hidden && mode !== "paused")
    music.play().catch(() => {});
  else music.pause();
}
for (const name of ["audio", "music"]) {
  const b = $(name);
  b.classList.toggle("off", !prefs[name]);
  b.onclick = () => {
    prefs[name] = !prefs[name];
    b.classList.toggle("off", !prefs[name]);
    save();
    syncMusic();
    play("tap");
  };
}
function bitmap(id, value) {
  const el = $(id),
    str = String(value);
  if (el.dataset.text === str) return;
  el.dataset.text = str;
  el.setAttribute("aria-label", str);
  const chars = Array.from(str, (c) => font[c]);
  el.width = chars.reduce((n, g) => n + (g ? g[2] + 2 : 18), 0);
  el.height = 52;
  let x = 0;
  for (const g of chars) {
    if (g) ctx(el).drawImage(images.Retrobig_font00, ...g, x, 0, g[2], 52);
    x += g ? g[2] + 2 : 18;
  }
}
function note(text, delay = 1.5) {
  $("toast").textContent = text;
  toastUntil = game.t + delay;
}
function event(kind, o) {
  if (o) scene.burst(kind, o);
  play(kind);
  if (kind === "pickup") {
    guideAt = game.t + 0.85;
    if (game.count === game.gifts.length)
      note("Все подарки собраны! К выходу!");
  }
  if (kind === "checkpoint") note("★  Точка возврата");
  if (kind === "extralife") note("Ещё одна жизнь");
  if (kind === "fall") note("Возвращаемся на крышу");
}
function hud() {
  const g = game;
  bitmap("lives", g.lives);
  bitmap(
    "timer",
    Math.floor(g.remaining / 60) +
      ":" +
      String(g.remaining % 60).padStart(2, "0"),
  );
  bitmap("gifts", g.count + "/" + g.gifts.length);
  bitmap("level", "LEVEL " + (g.index + 1));
  bitmap("points", total);
  if (g.t > toastUntil && $("toast").textContent) $("toast").textContent = "";
  let best = Infinity,
    obj = g.exit;
  if (!toExit)
    for (const p of g.gifts)
      if (!p.gone) {
        const d = (p.x - g.x) ** 2 + (p.z - g.z) ** 2 + (p.y - g.y - 1) ** 2;
        if (
          d < best ||
          (d === best &&
            (p.z - obj.z) * cos(g.yaw) + (p.x - obj.x) * sin(g.yaw) < 0)
        ) {
          best = d;
          obj = p;
        }
      }
  const dx = obj.x - g.x,
    dz = obj.z - g.z;
  const angle = Math.atan2(
    dx * cos(g.yaw) - dz * sin(g.yaw),
    -dz * cos(g.yaw) - dx * sin(g.yaw),
  );
  const text =
    "↑↗→↘↓↙←↖"[(Math.round((angle * 4) / PI) + 8) % 8] +
    "  " +
    (obj === g.exit ? "Финиш" : "Подарок") +
    " " +
    Math.ceil(hypot(dx, dz)) +
    " м";
  if ($("guide").textContent !== text) $("guide").textContent = text;
  if ($("guide").hidden !== g.t < guideAt) $("guide").hidden = g.t < guideAt;
}
function choose(n) {
  choice = (n + db.levels.length) % db.levels.length;
  game = new Game(db.levels[choice], choice, prefs, event);
  scene.load(game);
  const best = prefs.best[choice];
  $("number").innerHTML =
    "УРОВЕНЬ " +
    (choice + 1) +
    " / 10<small>" +
    game.gifts.length +
    " " +
    (game.gifts.length % 10 === 1 && game.gifts.length % 100 !== 11
      ? "подарок"
      : "подарков") +
    (best ? " · ★ " + best : "") +
    "</small>";
}
let stick = null,
  drag = null,
  inputX = 0,
  inputZ = 0;
function neutral() {
  keys.clear();
  stick = drag = null;
  inputX = inputZ = 0;
  $("pad").lastElementChild.style.transform = "none";
  game?.stopCamera();
}
function show(next) {
  redraw = true;
  last = 0;
  lastHud = -1;
  neutral();
  mode = next;
  const front = ["menu", "settings", "help"].includes(mode);
  $("app").classList.toggle("front", front);
  $("menu").hidden = mode !== "menu";
  $("hud").hidden = mode !== "play";
  $("overlay").hidden = ["menu", "play"].includes(mode);
  $("full").hidden = !["menu", "play", "paused"].includes(mode);
  $("tune").hidden = !["paused", "settings"].includes(mode);
  const titles = {
    help: "Как играть",
    settings: "Настройки",
    paused: "Пауза",
    lost: "Попробуй снова",
    won: choice === 9 ? "Игра пройдена!" : "Уровень пройден!",
  };
  $("title").textContent = titles[mode] || "";
  $("resume").textContent =
    {
      paused: "Продолжить",
      won: choice === 9 ? "С первого уровня" : "Следующий уровень",
      lost: "Начать заново",
    }[mode] || "Играть";
  $("detail").textContent =
    mode === "help"
      ? "Собирай подарки и доберись до выхода. Флажок сохраняет точку возврата.\n\nБег — джойстик, WASD или стрелки. Прыжок — ↑ справа или пробел. Нажми дважды для двойного прыжка.\n\nПроведи пальцем или мышью для поворота камеры. Q и E — поворот, C — вид за спиной. Пауза — Esc."
      : game.end && ["won", "lost"].includes(mode)
        ? "Подарки   " +
          game.count +
          " / " +
          game.gifts.length +
          (mode === "won"
            ? "\nОчки   " + game.score + "   ·   Всего   " + total
            : "")
        : "";
  syncMusic();
}
function start(n = choice, reset = true) {
  if (["menu", "help", "settings"].includes(mode)) autoFull();
  if (reset) total = 0;
  if (n !== choice || !["menu", "help", "settings"].includes(mode)) choose(n);
  prefs.index = choice;
  save();
  toExit = false;
  guideAt = toastUntil = 0;
  $("toast").textContent = "";
  hud();
  show("play");
}
function pause() {
  if (mode === "play") show("paused");
}
$("pause").onclick = pause;
$("play").onclick = () => start();
$("resume").onclick = () => {
  if (mode === "paused") show("play");
  else if (mode === "won") start(choice + 1, choice === 9);
  else start();
};
$("home").onclick = () => {
  choose(choice);
  show("menu");
};
$("prev").onclick = () => {
  choose(choice - 1);
  play("tap");
};
$("next").onclick = () => {
  choose(choice + 1);
  play("tap");
};
$("help").onclick = () => show("help");
$("settings").onclick = () => show("settings");
$("center").onclick = () => game.center();
$("guide").onclick = () => {
  toExit = !toExit;
};
const autoFull = setupMobile($("app"), $("full"), neutral, pause);
const delta = (x, y) => localDelta(x, y, $("app").classList.contains("turned"));
for (const id of ["height", "speed"]) {
  const input = $(id);
  input.value = prefs[id];
  input.oninput = () => {
    prefs[id] = Number(input.value);
    $(id + "Value").textContent = input.value + "%";
    save();
  };
  input.oninput();
}
const pad = $("pad"),
  look = $("look");
function move(e) {
  if (stick !== e.pointerId) return;
  const r = pad.getBoundingClientRect(),
    [x, z] = delta(
      e.clientX - r.left - r.width / 2,
      e.clientY - r.top - r.height / 2,
    ),
    s = r.width * 0.316,
    n = hypot(x, z);
  inputX = n < s * 0.12 ? 0 : x / max(s, n);
  inputZ = n < s * 0.12 ? 0 : z / max(s, n);
  pad.lastElementChild.style.transform =
    "translate(" + inputX * s + "px," + inputZ * s + "px)";
}
pad.onpointerdown = (e) => {
  if (stick != null) return;
  stick = e.pointerId;
  pad.setPointerCapture(stick);
  move(e);
};
pad.onpointermove = move;
pad.onlostpointercapture =
  pad.onpointerup =
  pad.onpointercancel =
    (e) => {
      if (e.pointerId === stick) {
        stick = null;
        inputX = inputZ = 0;
        pad.lastElementChild.style.transform = "none";
      }
    };
look.onpointerdown = (e) => {
  if (!drag) {
    drag = e;
    look.setPointerCapture(e.pointerId);
  }
};
look.onpointermove = (e) => {
  if (drag?.pointerId === e.pointerId) {
    const [dx, dy] = delta(e.clientX - drag.clientX, e.clientY - drag.clientY);
    game.orbit((-dx * 2.35) / look.clientHeight, (dy * 6) / look.clientHeight);
    drag = e;
  }
};
look.onlostpointercapture =
  look.onpointerup =
  look.onpointercancel =
    (e) => {
      if (drag?.pointerId === e.pointerId) drag = null;
    };
$("jump").onpointerdown = (e) => {
  e.preventDefault();
  game.jump();
};
$("jump").onclick = (e) => {
  if (e.detail === 0) game.jump();
};
window.addEventListener("contextmenu", (e) => e.preventDefault());
window.addEventListener("keydown", (e) => {
  if (!$("fullHint").hidden) {
    if (e.code === "Escape") $("fullHint").hidden = true;
    return;
  }
  if (mode === "load") return;
  if (e.code === "Escape" || e.code === "KeyP") {
    if (!e.repeat) {
      if (mode === "paused") show("play");
      else if (mode === "play") pause();
      else if (["help", "settings"].includes(mode)) show("menu");
    }
    return;
  }
  if (mode === "menu" && ["ArrowRight", "ArrowLeft"].includes(e.code)) {
    choose(choice + (e.code === "ArrowRight" ? 1 : -1));
    return;
  }
  if (e.target === graphics) return;
  if (mode !== "play") {
    if (
      e.code === "Enter" &&
      !e.repeat &&
      document.activeElement.tagName !== "BUTTON"
    ) {
      e.preventDefault();
      if (mode === "menu") start();
      else $("resume").click();
    }
    return;
  }
  e.preventDefault();
  keys.add(e.code);
  if (e.code === "Space" && !e.repeat) game.jump();
  if (e.code === "KeyC" && !e.repeat) game.center();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", pause);
document.addEventListener("visibilitychange", () => {
  if (document.hidden) pause();
  syncMusic();
});
const held = (...codes) => Number(codes.some((c) => keys.has(c)));
let last = 0,
  lastHud = -1,
  redraw = true,
  contextLost = false;
$("world").addEventListener("webglcontextlost", (e) => {
  e.preventDefault();
  contextLost = true;
  pause();
  $("status").textContent = "Восстанавливаем графику…";
  $("load").hidden = false;
});
$("world").addEventListener("webglcontextrestored", () => {
  contextLost = false;
  redraw = true;
  last = 0;
  $("load").hidden = true;
});

function frame(now) {
  requestAnimationFrame(frame);
  if (document.hidden || contextLost) {
    last = 0;
    return;
  }
  const playing = mode === "play",
    menu = mode === "menu";
  const ms = last ? now - last : 0;
  if (!redraw && !scene.dirty) {
    if (!playing && !menu) return;
    if (last && ms < (playing ? 14 : 31)) return;
  }
  if (playing && !redraw && last) scene.adapt(ms);
  const dt = min(0.08, ms / 1000);
  redraw = false;
  last = now;
  if (mode === "play") {
    const dir = held("KeyQ") - held("KeyE");
    if (dir) game.orbit(dir * dt * 2.3, 0);
    game.advance(
      dt,
      inputX + held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft"),
      inputZ + held("KeyS", "ArrowDown") - held("KeyW", "ArrowUp"),
    );
    if (lastHud < 0 || now - lastHud >= 65) {
      hud();
      lastHud = now;
    }
    if (game.end) {
      if (game.end === "won") {
        total += game.score;
        prefs.best[choice] = max(game.score, prefs.best[choice] || 0);
        save();
      }
      show(game.end);
    }
  }
  scene.draw(dt, menu || mode === "help" || mode === "settings");
}
let done = 0;
async function load(f) {
  const compressed = /\.(bin|txt|json|wav)$/.test(f);
  let blob;
  let unpack = compressed;
  if (window.PACK) {
    const encoded = window.PACK[f];
    if (Uint8Array.fromBase64)
      blob = new Blob([Uint8Array.fromBase64(encoded)]);
    else {
      const str = atob(encoded);
      const bytes = new Uint8Array(str.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = str.charCodeAt(i);
      blob = new Blob([bytes]);
    }
    delete window.PACK[f];
  } else {
    const path =
      "assets/" +
      (f === "Retro.bin" ? "Retro.delta.bin" : f) +
      (compressed ? ".pack" : "");
    const response = await fetch(path);
    if (!response.ok) throw Error(f + " " + response.status);
    if (compressed && response.body) {
      const unpacked = new Response(
        response.body.pipeThrough(new DecompressionStream("gzip")),
      );
      if (f === "Retro.bin") {
        bin = await unpacked.arrayBuffer();
        progress();
        return;
      }
      blob = await unpacked.blob();
      unpack = false;
    } else blob = await response.blob();
  }
  if (unpack)
    blob = await new Response(
      blob.stream().pipeThrough(new DecompressionStream("gzip")),
    ).blob();
  if (f.endsWith(".json")) db = JSON.parse(await blob.text());
  else if (f.endsWith(".bin")) bin = await blob.arrayBuffer();
  else if (f.endsWith(".txt")) {
    for (const line of (await blob.text()).split("\n")) {
      const row = line.trim().split(/\s+/);
      if (row[0] !== "Char" || row[1] !== "0") continue;
      const [x, y, r, b] = row.slice(3, 7).map((n) => Math.round(n * 512));
      font[String.fromCharCode(+row[2])] = [x, y, r - x, b - y];
    }
  } else {
    const ext = f.split(".").pop(),
      name = f.split(".")[0];
    const url = (urls[name] = URL.createObjectURL(
      blob.slice(
        0,
        blob.size,
        ext === "png" ? "image/png" : ext === "m4a" ? "audio/mp4" : "audio/wav",
      ),
    ));
    if (ext === "png") {
      const img = (images[name] = new Image());
      img.src = url;
      await img.decode();
    }
    if (ext === "wav") sounds[name.slice(5)] = new Audio(url);
    if (ext === "m4a") music.src = url;
  }
  if (!isAudio(f)) progress();
}
const isAudio = (f) => /\.(m4a|wav)$/.test(f);
const core = FILES.filter((f) => !isAudio(f));
function progress() {
  document.querySelector("progress").value = (++done / core.length) * 100;
}
async function boot() {
  if (!window.DecompressionStream)
    throw Error("Обнови браузер для запуска игры");
  await Promise.all(core.map(load));
  transformFrames(new Uint8Array(bin), db.models);
  $("app").style.setProperty("--sky", "url(" + urls.Retrohimmel + ")");
  $("doll").src = urls.RetroLifeIcon;
  ctx($("logo")).drawImage(images.Retrosc, 0, 93, 458, 163, 0, 0, 458, 163);
  ctx($("box")).drawImage(images.Retrogui2, 21, 81, 39, 41, 0, 0, 39, 41);
  scene = drawGame(
    $("world"),
    $("snow"),
    db.models,
    bin,
    images,
    graphics.value,
  );
  choose(prefs.index);
  show("menu");
  $("load").hidden = true;
  requestAnimationFrame(frame);
  // Audio is not on the critical path to the first playable frame.
  if (!window.PACK) {
    music.preload = "none";
    music.src = "assets/Retro.m4a";
  } else {
    // Let the first playable frame appear before decoding the embedded track.
    await new Promise((resolve) => setTimeout(resolve, 50));
    await load("Retro.m4a");
    if (mode === "play") syncMusic();
  }
  const queue = FILES.filter((f) => f.endsWith(".wav"));
  async function worker() {
    while (queue.length) {
      const file = queue.shift();
      try {
        await load(file);
      } catch (error) {
        console.warn(file, error);
      }
    }
  }
  await Promise.all([worker(), worker()]);
}
boot().catch((e) => {
  $("status").textContent = "Не удалось загрузить игру. " + e.message;
  document.querySelector("progress").hidden = true;
  console.error(e);
});
