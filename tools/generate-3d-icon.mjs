import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function buildMultiSizeIco(pngBuffersWithSizes) {
  const count = pngBuffersWithSizes.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Type 1 = ICO
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  pngBuffersWithSizes.forEach(({ size, buf }, idx) => {
    const pos = 6 + idx * 16;
    header.writeUInt8(size >= 256 ? 0 : size, pos);
    header.writeUInt8(size >= 256 ? 0 : size, pos + 1);
    header.writeUInt8(0, pos + 2);
    header.writeUInt8(0, pos + 3);
    header.writeUInt16LE(1, pos + 4);
    header.writeUInt16LE(32, pos + 6);
    header.writeUInt32LE(buf.length, pos + 8);
    header.writeUInt32LE(offset, pos + 12);
    offset += buf.length;
  });

  return Buffer.concat([header, ...pngBuffersWithSizes.map((x) => x.buf)]);
}

export async function generate3dAppIcons() {
  const srcHero = path.join(ROOT, 'docs', 'media', 'live_boat_racing_social_hero.jpg');
  const outPng512 = path.join(ROOT, 'public', 'assets', 'app-icon-512.png');
  const outPng256 = path.join(ROOT, 'public', 'assets', 'app-icon.png');
  const outIco = path.join(ROOT, 'public', 'assets', 'app-icon.ico');
  const outFavicon = path.join(ROOT, 'public', 'favicon.ico');

  fs.mkdirSync(path.dirname(outPng256), { recursive: true });

  // Cắt mặt trước của huy hiệu 3D thuyền rồng vàng trong ảnh 1376x768 (tâm mặt huy hiệu: left=148, top=154, size=452x452)
  const rawCrop512 = await sharp(srcHero)
    .extract({ left: 148, top: 154, width: 452, height: 452 })
    .resize(512, 512, { kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  // Mặt nạ Squircle bo góc vector siêu mượt (transparent 100% ngoài viền) + khung viền vàng kim loại 3D sắc nét
  const maskSvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect x="8" y="8" width="496" height="496" rx="112" ry="112" fill="#ffffff"/>
  </svg>`);

  const rimOverlaySvg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <defs>
      <linearGradient id="goldRim" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#fef08a"/>
        <stop offset="35%" stop-color="#fbbf24"/>
        <stop offset="70%" stop-color="#b45309"/>
        <stop offset="100%" stop-color="#fde047"/>
      </linearGradient>
      <linearGradient id="glassShine" x1="0%" y1="0%" x2="60%" y2="60%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.22"/>
        <stop offset="50%" stop-color="#ffffff" stop-opacity="0.03"/>
        <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
      </linearGradient>
    </defs>
    <rect x="14" y="14" width="484" height="484" rx="108" ry="108" fill="url(#glassShine)"/>
    <rect x="14" y="14" width="484" height="484" rx="108" ry="108" fill="none" stroke="url(#goldRim)" stroke-width="14"/>
    <rect x="23" y="23" width="466" height="466" rx="99" ry="99" fill="none" stroke="#082f3a" stroke-opacity="0.65" stroke-width="4"/>
  </svg>`);

  const master512 = await sharp(rawCrop512)
    .composite([
      { input: maskSvg, blend: 'dest-in' },
      { input: rimOverlaySvg, blend: 'over' },
    ])
    .png()
    .toBuffer();

  fs.writeFileSync(outPng512, master512);

  const sizes = [256, 64, 48, 32, 16];
  const resized = [];
  for (const s of sizes) {
    const buf = await sharp(master512).resize(s, s, { kernel: sharp.kernel.lanczos3 }).png().toBuffer();
    resized.push({ size: s, buf });
    if (s === 256) fs.writeFileSync(outPng256, buf);
  }

  const icoBuf = buildMultiSizeIco(resized);
  fs.writeFileSync(outIco, icoBuf);
  fs.writeFileSync(outFavicon, icoBuf);

  return { outPng512, outPng256, outIco, outFavicon };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  generate3dAppIcons().then((r) => {
    console.log('✅ Đã tạo trọn bộ Icon 3D:', r);
  });
}
