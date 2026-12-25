import sharp from 'sharp';
import { SKETCHES, type Storage } from './storage';
import { findSubject, VIEW } from './subject';

// Draws a photo the way someone would in a recipe journal: just the food, on
// blank paper, outlined in ink and shaded in colored pencil.

const LONG_SIDE = 900;
/** Blank paper around the drawing, so its outline isn't cut off. */
const MARGIN = 26;
const PAPER = [253, 251, 247];
const INK = [52, 42, 42];

const clamp = (n: number, low = 0, high = 1) => (n < low ? low : n > high ? high : n);
const rise = (from: number, to: number, x: number) => {
  const t = clamp((x - from) / (to - from));
  return t * t * (3 - 2 * t);
};

/** Repeatable noise, so a picture is always drawn the same way. */
function noise(size: number, seed: number): Float32Array {
  const out = new Float32Array(size);
  let s = seed;
  for (let i = 0; i < size; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = (s >>> 16) / 65535;
  }
  return out;
}

/** Changes values to sit around 0, most of them between -1 and 1. */
function even(values: Float32Array): Float32Array {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const spread = Math.sqrt(values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length) || 1;
  return values.map((v) => (v - mean) / spread);
}

/** A soft blur, made of three quick box blurs each way. */
function blur(values: ArrayLike<number>, width: number, height: number, sigma: number): Float32Array {
  const reach = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma + 1) - 1) / 2));
  const pass = (from: Float32Array, to: Float32Array, length: number, lines: number, step: number, nextLine: number) => {
    for (let line = 0; line < lines; line++) {
      const at = (i: number) => from[line * nextLine + clamp(i, 0, length - 1) * step];
      let sum = 0;
      for (let i = -reach; i <= reach; i++) sum += at(i);
      for (let i = 0; i < length; i++) {
        to[line * nextLine + i * step] = sum / (2 * reach + 1);
        sum += at(i + reach + 1) - at(i - reach);
      }
    }
  };
  const a = Float32Array.from(values);
  const b = new Float32Array(a.length);
  for (let i = 0; i < 3; i++) {
    pass(a, b, width, height, 1, width);
    pass(b, a, height, width, width, 1);
  }
  return a;
}

/** Numbers the separate pieces of a shape from 1, and gives the size of each. */
function pieces(shape: ArrayLike<boolean | number>, width: number): { piece: Int32Array; size: number[] } {
  const piece = new Int32Array(shape.length);
  const size = [0];
  const todo: number[] = [];
  for (let start = 0; start < shape.length; start++) {
    if (!shape[start] || piece[start]) continue;
    const id = size.length;
    piece[start] = id;
    todo.push(start);
    let count = 0;
    while (todo.length) {
      const p = todo.pop()!;
      count++;
      for (let dy = -width; dy <= width; dy += width) {
        for (let dx = -1; dx <= 1; dx++) {
          const q = p + dy + dx;
          if (!shape[q] || piece[q] || Math.abs((q % width) - (p % width)) > 1) continue;
          piece[q] = id;
          todo.push(q);
        }
      }
    }
    size.push(count);
  }
  return { piece, size };
}

type Subject = { shape: Float32Array; whole: boolean; left: number; top: number; right: number; bottom: number };

/** The part of a photo to draw: the food, or all of it with rounded corners when it isn't clear what the photo is of. */
function chooseSubject(likely: Float32Array): Subject {
  const shape = new Float32Array(VIEW * VIEW);
  const { piece, size } = pieces(likely.map((v) => (v > 0.4 ? 1 : 0)), VIEW);
  const largest = Math.max(...size);
  const keep = (i: number) => piece[i] > 0 && size[piece[i]] >= largest * 0.08;
  // A gap that the food goes all the way around is part of it, such as the stone end of a peach.
  const gaps = pieces(likely.map((_, i) => (keep(i) ? 0 : 1)), VIEW);
  const outside = new Set<number>();
  for (let i = 0; i < VIEW; i++) for (const p of [i, (VIEW - 1) * VIEW + i, i * VIEW, i * VIEW + VIEW - 1]) outside.add(gaps.piece[p]);
  let covered = 0;
  let possible = 0;
  let unsure = 0;
  for (let i = 0; i < shape.length; i++) {
    if (keep(i)) covered++;
    if (likely[i] > 0.15) possible++;
    if (likely[i] > 0.15 && likely[i] < 0.85) unsure++;
    const filled = !keep(i) && !outside.has(gaps.piece[i]) && gaps.size[gaps.piece[i]] < 900;
    shape[i] = keep(i) || filled ? Math.max(0.55, likely[i]) : 0;
  }
  const whole = covered < shape.length * 0.05 || unsure > possible * 0.4;
  if (whole) {
    for (let i = 0; i < shape.length; i++) {
      const across = ((i % VIEW) / VIEW) * 2 - 1;
      const down = (Math.floor(i / VIEW) / VIEW) * 2 - 1;
      shape[i] = across ** 4 + down ** 4 < 0.93 ? 1 : 0;
    }
  }
  let [left, top, right, bottom] = [VIEW, VIEW, 0, 0];
  for (let i = 0; i < shape.length; i++) {
    if (!shape[i]) continue;
    left = Math.min(left, i % VIEW);
    right = Math.max(right, (i % VIEW) + 1);
    top = Math.min(top, Math.floor(i / VIEW));
    bottom = Math.max(bottom, Math.floor(i / VIEW) + 1);
  }
  return { shape: blur(shape, VIEW, VIEW, 1.1), whole, left, top, right, bottom };
}

/** The drawing of a stored picture. It takes a few seconds the first time, so it is kept. */
export async function sketchOf(store: Storage, name: string, photo: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const kept = await store.get(SKETCHES + name);
  if (kept) return new Uint8Array(kept.body);
  const drawn = await sketch(photo);
  await store.put(SKETCHES + name, drawn, 'image/webp').catch((error: unknown) => console.warn('Didn’t keep a sketch:', error));
  return drawn;
}

/** Draws a photo. The same photo always gives the same drawing. */
export async function sketch(photo: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const subject = chooseSubject(await findSubject(photo));
  const { whole } = subject;

  // Cut the photo down to the food, at the size of the drawing.
  const { width: photoWidth, height: photoHeight } = await sharp(photo).metadata();
  const left = Math.floor((subject.left / VIEW) * photoWidth);
  const top = Math.floor((subject.top / VIEW) * photoHeight);
  const cutWidth = Math.max(1, Math.min(photoWidth, Math.ceil((subject.right / VIEW) * photoWidth)) - left);
  const cutHeight = Math.max(1, Math.min(photoHeight, Math.ceil((subject.bottom / VIEW) * photoHeight)) - top);
  const scale = (LONG_SIDE - 2 * MARGIN) / Math.max(cutWidth, cutHeight);
  const innerWidth = Math.max(1, Math.round(cutWidth * scale));
  const innerHeight = Math.max(1, Math.round(cutHeight * scale));
  const width = innerWidth + 2 * MARGIN;
  const height = innerHeight + 2 * MARGIN;
  const size = width * height;
  const cut = await sharp(photo)
    .flatten({ background: '#fff' })
    .toColorspace('srgb')
    .extract({ left, top, width: cutWidth, height: cutHeight })
    .resize(innerWidth, innerHeight, { fit: 'fill' })
    .png({ compressionLevel: 1 })
    .toBuffer();
  const base = await sharp(cut).extend({ top: MARGIN, bottom: MARGIN, left: MARGIN, right: MARGIN, extendWith: 'copy' }).png({ compressionLevel: 1 }).toBuffer();
  const [color, grey] = await Promise.all([
    sharp(base).median(11).blur(1.5).raw().toBuffer(),
    sharp(base).median(5).greyscale().raw().toBuffer(),
  ]);

  const at = (values: Float32Array, x: number, y: number) => values[clamp(Math.round(y), 0, height - 1) * width + clamp(Math.round(x), 0, width - 1)];

  // The shape of the food at the size of the drawing: above 0.5 is inside.
  let inside: Float32Array = new Float32Array(size);
  for (let y = MARGIN; y < height - MARGIN; y++) {
    for (let x = MARGIN; x < width - MARGIN; x++) {
      const vx = clamp(((left + ((x - MARGIN) / innerWidth) * cutWidth) / photoWidth) * VIEW - 0.5, 0, VIEW - 1.001);
      const vy = clamp(((top + ((y - MARGIN) / innerHeight) * cutHeight) / photoHeight) * VIEW - 0.5, 0, VIEW - 1.001);
      const i = Math.floor(vy) * VIEW + Math.floor(vx);
      const [fx, fy] = [vx % 1, vy % 1];
      const { shape } = subject;
      inside[y * width + x] = (shape[i] * (1 - fx) + shape[i + 1] * fx) * (1 - fy) + (shape[i + VIEW] * (1 - fx) + shape[i + VIEW + 1] * fx) * fy;
    }
  }
  inside = blur(inside, width, height, 4);
  // Crumbs that the softening left behind.
  const bits = pieces(inside.map((v) => (v > 0.05 ? 1 : 0)), width);
  const solid = bits.size.map(() => 0);
  for (let i = 0; i < size; i++) if (inside[i] > 0.5) solid[bits.piece[i]]++;
  const largest = Math.max(...solid);
  for (let i = 0; i < size; i++) if (solid[bits.piece[i]] < largest * 0.03) inside[i] = 0;

  // Which way the edges in the photo run. (acrossX, acrossY) points across them.
  const soft = blur(grey, width, height, 1.6);
  const xx = new Float32Array(size);
  const xy = new Float32Array(size);
  const yy = new Float32Array(size);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const dx = soft[i + 1] - soft[i - 1];
      const dy = soft[i + width] - soft[i - width];
      xx[i] = dx * dx;
      xy[i] = dx * dy;
      yy[i] = dy * dy;
    }
  }
  const [sxx, sxy, syy] = [xx, xy, yy].map((v) => blur(v, width, height, 5));
  const angle = sxx.map((v, i) => 0.5 * Math.atan2(2 * sxy[i], v - syy[i]));
  const acrossX = angle.map(Math.cos);
  const acrossY = angle.map(Math.sin);

  /** Averages values along the edges, `length` points each way, counting the far ones less when `fade` is set. */
  const alongEdges = (values: Float32Array, length: number, fade: number) => {
    const out = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      if (inside[i] < 0.2) continue;
      let sum = values[i];
      let count = 1;
      for (const way of [-1, 1]) {
        let x = i % width;
        let y = Math.floor(i / width);
        let dx = -acrossY[i] * way;
        let dy = acrossX[i] * way;
        for (let s = 1; s <= length; s++) {
          x += dx;
          y += dy;
          const [px, py] = [Math.round(x), Math.round(y)];
          if (px < 0 || py < 0 || px >= width || py >= height) break;
          const j = py * width + px;
          const weight = fade ? Math.exp((-s * s) / fade) : 1;
          sum += values[j] * weight;
          count += weight;
          const turn = -acrossY[j] * dx + acrossX[j] * dy < 0 ? -1 : 1;
          dx = -acrossY[j] * turn;
          dy = acrossX[j] * turn;
        }
      }
      out[i] = sum / count;
    }
    return out;
  };

  // Ink goes where a thin strip is darker than what is beside it, joined up along the edges.
  const REACH = 9;
  const strip = Array.from({ length: 2 * REACH + 1 }, (_, i) => Math.exp(-((i - REACH) ** 2) / (2 * 2.2 ** 2)));
  const beside = strip.map((_, i) => Math.exp(-((i - REACH) ** 2) / (2 * 3.52 ** 2)));
  const total = (weights: number[]) => weights.reduce((a, b) => a + b);
  const weights = strip.map((v, i) => v / total(strip) - beside[i] / total(beside));
  const contrast = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    if (inside[i] < 0.2) continue;
    for (let r = -REACH; r <= REACH; r++) contrast[i] += weights[r + REACH] * at(soft, (i % width) + acrossX[i] * r, Math.floor(i / width) + acrossY[i] * r);
  }
  const lines = alongEdges(contrast, 9, 40);
  const LINE = 2.7;
  const strong = pieces(lines.map((v, i) => (v < -LINE && inside[i] > 0.5 ? 1 : 0)), width);
  // Short scraps are left out: a person would draw fewer lines.
  const ink = blur(lines.map((v, i) => (strong.size[strong.piece[i]] >= 110 ? clamp((-v - LINE) / 1.6 + 0.45) : 0)), width, height, 0.6);

  const grain = even(blur(noise(size, 3), width, height, 0.8));
  const strokes = even(alongEdges(noise(size, 21), 13, 0));
  // An unsteady hand.
  const swayX = even(blur(noise(size, 5), width, height, 16));
  const swayY = even(blur(noise(size, 9), width, height, 16));

  // The food's own darkest and lightest greys, so every photo uses all the shades.
  const greys = new Uint32Array(256);
  let counted = 0;
  for (let i = 0; i < size; i++) if (inside[i] > 0.5) (greys[grey[i]]++, counted++);
  const shadeAt = (part: number) => {
    let sum = 0;
    return Math.max(0, greys.findIndex((n) => (sum += n) >= counted * part));
  };
  const darkest = shadeAt(0.03);
  const lightest = Math.max(shadeAt(0.95), darkest + 60);

  const out = Buffer.alloc(size * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      const hx = x + swayX[i] * 1.6;
      const hy = y + swayY[i] * 1.6;
      const here = at(inside, hx, hy);
      if (here < 0.25) continue;
      const slope = Math.hypot(at(inside, hx + 2, hy) - at(inside, hx - 2, hy), at(inside, hx, hy + 2) - at(inside, hx, hy - 2)) / 4 + 0.0001;

      const [r, g, b] = [color[i * 3], color[i * 3 + 1], color[i * 3 + 2]];
      const light = 0.3 * r + 0.59 * g + 0.11 * b;
      const tone = clamp((light - darkest) / (lightest - darkest));
      const shade = 84 + 162 * tone ** 0.8;
      // The color sits a little beside its outline, and lets the paper through.
      const filled = rise(0.5, 0.62, at(inside, x + 3 + swayY[i] * 1.5, y + 2));
      const pressed = filled * clamp(0.62 + 0.34 * (1 - tone) + grain[i] * 0.13 + strokes[i] * (0.17 - 0.1 * tone));
      const thickness = clamp(1.7 + 0.45 * swayY[i], 1, 2.8);
      const outline = whole ? 0 : clamp(thickness + 0.5 - Math.abs(here - 0.5) / slope) * clamp(0.92 + 0.05 * grain[i]);
      const inked = clamp(Math.max(outline, at(ink, hx, hy) * (0.84 + 0.1 * grain[i])));
      for (let c = 0; c < 3; c++) {
        const hue = light > 8 ? 1 + (color[i * 3 + c] / light - 1) * 0.92 : 1;
        const pencil = clamp(hue * shade, 0, 255) * 0.9 + [25, 24, 22.6][c];
        const colored = PAPER[c] + (pencil - PAPER[c]) * pressed;
        out[i * 4 + c] = colored + (INK[c] - colored) * inked;
      }
      // A whole picture fades out in pencil strokes instead of ending at an outline.
      const edge = whole ? clamp((here - 0.5) / slope / 14 + strokes[i] * 0.25 + grain[i] * 0.1) : clamp((here - 0.5) / slope + 0.5);
      out[i * 4 + 3] = 255 * Math.max(edge, outline);
    }
  }
  return new Uint8Array(await sharp(out, { raw: { width, height, channels: 4 } }).webp({ quality: 82 }).toBuffer());
}
