// Compares two V8 heap snapshots of Zero+'s background process and lists what grew in between,
// by kind of object (e.g. "Timeout", "Array", "(closure)"), largest growth first.
// Used by soak.mjs at the end of a soak; can also be run by hand:
//   node test/soak/heap-diff.mjs <before.heapsnapshot> <after.heapsnapshot>
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Count and total own size of each kind of object in a snapshot. */
export function summarize(file) {
  const snap = JSON.parse(readFileSync(file, 'utf8'));
  const f = snap.snapshot.meta.node_fields;
  const types = snap.snapshot.meta.node_types[0];
  const step = f.length;
  const iType = f.indexOf('type'), iName = f.indexOf('name'), iSize = f.indexOf('self_size');
  const { nodes, strings } = snap;
  const by = new Map();
  let total = 0;
  for (let i = 0; i < nodes.length; i += step) {
    const type = types[nodes[i + iType]];
    if (type === 'hidden' || type === 'synthetic') continue;
    const name = type === 'object' || type === 'native' ? strings[nodes[i + iName]] : `(${type})`;
    const size = nodes[i + iSize];
    total += size;
    const e = by.get(name) ?? { count: 0, size: 0 };
    e.count++; e.size += size;
    by.set(name, e);
  }
  return { by, total };
}

/** Kinds of object that grew most between two snapshots. */
export function heapDiff(beforeFile, afterFile, top = 12) {
  const a = summarize(beforeFile), b = summarize(afterFile);
  const rows = [];
  for (const [name, e] of b.by) {
    const o = a.by.get(name) ?? { count: 0, size: 0 };
    if (e.size !== o.size || e.count !== o.count) rows.push({ name, count: e.count - o.count, size: e.size - o.size, now: e.size });
  }
  rows.sort((x, y) => y.size - x.size);
  return { before: a.total, after: b.total, grew: rows.slice(0, top) };
}

export function formatDiff(d) {
  const kb = (n) => `${n >= 0 ? '+' : ''}${(n / 1024).toFixed(1)} KB`;
  return [
    `Background process JS heap: ${(d.before / 1048576).toFixed(1)} → ${(d.after / 1048576).toFixed(1)} MB`,
    'Grew most (kind of object: change in size, change in count):',
    ...d.grew.map((r) => `  ${r.name.slice(0, 60).padEnd(60)} ${kb(r.size).padStart(11)}  ${r.count >= 0 ? '+' : ''}${r.count}`),
  ].join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [before, after] = process.argv.slice(2);
  if (!before || !after) { console.error('Usage: node test/soak/heap-diff.mjs <before.heapsnapshot> <after.heapsnapshot>'); process.exit(2); }
  console.log(formatDiff(heapDiff(before, after)));
}
