'use strict';
/**
 * Draws the installer's welcome/finish sidebar (164 × 314 BMP, the size NSIS expects) from HTML,
 * so the setup wizard matches the app. Run with:  npx electron build/make-installer-art.cjs
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const W = 164, H = 314;
const BOLT = '55.6,18 30,54.8 47.6,54.8 41.2,82 70,43.6 52.4,43.6 62.8,18';
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
  body { background: radial-gradient(220px 200px at 30% 22%, rgba(40,140,255,.32), transparent 70%),
                     radial-gradient(180px 160px at 90% 100%, rgba(255,210,63,.10), transparent 70%), #050608;
         font-family: 'Segoe UI', Arial, sans-serif; color: #f3f5fb; display: flex; flex-direction: column; align-items: center; }
  svg.mesh { position: absolute; inset: 0; }
  .logo { margin-top: 64px; position: relative; }
  .name { margin-top: 14px; font-size: 30px; font-weight: 800; letter-spacing: -1px; position: relative; }
  .tag { margin-top: 6px; font-size: 11px; color: #9aa3b8; border: 1px solid #3a4258; border-radius: 99px; padding: 1px 9px; position: relative; }
  .line { position: absolute; bottom: 26px; left: 0; right: 0; text-align: center; font-size: 10.5px; line-height: 1.45; color: #8f98ad; }
  .line b { color: #7cc6ff; font-weight: 600; }
</style></head><body>
  <svg class="mesh" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <g stroke="#a0b4ff" stroke-opacity=".13" stroke-width="1" fill="none"><path d="M10 40 L60 20 L120 50 L150 30 M60 20 L80 120 L120 50 M80 120 L140 160 M80 120 L30 170 L70 230 L140 160"/></g>
    <g fill="#bed0ff" fill-opacity=".35"><circle cx="10" cy="40" r="2"/><circle cx="60" cy="20" r="2"/><circle cx="120" cy="50" r="2"/><circle cx="150" cy="30" r="2"/><circle cx="80" cy="120" r="2"/><circle cx="140" cy="160" r="2"/><circle cx="30" cy="170" r="2"/><circle cx="70" cy="230" r="2"/></g>
  </svg>
  <svg class="logo" width="76" height="76" viewBox="0 0 100 100">
    <defs><linearGradient id="f" x1="0" y1="0.18" x2="0" y2="0.82"><stop offset="0" stop-color="#46aaff"/><stop offset="1" stop-color="#1469ff"/></linearGradient></defs>
    <rect width="100" height="100" rx="22" fill="#08090c" stroke="#1d2333" stroke-width="2"/>
    <polygon points="${BOLT}" fill="url(#f)" stroke="#ffd23f" stroke-width="4.5" stroke-linejoin="round"/>
  </svg>
  <div class="name">Zero+</div>
  <div class="tag">for eero</div>
  <div class="line">Your eero network,<br><b>on your desktop.</b></div>
</body></html>`;

/** 24-bit bottom-up BMP from BGRA pixels. */
function toBmp(bgra, w, h) {
  const row = Math.ceil((w * 3) / 4) * 4;
  const size = 54 + row * h;
  const b = Buffer.alloc(size);
  b.write('BM', 0); b.writeUInt32LE(size, 2); b.writeUInt32LE(54, 10);
  b.writeUInt32LE(40, 14); b.writeInt32LE(w, 18); b.writeInt32LE(h, 22);
  b.writeUInt16LE(1, 26); b.writeUInt16LE(24, 28); b.writeUInt32LE(row * h, 34);
  b.writeInt32LE(2835, 38); b.writeInt32LE(2835, 42);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4, dst = 54 + y * row;
    for (let x = 0; x < w; x++) {
      b[dst + x * 3] = bgra[src + x * 4];
      b[dst + x * 3 + 1] = bgra[src + x * 4 + 1];
      b[dst + x * 3 + 2] = bgra[src + x * 4 + 2];
    }
  }
  return b;
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true, frame: false, webPreferences: { offscreen: true } });
  win.webContents.setZoomFactor(1);
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 400));
  const img = (await win.webContents.capturePage()).resize({ width: W, height: H, quality: 'best' });
  const { width, height } = img.getSize();
  const bmp = toBmp(img.toBitmap(), width, height);
  for (const name of ['installerSidebar.bmp', 'uninstallerSidebar.bmp']) fs.writeFileSync(path.join(__dirname, name), bmp);
  fs.writeFileSync(path.join(__dirname, 'installerSidebar-preview.png'), img.toPNG());
  console.log(`wrote ${width}x${height} sidebar images`);
  app.quit();
});
