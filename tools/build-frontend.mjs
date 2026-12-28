import { rmSync } from "node:fs";
import { build } from "esbuild";

const outdir = "custom_components/home_mascotte/www";
rmSync(outdir, { recursive: true, force: true });
await build({
  entryPoints: ["frontend/src/home-mascotte.js"],
  outdir,
  bundle: true,
  splitting: true,
  format: "esm",
  minify: true,
  target: "es2022",
  chunkNames: "[name]-[hash]",
  legalComments: "linked",
  logLevel: "info",
});
