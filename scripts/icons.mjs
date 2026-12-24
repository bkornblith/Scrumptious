// Draws every size of the app icon from one shape. To change it, edit the
// colors or the drawing here and run: npm run icons
import { writeFile } from 'node:fs/promises';
import sharp from 'sharp';

const BACKGROUND = '#0f4a99';
const POT = '#ffffff';

// A pot with a recipe written on it, on a 64 by 64 grid.
const pot = `
  <g fill="${POT}">
    <rect x="28" y="12" width="8" height="6" rx="3"/>
    <rect x="13" y="19" width="38" height="6" rx="3"/>
    <rect x="7" y="31" width="50" height="6" rx="3"/>
    <path d="M14 28h36v16a8 8 0 0 1-8 8H22a8 8 0 0 1-8-8z"/>
  </g>
  <g stroke="${BACKGROUND}" stroke-width="3.2" stroke-linecap="round">
    <path d="M22.5 36.5h19M22.5 43.5h11"/>
  </g>`;

/** `corner` rounds the tile; `scale` shrinks the pot inside it. */
const icon = (corner, scale = 1) => {
  const shift = 32 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${corner}" fill="${BACKGROUND}"/><g transform="translate(${shift} ${shift}) scale(${scale})">${pot}</g></svg>\n`;
};
const png = (svg, size) => sharp(Buffer.from(svg), { density: 72 * (size / 64) }).resize(size, size).png().toBuffer();

/** An .ico file is a small directory followed by ordinary PNGs. */
function ico(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, data }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size, at);
    header.writeUInt8(size, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(data.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += data.length;
  });
  return Buffer.concat([header, ...images.map((i) => i.data)]);
}

const tile = icon(14);
const square = icon(0, 0.86); // Phones round the corners themselves.
await writeFile('app/icon.svg', tile);
await writeFile('app/favicon.ico', ico(await Promise.all([16, 32, 48].map(async (size) => ({ size, data: await png(tile, size) })))));
await writeFile('app/apple-icon.png', await png(square, 180));
await writeFile('public/icon-192.png', await png(tile, 192));
await writeFile('public/icon-512.png', await png(tile, 512));
await writeFile('public/icon-maskable.png', await png(icon(0, 0.72), 512));
