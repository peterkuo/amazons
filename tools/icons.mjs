// Game of the Amazons app icon: warm pine frame with 2x2 wooden grid, white queen disc, and arrow seal.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function number(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([number(data.length), input, number(crc32(input))]);
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const pad = n * 0.14;
  const inner = n - pad * 2;
  const half = n / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let col = 0x38574a; // deep pine border
      if (x >= pad && x < n - pad && y >= pad && y < n - pad) {
        const gx = x < half ? 0 : 1;
        const gy = y < half ? 0 : 1;
        col = (gx + gy) % 2 === 0 ? 0xefe6d2 : 0xdcc7a1;
        // Top-left quadrant: white queen disc
        const q1x = pad + inner * 0.25, q1y = pad + inner * 0.25;
        const d1 = Math.hypot(x - q1x, y - q1y);
        if (d1 < inner * 0.165) col = 0xfdfcf8;
        else if (d1 < inner * 0.185) col = 0x5c5549;
        // Bottom-right quadrant: dark queen disc
        const q2x = pad + inner * 0.75, q2y = pad + inner * 0.75;
        const d2 = Math.hypot(x - q2x, y - q2y);
        if (d2 < inner * 0.175) col = 0x2c2a26;
        // Top-right quadrant: burned arrow block (X)
        const ax = pad + inner * 0.75, ay = pad + inner * 0.25;
        const dx = Math.abs(x - ax), dy = Math.abs(y - ay);
        if (dx < inner * 0.14 && dy < inner * 0.14 && Math.abs(dx - dy) < inner * 0.045) {
          col = 0xb44a30;
        }
      }
      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([number(n), number(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
