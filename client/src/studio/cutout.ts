// Replaces the background of a portrait with white. The model runs on the phone; the photo goes nowhere.
import type { ImageSegmenter } from "@mediapipe/tasks-vision";
import { canvas } from "./sheets";

let loading: Promise<ImageSegmenter> | undefined;

function segmenter() {
  loading ??= (async () => {
    const { ImageSegmenter } = await import("@mediapipe/tasks-vision");
    return ImageSegmenter.createFromOptions(
      { wasmLoaderPath: "/mediapipe/vision_wasm_internal.js", wasmBinaryPath: "/mediapipe/vision_wasm_internal.wasm" },
      { baseOptions: { modelAssetPath: "/mediapipe/person.tflite" }, runningMode: "IMAGE", outputConfidenceMasks: true, outputCategoryMask: false },
    );
  })().catch((e) => { loading = undefined; throw e; });
  return loading;
}

/** Average of each pixel's neighbourhood, in one pass per direction. */
function blur(src: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  const pass = (from: Float32Array, to: Float32Array, lines: number, length: number, line: number, step: number) => {
    for (let l = 0; l < lines; l++) {
      const at = (i: number) => from[l * line + Math.max(0, Math.min(length - 1, i)) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += at(i);
      for (let i = 0; i < length; i++) { to[l * line + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); }
    }
  };
  pass(src, tmp, h, w, w, 1);
  pass(tmp, out, w, h, 1, w);
  return out;
}

/**
 * The model's outline is coarse. A "guided filter" snaps it to the edges seen in the photo,
 * which keeps hair and shoulders much cleaner.
 */
function refine(mask: Float32Array, guide: Float32Array, w: number, h: number) {
  const r = Math.max(4, Math.round(Math.max(w, h) / 100));
  const mul = (a: Float32Array, b: Float32Array) => a.map((v, i) => v * b[i]);
  const mg = blur(guide, w, h, r), mm = blur(mask, w, h, r);
  const gg = blur(mul(guide, guide), w, h, r), gm = blur(mul(guide, mask), w, h, r);
  const a = gm.map((v, i) => (v - mg[i] * mm[i]) / (gg[i] - mg[i] * mg[i] + 0.001));
  const b = mm.map((v, i) => v - a[i] * mg[i]);
  const ma = blur(a, w, h, r), mb = blur(b, w, h, r);
  return guide.map((v, i) => ma[i] * v + mb[i]);
}

/** Returns a copy of the photo on white, or null when no person is found. */
export async function whiteBackground(photo: HTMLCanvasElement) {
  const model = await segmenter();
  const result = model.segment(photo);
  const masks = result.confidenceMasks!;
  const person = masks[masks.length - 1];
  const small = person.getAsFloat32Array();
  // Bring the mask to the size of the photo through a canvas.
  const [m, mg] = canvas(person.width, person.height);
  const grey = mg.createImageData(m.width, m.height);
  small.forEach((v, i) => grey.data.set([v * 255, v * 255, v * 255, 255], i * 4));
  mg.putImageData(grey, 0, 0);
  result.close();

  const { width: w, height: h } = photo;
  const [, fg] = canvas(w, h);
  fg.drawImage(m, 0, 0, w, h);
  const scaled = fg.getImageData(0, 0, w, h).data;
  const [out, og] = canvas(w, h);
  og.drawImage(photo, 0, 0);
  const image = og.getImageData(0, 0, w, h);
  const px = image.data;

  const mask = new Float32Array(w * h), guide = new Float32Array(w * h);
  let found = 0;
  for (let i = 0; i < w * h; i++) {
    mask[i] = scaled[i * 4] / 255;
    guide[i] = (0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2]) / 255;
    if (mask[i] > 0.5) found++;
  }
  if (found < w * h * 0.05) return null;

  const fine = refine(mask, guide, w, h);
  for (let i = 0; i < w * h; i++) {
    const t = Math.max(0, Math.min(1, (fine[i] - 0.3) / 0.45));
    const alpha = t * t * (3 - 2 * t);
    for (let c = 0; c < 3; c++) px[i * 4 + c] = px[i * 4 + c] * alpha + 255 * (1 - alpha);
  }
  og.putImageData(image, 0, 0);
  return out;
}
