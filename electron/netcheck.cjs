'use strict';
// Troubleshooting's "PC connection check": can this PC look up and reach eero's API and two
// well-known sites? Each target reports its DNS and HTTPS times, or what failed.
const dns = require('dns').promises;

const TARGETS = [
  { label: 'eero cloud API', host: 'api-user.e2ro.com', url: 'https://api-user.e2ro.com/2.2/' },
  { label: 'Cloudflare', host: 'one.one.one.one', url: 'https://one.one.one.one/' },
  { label: 'Google', host: 'www.google.com', url: 'https://www.google.com/generate_204' },
];

async function netcheck() {
  return Promise.all(
    TARGETS.map(async (t) => {
      const r = { label: t.label, host: t.host, address: null, dnsMs: null, httpMs: null, ok: false, error: null };
      try {
        const s = performance.now();
        const a = await dns.lookup(t.host);
        r.dnsMs = Math.round(performance.now() - s);
        r.address = a.address;
      } catch {
        r.error = 'DNS lookup failed';
        return r;
      }
      try {
        const s = performance.now();
        await fetch(t.url, { method: 'GET', signal: AbortSignal.timeout(8000) });
        r.httpMs = Math.round(performance.now() - s);
        r.ok = true;
      } catch {
        r.error = 'HTTPS request failed';
      }
      return r;
    }),
  );
}

module.exports = { netcheck };
