'use strict';
/**
 * eero's release notes for eeroOS ("manifest"): a public JSON file on eeroassets.com that eero's
 * /updates answer points to. It holds the newest version and a history of earlier ones:
 *   { target: { title, os_version, release_date, features: [...] }, history: [ ...same... ] }
 * The feature list mixes real changes with two fixed lines (download size, memory impact).
 */

const SIZE_RE = /^update file size/i;
const IMPACT_RE = /^impact to memory/i;

/** Only eero's own asset host (or, for tests, the fake eero server on this PC). */
function notesAllowed(url, testBase) {
  if (typeof url !== 'string') return false;
  if (/^https:\/\/eeroassets\.com\//i.test(url)) return true;
  return !!testBase && url.startsWith(`${testBase}/__assets/`);
}

async function fetchNotes(url, testBase) {
  if (!notesAllowed(url, testBase)) throw new Error('Only eero release notes can be fetched.');
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Release notes unavailable (HTTP ${res.status}).`);
  return res.json();
}

/** The real changes in one version's notes (no download size or memory lines). */
function highlights(entry) {
  const arr = Array.isArray(entry?.features) ? entry.features : [];
  return arr.filter((x) => typeof x === 'string' && x.trim() && !SIZE_RE.test(x) && !IMPACT_RE.test(x)).map((x) => x.trim().slice(0, 300));
}

module.exports = { notesAllowed, fetchNotes, highlights };
