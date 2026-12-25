import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-web';
import sharp from 'sharp';

/** The model looks at a square this wide, and answers with one the same size. */
export const VIEW = 320;
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

let loading: Promise<ort.InferenceSession> | undefined;
let last: Promise<unknown> = Promise.resolve();

function model(): Promise<ort.InferenceSession> {
  ort.env.wasm.numThreads = 1;
  loading ??= readFile(path.join(process.cwd(), 'lib/server/u2netp/u2netp.onnx')).then((file) => ort.InferenceSession.create(file));
  loading.catch(() => (loading = undefined));
  return loading;
}

/** How likely each point of a photo, squeezed into a square, is to be part of what the photo is of. From 0 to 1. */
export async function findSubject(photo: Uint8Array): Promise<Float32Array> {
  const pixels = await sharp(photo).flatten({ background: '#fff' }).toColorspace('srgb').resize(VIEW, VIEW, { fit: 'fill' }).raw().toBuffer();
  const input = new Float32Array(3 * VIEW * VIEW);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < VIEW * VIEW; i++) input[c * VIEW * VIEW + i] = (pixels[i * 3 + c] / 255 - MEAN[c]) / SPREAD[c];
  }
  const session = await model();
  // The model can only look at one photo at a time.
  const run = last.then(() => session.run({ [session.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, VIEW, VIEW]) }));
  last = run.catch(() => {});
  const found = (await run)[session.outputNames[0]].data as Float32Array;
  const most = found.reduce((a, b) => Math.max(a, b), 0.01);
  return found.map((v) => Math.max(0, v) / most);
}
