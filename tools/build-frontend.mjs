import { readFileSync, rmSync } from "node:fs";
import { build } from "esbuild";

const outdir = "custom_components/home_mascotte/www";
const { version } = JSON.parse(readFileSync("custom_components/home_mascotte/manifest.json"));
rmSync(outdir, { recursive: true, force: true });
await build({
  entryPoints: ["frontend/src/home-mascotte.js", "frontend/src/recorder.js"],
  outdir,
  bundle: true,
  define: { VERSION: JSON.stringify(version) },
  splitting: true,
  format: "esm",
  minify: true,
  target: "es2022",
  chunkNames: "[name]-[hash]",
  legalComments: "linked",
  logLevel: "info",
});
