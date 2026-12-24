import { cpSync, readFileSync, writeFileSync } from "node:fs";
cpSync("public", "dist", { recursive: true });
for (const [source, target] of [
  ["three/build/three.module.js", "three/three.module.js"],
  ["three/build/three.core.js", "three/three.core.js"],
  ["lucide/dist/umd/lucide.min.js", "icons/lucide.min.js"],
  ["@mediapipe/tasks-vision/vision_bundle.mjs", "vision/vision_bundle.mjs"],
  ["@mediapipe/tasks-vision/wasm", "vision/wasm"],
  [
    "@beautinique/frontend-tryon-assets/models/hand_landmarker.task",
    "hand.task",
  ],
])
  cpSync("node_modules/" + source, "dist/" + target, { recursive: true });
const file = "dist/index.html";
const origin = new URL(process.env.SUPABASE_URL).origin;
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(origin))
  throw Error("Check SUPABASE_URL");
writeFileSync(
  file,
  readFileSync(file, "utf8")
    .replace("connect-src 'self' blob:", "connect-src 'self' blob: " + origin)
    .replace("<html lang", "<html data-cloud lang"),
);
