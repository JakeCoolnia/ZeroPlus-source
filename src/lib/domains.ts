/**
 * Turns pasted text or a block-list file into clean domain names.
 * Accepts one per line, comma/space separated lists, hosts files ("0.0.0.0 ads.example.com"),
 * adblock-style rules ("||ads.example.com^"), full URLs, and "#" / "!" comments.
 */
const DOMAIN_RE = /^(?=.{1,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/;
const HOSTS_IPS = new Set(['0.0.0.0', '127.0.0.1', '::', '::1', '255.255.255.255']);
const SKIP = new Set(['localhost', 'localhost.localdomain', 'local', 'broadcasthost', 'ip6-localhost', 'ip6-loopback']);

export function normalizeDomain(raw: string): string | null {
  let s = raw.trim().toLowerCase();
  if (!s) return null;
  s = s.replace(/^\|\|/, '').replace(/\^.*$/, '');           // adblock "||domain^"
  s = s.replace(/^[a-z][a-z0-9+.-]*:\/\//, '');                // scheme
  s = s.replace(/^[^@/]*@/, '');                               // user@
  s = s.split(/[/?#]/)[0];                                     // path, query, fragment
  s = s.replace(/:\d+$/, '');                                  // port
  s = s.replace(/^\*\./, '').replace(/\.$/, '');               // "*.x.com", trailing dot
  // oxlint-disable-next-line no-control-regex -- deliberately matches non-ASCII characters
  try { if (/[^\x00-\x7f]/.test(s)) s = new URL(`http://${s}`).hostname; } catch { /* keep as is */ }
  return s || null;
}

export interface ParsedDomains { valid: string[]; invalid: string[]; duplicates: number }

export function parseDomains(text: string): ParsedDomains {
  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicates = 0;
  for (let line of text.split(/\r?\n/)) {
    line = line.replace(/\s(#|!).*$/, '').trim();               // trailing comment
    if (!line || line.startsWith('#') || line.startsWith('!') || line.startsWith('[')) continue;
    // A line with no dot at all can't hold a domain: count it once, not once per word.
    if (!line.includes('.')) { if (invalid.length < 200) invalid.push(line); continue; }
    let tokens = line.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length > 1 && HOSTS_IPS.has(tokens[0])) tokens = tokens.slice(1); // hosts file
    for (const t of tokens) {
      if (HOSTS_IPS.has(t)) continue;
      const d = normalizeDomain(t);
      if (!d || SKIP.has(d)) continue;
      if (!DOMAIN_RE.test(d)) { if (invalid.length < 200) invalid.push(t); continue; }
      if (seen.has(d)) { duplicates++; continue; }
      seen.add(d);
      valid.push(d);
    }
  }
  return { valid, invalid, duplicates };
}
