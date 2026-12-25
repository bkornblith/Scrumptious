import sharp, { type Sharp } from 'sharp';

const SIZE = 800;
const clamp = (n: number) => (n < 0 ? 0 : n > 1 ? 1 : n);

/** Repeatable noise, so a picture is always drawn the same way. */
function noise(width: number, height: number, seed: number): Buffer {
  const out = Buffer.alloc(width * height);
  let s = seed;
  for (let i = 0; i < out.length; i++) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    out[i] = s >>> 24;
  }
  return out;
}

/** Noise drawn out along a slant, like the strokes of a pencil held in the right hand. From 0 to 1. */
function strokes(width: number, height: number, length: number, seed: number): Float32Array {
  const from = noise(width, height, seed);
  const sums = new Float32Array(width * height);
  let mean = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let k = 0; k < length; k++) sum += from[((y + k) % height) * width + ((x - k + width * 2) % width)];
      sums[y * width + x] = sum;
      mean += sum;
    }
  }
  mean /= sums.length;
  const spread = 74 * Math.sqrt(length) * 4;
  return sums.map((v) => clamp(0.5 + (v - mean) / spread));
}

const raw = (image: Sharp) => image.raw().toBuffer();

/**
 * Redraws a photo as a colored-pencil sketch: dark outlines, soft shading that
 * lets the paper through, and edges that stop where the pencil did.
 */
export async function sketch(photo: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const { data: base, info } = await sharp(photo).resize({ width: SIZE, height: SIZE, fit: 'inside' }).flatten({ background: '#fff' }).toColorspace('srgb').removeAlpha().png({ compressionLevel: 1 }).toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const grey = () => sharp(base).greyscale();
  const [color, light, near, far, around] = await Promise.all([
    raw(sharp(base).median(9).modulate({ saturation: 1.25 })),
    raw(grey().blur(0.6)),
    raw(grey().blur(1.8)),
    raw(grey().blur(3.6)),
    raw(grey().blur(9)),
  ]);
  const tooth = strokes(width, height, 9, 7);
  const edge = strokes(width, height, 34, 11);
  const out = Buffer.alloc(width * height * 4);
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i++) {
      // Lines are where the picture is darker than what is around it.
      const fine = clamp((light[i] + 6) / (around[i] + 6));
      const outline = clamp(1 - Math.max(0, far[i] - near[i] - 2) / 11);
      const line = (0.5 + 0.5 * fine) * (0.3 + 0.7 * outline);
      const dark = 1 - light[i] / 255;
      const cover = 0.5 + 0.24 * dark + (tooth[i] - 0.5) * 0.8;
      for (let c = 0; c < 3; c++) out[i * 4 + c] = (255 - (255 - color[i * 3 + c]) * clamp(cover)) * line;
      const inside = Math.min(x, y, width - 1 - x, height - 1 - y);
      out[i * 4 + 3] = 255 * clamp((inside - 4 - edge[i] * 44) / 9);
    }
  }
  return new Uint8Array(await sharp(out, { raw: { width, height, channels: 4 } }).webp({ quality: 80, alphaQuality: 80 }).toBuffer());
}
