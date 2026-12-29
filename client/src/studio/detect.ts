// Finds a card in a photo and straightens it. Pure functions, run on the customer's phone.
export type Point = { x: number; y: number };
/** top-left, top-right, bottom-right, bottom-left */
export type Quad = Point[];
type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export const inset = (w: number, h: number): Quad =>
  [{ x: w * 0.08, y: h * 0.08 }, { x: w * 0.92, y: h * 0.08 }, { x: w * 0.92, y: h * 0.92 }, { x: w * 0.08, y: h * 0.92 }];

const area = (q: Quad) => Math.abs(q.reduce((n, p, i) => n + p.x * q[(i + 1) % 4].y - q[(i + 1) % 4].x * p.y, 0)) / 2;

/** The largest patch that differs from the colour around the photo's edge. */
function patchCorners({ data, width: w, height: h }: Pixels): Quad | null {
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

type Line = { angle: number; rho: number; votes: number };

/** Brightness edges, thinned to one pixel, each with the direction it faces (0-179 degrees). */
function edges({ data, width: w, height: h }: Pixels) {
  // Red, green and blue are compared separately: a blue card on a dark table looks flat in plain grey.
  const soft = [0, 1, 2].map((c) => {
    const out = new Float32Array(w * h);
    for (let y = 2; y < h - 2; y++)
      for (let x = 2; x < w - 2; x++) {
        let sum = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) sum += data[((y + dy) * w + x + dx) * 4 + c];
        out[y * w + x] = sum / 25;
      }
    return out;
  });
  const strength = new Float32Array(w * h), angle = new Int16Array(w * h).fill(-1);
  for (let y = 4; y < h - 4; y++)
    for (let x = 4; x < w - 4; x++) {
      const i = y * w + x;
      for (const v of soft) {
        const gx = v[i - w + 1] + 2 * v[i + 1] + v[i + w + 1] - v[i - w - 1] - 2 * v[i - 1] - v[i + w - 1];
        const gy = v[i + w - 1] + 2 * v[i + w] + v[i + w + 1] - v[i - w - 1] - 2 * v[i - w] - v[i - w + 1];
        const m = Math.hypot(gx, gy);
        if (m <= strength[i]) continue;
        strength[i] = m;
        angle[i] = (Math.round((Math.atan2(gy, gx) * 180) / Math.PI) + 360) % 180;
      }
    }
  const sorted = Float32Array.from(strength).sort();
  const limit = Math.max(12, sorted[Math.floor(sorted.length * 0.9)]);
  const thin = new Int16Array(w * h).fill(-1);
  for (let y = 4; y < h - 4; y++)
    for (let x = 4; x < w - 4; x++) {
      const i = y * w + x;
      if (strength[i] < limit) continue;
      const a = angle[i], step = a < 23 || a >= 158 ? 1 : a < 68 ? w + 1 : a < 113 ? w : w - 1;
      if (strength[i] >= strength[i - step] && strength[i] > strength[i + step]) thin[i] = a;
    }
  return thin;
}

/** Hough transform: the straight lines that most edge pixels agree on. */
function lines(edge: Int16Array, w: number, h: number): Line[] {
  const reach = Math.ceil(Math.hypot(w, h)), size = 2 * reach + 1;
  const votes = new Uint16Array(180 * size);
  const cos = Array.from({ length: 180 }, (_, t) => Math.cos((t * Math.PI) / 180));
  const sin = Array.from({ length: 180 }, (_, t) => Math.sin((t * Math.PI) / 180));
  for (let i = 0; i < w * h; i++) {
    if (edge[i] < 0) continue;
    const x = i % w, y = (i / w) | 0;
    for (let d = -4; d <= 4; d++) {
      const t = (edge[i] + d + 180) % 180;
      votes[t * size + Math.round(x * cos[t] + y * sin[t]) + reach]++;
    }
  }
  const peaks: Line[] = [];
  const least = Math.min(w, h) * 0.12;
  for (let i = 0; i < votes.length; i++) if (votes[i] > least) peaks.push({ angle: (i / size) | 0, rho: (i % size) - reach, votes: votes[i] });
  peaks.sort((a, b) => b.votes - a.votes);
  const kept: Line[] = [];
  for (const p of peaks) {
    const near = kept.some((k) => {
      const turn = Math.abs(p.angle - k.angle);
      // Across 0/180 degrees the same line has the opposite rho.
      return turn <= 90 ? turn < 8 && Math.abs(p.rho - k.rho) < 12 : 180 - turn < 8 && Math.abs(p.rho + k.rho) < 12;
    });
    if (!near) kept.push(p);
    if (kept.length === 28) break;
  }
  return kept;
}

const between = (a: Line, b: Line) => { const d = Math.abs(a.angle - b.angle); return Math.min(d, 180 - d); };

function cross(a: Line, b: Line): Point | null {
  const r = Math.PI / 180;
  const c1 = Math.cos(a.angle * r), s1 = Math.sin(a.angle * r), c2 = Math.cos(b.angle * r), s2 = Math.sin(b.angle * r);
  const det = c1 * s2 - s1 * c2;
  return Math.abs(det) < 0.2 ? null : { x: (a.rho * s2 - b.rho * s1) / det, y: (c1 * b.rho - c2 * a.rho) / det };
}

/** Puts corners in the order top-left, top-right, bottom-right, bottom-left. */
function order(points: Point[]): Quad {
  const cx = points.reduce((s, p) => s + p.x, 0) / 4, cy = points.reduce((s, p) => s + p.y, 0) / 4;
  const round = [...points].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
  const first = round.reduce((best, p, i) => (p.x + p.y < round[best].x + round[best].y ? i : best), 0);
  return [0, 1, 2, 3].map((i) => round[(first + i) % 4]);
}

const convex = (q: Quad) => q.every((p, i) => {
  const a = q[(i + 1) % 4], b = q[(i + 2) % 4];
  return (a.x - p.x) * (b.y - a.y) - (a.y - p.y) * (b.x - a.x) > 0;
});

/** How much of each side really lies on an edge in the photo. */
function support(q: Quad, edge: Int16Array, w: number, h: number) {
  return q.map((p, i) => {
    const n = q[(i + 1) % 4];
    const facing = ((Math.atan2(n.y - p.y, n.x - p.x) * 180) / Math.PI + 270) % 180;
    let hit = 0;
    for (let s = 0; s < 40; s++) {
      const f = 0.06 + (s / 39) * 0.88, x = p.x + (n.x - p.x) * f, y = p.y + (n.y - p.y) * f;
      search: for (let dy = -2; dy <= 2; dy++)
        for (let dx = -2; dx <= 2; dx++) {
          const xx = Math.round(x) + dx, yy = Math.round(y) + dy;
          if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
          const a = edge[yy * w + xx];
          if (a < 0) continue;
          const d = Math.abs(a - facing);
          if (Math.min(d, 180 - d) < 15) { hit++; break search; }
        }
    }
    return hit / 40;
  });
}

/**
 * Looks for a card-shaped, four-sided outline: from pairs of straight lines, and from the colour patch.
 * The best supported and largest one wins. Returns null when none is convincing; the customer then drags the corners.
 */
export function findCorners(photo: Pixels): Quad | null {
  const { width: w, height: h } = photo;
  const edge = edges(photo);
  const found = lines(edge, w, h);
  const gap = Math.min(w, h) * 0.18;
  const pairs: [Line, Line][] = [];
  for (let i = 0; i < found.length; i++)
    for (let j = i + 1; j < found.length; j++) {
      const a = found[i], b = found[j];
      const rho = Math.abs(a.angle - b.angle) > 90 ? -b.rho : b.rho;
      if (between(a, b) < 25 && Math.abs(a.rho - rho) > gap) pairs.push([a, b]);
    }

  let best: Quad | null = null, top = 0;
  const consider = (q: Quad) => {
    if (q.some((p) => p.x < -4 || p.y < -4 || p.x > w + 4 || p.y > h + 4) || !convex(q)) return;
    const size = area(q) / (w * h);
    if (size < 0.1 || size > 0.98) return;
    const length = (a: number, b: number) => Math.hypot(q[a].x - q[b].x, q[a].y - q[b].y);
    const one = length(0, 1) + length(3, 2), two = length(0, 3) + length(1, 2);
    const shape = Math.max(one, two) / Math.min(one, two); // an ID card is 1.59
    if (shape < 1.15 || shape > 2.3) return;
    const sides = support(q, edge, w, h);
    if (Math.min(...sides) < 0.3) return;
    const mean = sides.reduce((s, v) => s + v, 0) / 4;
    const score = mean ** 3 * size * (1 - Math.min(0.4, Math.abs(shape - 1.586) / 2));
    if (mean > 0.55 && score > top) { top = score; best = q; }
  };

  for (let i = 0; i < pairs.length; i++)
    for (let j = i + 1; j < pairs.length; j++) {
      const [a, b] = pairs[i], [c, d] = pairs[j];
      if (between(a, c) < 55) continue;
      const corners = [cross(a, c), cross(c, b), cross(b, d), cross(d, a)];
      if (corners.every(Boolean)) consider(order(corners as Point[]));
    }
  const patch = patchCorners(photo);
  if (patch) consider(patch);
  return best;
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
