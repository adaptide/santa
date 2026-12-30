// npm run build          -> dist/ (static site, ready to deploy)
// npm run build:offline  -> Santa2002-Offline.html (single file, no server needed)
import { build } from "esbuild";
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readFileSync as read,
  readdirSync,
  rmSync,
  writeFileSync as write,
} from "node:fs";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";
import { transformFrames } from "./src/motion.js";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const offline = process.argv.includes("--offline");

const files = readdirSync("assets")
  .filter((f) => /^Retro.*\.(bin|json|txt|wav|m4a|png)$/.test(f))
  .sort();
const models = JSON.parse(read("assets/Retro.json", "utf8")).models;
// Game data and sounds are gzipped here and unpacked by the game itself.
const isPacked = (f) => /\.(bin|json|txt|wav)$/.test(f);
function encode(f) {
  const raw = read("assets/" + f);
  if (f === "Retro.bin") transformFrames(raw, models);
  return isPacked(f) ? gzipSync(raw, { level: 9 }) : raw;
}
// Must match the paths requested by load() in src/game.js.
const outputName = (f) =>
  (f === "Retro.bin" ? "Retro.delta.bin" : f) + (isPacked(f) ? ".pack" : "");

const font = (subset) =>
  "data:font/woff2;base64," +
  read(
    `node_modules/@fontsource/russo-one/files/russo-one-${subset}-400-normal.woff2`,
    "base64",
  );
const css = read("src/style.css", "utf8")
  .replace(/FONTLAT/g, () => font("latin"))
  .replace(/FONTCYR/g, () => font("cyrillic"));
const html = read("src/index.html", "utf8").replace("/*STYLE*/", () => css);

const code = (
  await build({
    entryPoints: ["src/game.js"],
    bundle: true,
    write: false,
    minify: true,
    format: "iife",
    target: "es2020",
    define: { FILES: JSON.stringify(files) },
  })
).outputFiles[0].text;

const license = ["three", "@fontsource/russo-one"]
  .map((n) => read(`node_modules/${n}/LICENSE`, "utf8"))
  .join("\n");

if (offline) {
  const pack = Object.fromEntries(
    files.map((f) => [f, encode(f).toString("base64")]),
  );
  write(
    "Santa2002-Offline.html",
    html.replace(
      "/*CODE*/",
      () => "window.PACK=" + JSON.stringify(pack) + ";" + code,
    ) +
      "\n<!--" +
      license +
      "-->",
  );
  console.log("Built Santa2002-Offline.html");
} else {
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("dist/assets", { recursive: true });
  for (const f of files) write("dist/assets/" + outputName(f), encode(f));
  // The content hash makes browsers fetch the new script after each deploy.
  const version = createHash("sha256").update(code).digest("hex").slice(0, 10);
  write("dist/game.js", code);
  write("dist/LICENSES.txt", license);
  write(
    "dist/index.html",
    html.replace(
      "<script>/*CODE*/</script>",
      () => `<script src="game.js?v=${version}"></script>`,
    ),
  );
  console.log(`Built dist/ with ${files.length} assets`);
}
