// Local preview of dist/. Set PORT to use another port.
import { context } from "esbuild";
import { fileURLToPath } from "node:url";

const ctx = await context({});
const { port } = await ctx.serve({
  servedir: fileURLToPath(new URL("dist", import.meta.url)),
  host: "127.0.0.1",
  port: Number(process.env.PORT) || 8080,
});
console.log(`http://127.0.0.1:${port}/  (Ctrl+C to stop)`);
