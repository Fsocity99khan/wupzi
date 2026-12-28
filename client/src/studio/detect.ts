// Finds a card in a photo and straightens it. Pure functions, run on the customer's phone.
export type Point = { x: number; y: number };
/** top-left, top-right, bottom-right, bottom-left */
export type Quad = Point[];
type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export const inset = (w: number, h: number): Quad =>
  [{ x: w * 0.08, y: h * 0.08 }, { x: w * 0.92, y: h * 0.08 }, { x: w * 0.92, y: h * 0.92 }, { x: w * 0.08, y: h * 0.92 }];

const area = (q: Quad) => Math.abs(q.reduce((n, p, i) => n + p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y, 0)) / 2;

/**
 * The card is taken to be the largest patch that differs from the colour around the photo's edge.
 * Returns null when that is not convincing; the customer then drags the corners.
 */
export function findCorners({ data, width: w, height: h }: Pixels): Quad | null {
  const border: number[][] = [[], [], []];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3)
        for (let c = 0; c < 3; c++) border[c].push(data[(y * w + x) * 4 + c]);
  const bg = border.map((v) => v.sort((a, b) => a - b)[v.length >> 1]);

  const diff = new Uint8Array(w * h);
  const histogram = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) {
    diff[i] = Math.min(255, Math.hypot(data[i * 4] - bg[0], data[i * 4 + 1] - bg[1], data[i * 4 + 2] - bg[2]));
    histogram[diff[i]]++;
  }
  // Otsu's method picks the threshold that best splits the two groups.
  const total = histogram.reduce((s, n, v) => s + n * v, 0);
  let count = 0, sum = 0, best = 0, threshold = 30;
  for (let v = 0; v < 256; v++) {
    count += histogram[v]; sum += histogram[v] * v;
    if (!count || count === w * h) continue;
    const spread = count * (w * h - count) * (sum / count - (total - sum) / (w * h - count)) ** 2;
    if (spread > best) { best = spread; threshold = v; }
  }
  threshold = Math.max(25, threshold);

  const seen = new Uint8Array(w * h);
  let biggest: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || diff[start] <= threshold) continue;
    const patch = [start];
    seen[start] = 1;
    for (let k = 0; k < patch.length; k++) {
      const i = patch[k], x = i % w;
      for (const n of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w])
        if (n >= 0 && n < w * h && !seen[n] && diff[n] > threshold) { seen[n] = 1; patch.push(n); }
    }
    if (patch.length > biggest.length) biggest = patch;
  }
  if (biggest.length < w * h * 0.1) return null;

  const pts = biggest.map((i) => ({ x: i % w, y: Math.floor(i / w) }));
  const pick = (score: (p: Point) => number) => pts.reduce((a, b) => (score(b) < score(a) ? b : a));
  const quad = [pick((p) => p.x + p.y), pick((p) => p.y - p.x), pick((p) => -p.x - p.y), pick((p) => p.x - p.y)];
  const fill = biggest.length / area(quad);
  return area(quad) > w * h * 0.12 && fill > 0.7 && fill < 1.3 ? quad : null;
}

/** Solves for the perspective transform that maps the output rectangle onto the quad. */
function transform(q: Quad, W: number, H: number) {
  const src = [[0, 0], [W, 0], [W, H], [0, H]];
  const m = src.flatMap(([u, v], i) => [
    [u, v, 1, 0, 0, 0, -u * q[i].x, -v * q[i].x, q[i].x],
    [0, 0, 0, u, v, 1, -u * q[i].y, -v * q[i].y, q[i].y],
  ]);
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(m[r][c]) > Math.abs(m[p][c])) p = r;
    [m[c], m[p]] = [m[p], m[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = m[r][c] / m[c][c];
      for (let k = c; k < 9; k++) m[r][k] -= f * m[c][k];
    }
  }
  return m.map((row, i) => row[8] / row[i]);
}

/** Cuts the quad out of the photo and flattens it into a W x H image. */
export function flatten(src: Pixels, quad: Quad, out: Pixels) {
  const { width: W, height: H } = out;
  const [a, b, c, d, e, f, g, h] = transform(quad, W, H);
  for (let v = 0; v < H; v++)
    for (let u = 0; u < W; u++) {
      const z = g * u + h * v + 1;
      const x = Math.max(0, Math.min(src.width - 1.001, (a * u + b * v + c) / z));
      const y = Math.max(0, Math.min(src.height - 1.001, (d * u + e * v + f) / z));
      const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0;
      const i = (y0 * src.width + x0) * 4, j = i + src.width * 4, o = (v * W + u) * 4;
      for (let k = 0; k < 3; k++)
        out.data[o + k] = (src.data[i + k] * (1 - fx) + src.data[i + 4 + k] * fx) * (1 - fy)
          + (src.data[j + k] * (1 - fx) + src.data[j + 4 + k] * fx) * fy;
      out.data[o + 3] = 255;
    }
}
