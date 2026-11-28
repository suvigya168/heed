// Generates the PWA icons from the Heed wordmark colours: a charcoal tile with
// an ivory "h" and the orange dot. Pure Node (zlib only), no images or packages.
// Run: node scripts/gen-icons.mjs   (outputs into public/icons/)
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");
const CHARCOAL = [0x0e, 0x0e, 0x0e];
const IVORY = [0xfb, 0xf5, 0xef];
const ORANGE = [0xe5, 0x8b, 0x48];

/** Shapes in unit coordinates (0..1). Returns the colour at (x, y) or null for background. */
function glyph(x, y) {
  // Orange dot (the wordmark's full stop).
  if ((x - 0.76) ** 2 + (y - 0.71) ** 2 <= 0.065 ** 2) return ORANGE;
  // "h": left stem.
  if (x >= 0.24 && x <= 0.37 && y >= 0.2 && y <= 0.77) return IVORY;
  // Right leg.
  if (x >= 0.55 && x <= 0.68 && y >= 0.5 && y <= 0.77) return IVORY;
  // Shoulder: upper half of a ring joining stem and leg.
  const cx = 0.46,
    cy = 0.5;
  const d = Math.hypot(x - cx, y - cy);
  if (y <= cy && d <= 0.22 && d >= 0.09 && x >= 0.3) return IVORY;
  return null;
}

function roundedRectInside(x, y, r) {
  const cx = Math.min(Math.max(x, r), 1 - r);
  const cy = Math.min(Math.max(y, r), 1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

/** Renders an RGBA image with 4x4 supersampling for smooth edges. */
function render(size, { maskable }) {
  const px = Buffer.alloc(size * size * 4);
  const S = 4;
  for (let j = 0; j < size; j++) {
    for (let i = 0; i < size; i++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sj = 0; sj < S; sj++) {
        for (let si = 0; si < S; si++) {
          const u = (i + (si + 0.5) / S) / size;
          const v = (j + (sj + 0.5) / S) / size;
          // Maskable icons fill the square and keep the glyph inside the central 80% safe zone.
          const inTile = maskable ? true : roundedRectInside(u, v, 0.22);
          if (!inTile) continue;
          const k = maskable ? 0.8 : 1;
          const gx = (u - 0.5) / k + 0.5;
          const gy = (v - 0.5) / k + 0.5;
          const c = glyph(gx, gy) ?? CHARCOAL;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 255;
        }
      }
      const n = S * S;
      const o = (j * size + i) * 4;
      const cov = a / n / 255;
      px[o] = cov ? Math.round(r / n / cov) : 0;
      px[o + 1] = cov ? Math.round(g / n / cov) : 0;
      px[o + 2] = cov ? Math.round(b / n / cov) : 0;
      px[o + 3] = Math.round(a / n);
    }
  }
  return px;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT, { recursive: true });
const files = [
  ["icon-192.png", 192, false],
  ["icon-512.png", 512, false],
  ["maskable-512.png", 512, true],
  ["apple-touch-icon.png", 180, true],
];
for (const [name, size, maskable] of files) {
  fs.writeFileSync(path.join(OUT, name), png(size, render(size, { maskable })));
  console.log(`wrote public/icons/${name} (${size}x${size}${maskable ? ", maskable" : ""})`);
}
