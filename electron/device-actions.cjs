'use strict';
/**
 * The buttons on a "New device joined" alert: Pause it (turn its internet off straight away, with
 * an Unpause button on the alert that confirms it) and Show device (open Zero+ on its panel).
 *
 * Pausing uses the same requests as the device panel: /2.3 first (/2.2 answers 200 and ignores
 * the change), then the device's own address, moving on only when eero says an address doesn't
 * exist (404/405).
 */

const MAC_RE = /^[0-9a-f]{2}([:-]?[0-9a-f]{2}){5}$/i;
const NID_RE = /^\d{1,20}$/;
const URL_RE = /^\/2\.\d\/networks\/\d+\/devices\/[^/?#\s]{1,120}$/;

/** Only a device the monitor described properly gets buttons. */
function cleanDevice(d) {
  if (!d || typeof d !== 'object') return null;
  const nid = String(d.nid ?? '');
  const mac = String(d.mac ?? '');
  if (!NID_RE.test(nid) || !MAC_RE.test(mac)) return null;
  return {
    nid, mac,
    url: typeof d.url === 'string' && URL_RE.test(d.url) ? d.url : null,
    name: typeof d.name === 'string' && d.name.trim() ? d.name.trim().slice(0, 80) : 'The device',
  };
}

/** Where "Show device" opens: the Devices page with this device's panel (see showWindow). */
const focusTarget = (mac) => `devices~${mac}`;

/**
 * client: the eero client; notify(title, body, page, extra): a desktop notification (extra.buttons
 * adds buttons); record(entry): the alert history; show(target): open the window on a page;
 * onChanged(): the network changed behind the page's back, so open windows refresh.
 */
function createDeviceActions({ client, notify, record, show, onChanged }) {
  async function setPaused(dev, paused) {
    const paths = [`/2.3/networks/${dev.nid}/devices/${dev.mac}`, ...(dev.url ? [dev.url] : [])];
    for (const p of paths) {
      try {
        await client.request('PUT', p, { body: { paused } });
        return true;
      } catch (e) {
        if (e?.status === 404 || e?.status === 405) continue;
        return false;
      }
    }
    return false;
  }

  function say(title, body, extra) {
    record?.({ kind: 'device', title, body, page: 'devices' });
    notify(title, body, focusTarget(extra.mac), extra.buttons ? { buttons: extra.buttons } : undefined);
  }

  async function pause(dev) {
    const ok = await setPaused(dev, true);
    if (ok) say(`Paused ${dev.name}`, 'Its internet is off until you unpause it.', { mac: dev.mac, buttons: [{ text: 'Unpause', run: () => unpause(dev) }] });
    else say(`Couldn’t pause ${dev.name}`, 'eero didn’t accept it. Pause it in Zero+ or the eero app.', { mac: dev.mac });
    if (ok) onChanged?.();
    return ok;
  }

  async function unpause(dev) {
    const ok = await setPaused(dev, false);
    if (ok) say(`${dev.name} is back online`, 'You unpaused it, so its internet is on again.', { mac: dev.mac });
    else say(`Couldn’t unpause ${dev.name}`, 'eero didn’t accept it. Unpause it in Zero+ or the eero app.', { mac: dev.mac });
    if (ok) onChanged?.();
    return ok;
  }

  /** The buttons for a new device's alert, or none if the device isn't described properly. */
  function buttonsFor(device) {
    const dev = cleanDevice(device);
    if (!dev) return [];
    return [
      { text: 'Pause it', run: () => pause(dev).catch(() => {}) },
      { text: 'Show device', run: () => show(focusTarget(dev.mac)) },
    ];
  }

  return { buttonsFor, pause, unpause };
}

module.exports = { createDeviceActions, cleanDevice, focusTarget };
