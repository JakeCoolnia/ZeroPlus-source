'use strict';
/**
 * Renders GitHub's social preview image (1280 × 640 PNG) for the repo: shown when the repo link
 * is shared on Discord, Reddit, X and so on. Run with:  npx electron github-page/make-social-preview.cjs
 * Upload the result on GitHub: repo → Settings → General → Social preview.
 */
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const W = 1280, H = 640;
const shot = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'docs', 'screenshots', 'overview.png')).toString('base64');
const BOLT = '55.6,18 30,54.8 47.6,54.8 41.2,82 70,43.6 52.4,43.6 62.8,18';
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
  body { position: relative; font-family: 'Segoe UI', Arial, sans-serif; color: #f3f5fb;
    background: radial-gradient(760px 520px at 12% 18%, rgba(40,140,255,.30), transparent 65%),
                radial-gradient(620px 460px at 100% 100%, rgba(255,210,63,.10), transparent 65%), #050608; }
  .mesh { position: absolute; inset: 0; }
  .left { position: absolute; left: 72px; top: 0; bottom: 0; width: 540px; display: flex; flex-direction: column; justify-content: center; }
  .brand { display: flex; align-items: center; gap: 22px; }
  .name { font-size: 96px; font-weight: 800; letter-spacing: -3px; line-height: 1; }
  .tag { display: inline-block; margin-top: 10px; font-size: 20px; color: #9aa3b8; border: 2px solid #3a4258; border-radius: 99px; padding: 2px 14px; }
  .headline { margin-top: 34px; font-size: 40px; font-weight: 700; line-height: 1.15; letter-spacing: -0.8px; }
  .headline em { font-style: normal; background: linear-gradient(90deg, #46aaff, #8ccfff 70%, #ffd23f); -webkit-background-clip: text; background-clip: text; color: transparent; }
  .chips { margin-top: 28px; display: flex; flex-wrap: wrap; gap: 10px; max-width: 520px; }
  .chip { font-size: 17px; color: #c9d1e3; background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.09); border-radius: 99px; padding: 6px 14px; }
  .foot { margin-top: 30px; font-size: 16px; color: #7d869c; }
  .shot { position: absolute; left: 660px; top: 92px; width: 760px; border-radius: 16px; overflow: hidden;
    border: 1px solid rgba(160,180,255,.18); box-shadow: 0 30px 80px -20px rgba(0,0,0,.9), 0 0 60px -10px rgba(40,140,255,.35);
    transform: perspective(1600px) rotateY(-12deg) rotateX(3deg); transform-origin: left center; }
  .shot img { display: block; width: 100%; }
  .fade { position: absolute; right: 0; top: 0; bottom: 0; width: 140px; background: linear-gradient(90deg, transparent, #050608); }
</style></head><body>
  <svg class="mesh" width="${W}" height="${H}">
    <g stroke="#a0b4ff" stroke-opacity=".10" stroke-width="1.2" fill="none"><path d="M40 560 L180 610 L330 540 L480 600 M180 610 L250 470 L330 540 M60 60 L210 30 L340 90"/></g>
    <g fill="#bed0ff" fill-opacity=".3"><circle cx="40" cy="560" r="3"/><circle cx="180" cy="610" r="3"/><circle cx="330" cy="540" r="3"/><circle cx="480" cy="600" r="3"/><circle cx="250" cy="470" r="3"/><circle cx="60" cy="60" r="3"/><circle cx="210" cy="30" r="3"/><circle cx="340" cy="90" r="3"/></g>
  </svg>
  <div class="shot"><img src="${shot}"></div>
  <div class="fade"></div>
  <div class="left">
    <div class="brand">
      <svg width="112" height="112" viewBox="0 0 100 100">
        <defs><linearGradient id="f" x1="0" y1="0.18" x2="0" y2="0.82"><stop offset="0" stop-color="#46aaff"/><stop offset="1" stop-color="#1469ff"/></linearGradient></defs>
        <rect width="100" height="100" rx="22" fill="#08090c" stroke="#1d2333" stroke-width="2"/>
        <polygon points="${BOLT}" fill="url(#f)" stroke="#ffd23f" stroke-width="4.5" stroke-linejoin="round"/>
      </svg>
      <div><div class="name">Zero+</div><div class="tag">for eero</div></div>
    </div>
    <div class="headline">Your eero network,<br><em>on your desktop.</em></div>
    <div class="chips">
      <span class="chip">📱 Devices</span><span class="chip">🗺️ Network map</span><span class="chip">📶 Signal</span>
      <span class="chip">⚙️ Every setting</span><span class="chip">🩺 Troubleshooting</span><span class="chip">🔔 Alerts</span>
    </div>
    <div class="foot">Free for Windows 10 &amp; 11 · Unofficial, not affiliated with eero</div>
  </div>
</body></html>`;

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: W, height: H, useContentSize: true, frame: false, webPreferences: { offscreen: true } });
  win.webContents.setZoomFactor(1);
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 800));
  const img = (await win.webContents.capturePage()).resize({ width: W, height: H, quality: 'best' });
  const out = path.join(__dirname, 'social-preview.png');
  fs.writeFileSync(out, img.toPNG());
  console.log(`wrote ${out} (${img.getSize().width}x${img.getSize().height}, ${Math.round(fs.statSync(out).size / 1024)} KB)`);
  app.quit();
});
