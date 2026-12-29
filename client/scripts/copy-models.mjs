// Puts the background-removal model and its engine where the app can serve them itself.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/mediapipe";
mkdirSync(out, { recursive: true });
for (const [from, to] of [
  ["node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.js", "vision_wasm_internal.js"],
  ["node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.wasm", "vision_wasm_internal.wasm"],
  ["models/person.tflite", "person.tflite"],
]) copyFileSync(from, `${out}/${to}`);
