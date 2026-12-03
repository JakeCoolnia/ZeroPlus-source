'use strict';
/**
 * Wake-on-LAN: sends the standard "magic packet" (6 × 0xFF, then the MAC address 16 times) as a
 * UDP broadcast on every local IPv4 network, on ports 9 and 7. The device must be on the same
 * home network and have Wake-on-LAN turned on (usually only works over Ethernet).
 */
const dgram = require('dgram');
const os = require('os');

function parseMac(mac) {
  const hex = String(mac ?? '').replace(/[^0-9a-f]/gi, '');
  if (hex.length !== 12) throw new Error('That device has no valid MAC address.');
  return Buffer.from(hex, 'hex');
}

function magicPacket(mac) {
  const m = parseMac(mac);
  const buf = Buffer.alloc(6 + 16 * 6, 0xff);
  for (let i = 0; i < 16; i++) m.copy(buf, 6 + i * 6);
  return buf;
}

/** Broadcast address for each local IPv4 network (e.g. 192.168.4.255), plus the global one. */
function broadcastAddresses() {
  const out = new Set(['255.255.255.255']);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list ?? []) {
      if (ni.family !== 'IPv4' || ni.internal || !ni.netmask) continue;
      const ip = ni.address.split('.').map(Number), mask = ni.netmask.split('.').map(Number);
      out.add(ip.map((o, i) => (o | (~mask[i] & 255)) & 255).join('.'));
    }
  }
  return [...out];
}

function wakeOnLan(mac) {
  const packet = magicPacket(mac);
  const targets = broadcastAddresses();
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    let sent = 0, pending = targets.length * 2;
    const done = () => { if (--pending === 0) { sock.close(); if (sent) resolve({ sent }); else reject(new Error('Couldn’t send the wake-up signal on this network.')); } };
    sock.on('error', (e) => { try { sock.close(); } catch { /* closed */ } reject(e); });
    sock.bind(() => {
      try {
        sock.setBroadcast(true);
        for (const addr of targets) {
          for (const port of [9, 7]) sock.send(packet, port, addr, (err) => { if (!err) sent++; done(); });
        }
      } catch (e) {
        // A throw here would otherwise escape as an uncaught exception in the main process.
        try { sock.close(); } catch { /* closed */ }
        reject(e);
      }
    });
  });
}

module.exports = { wakeOnLan, magicPacket, broadcastAddresses };
