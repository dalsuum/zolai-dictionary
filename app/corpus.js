export const keyOf = word => word.normalize('NFC').toLowerCase()
  .replace(/[‘’ʼ]/g, "'").replace(/[‐‑]/g, '-');

export function scan(source) {
  const forms = new Map();
  let rows = 0, tokens = 0;
  for (const [i, line] of source.split('\n').entries()) {
    if (!line.trim()) continue;
    let row;
    try { row = JSON.parse(line.trim()); } catch {}
    if (typeof row?.ctd !== 'string' || !row.ctd.trim() || row.ctd.length > 20000)
      throw Error('Expected a Tedim ctd string at line ' + (i + 1));
    rows++;
    const ref = String(row.id ?? i + 1).slice(0, 60);
    const sentence = row.ctd.trim();
    for (const [word] of keyOf(sentence).matchAll(/[\p{L}\p{M}]+(?:['-][\p{L}\p{M}]+)*/gu)) {
      if (!/^[a-zà-öø-ÿ][a-zà-öø-ÿ'-]{0,99}$/.test(word)) continue;
      tokens++;
      if (!forms.has(word)) forms.set(word, { word, count: 0, ref, sentence });
      forms.get(word).count++;
      if (forms.size > 100000) throw Error('Split the file into smaller sections.');
    }
  }
  if (!tokens) throw Error('No eligible Tedim words found.');
  return { rows, tokens, forms: [...forms.values()].sort((a,b) =>
    b.count - a.count || a.word.localeCompare(b.word)) };
}

export function missing(forms, base, overlay) {
  if (!base.length || base.some(w => !w?.word)) throw Error('Dictionary unavailable.');
  const known = new Set(base.map(w => keyOf(w.word.trim())));
  for (const key of overlay) known.add(keyOf(key.trim()));
  return forms.filter(f => !known.has(f.word));
}

// Check every supported spelling in the transaction, including hidden records.
export async function requireAbsent(transaction, reference, key) {
  const [first, ...rest] = key.split("'");
  if (rest.length > 4) throw Error("Too many apostrophes.");
  const variants = rest.reduce((list, part) =>
    list.flatMap(prefix => ["'", '’'].map(mark => prefix + mark + part)), [first]);
  for (const variant of variants) {
    if ((await transaction.get(reference(variant))).exists())
      throw Error('An entry already exists. Refresh the review list.');
  }
}

// Only explicitly flagged, empty base entries can receive a repair draft.
// Always exclude published or hidden overlays, including apostrophe variants.
export function reviewable(forms, db, overlay) {
  const blocked = new Set([...overlay].map(keyOf));
  const absent = new Set(missing(forms, db.words, blocked).map(f => f.word));
  const pending = new Map();
  for (const row of db.senses) {
    const key = keyOf(row.word);
    if (row.sense) blocked.add(key);
    if (row.wseq === 0 && row.needsReview === true) pending.set(key,row);
  }
  return forms.flatMap(item => {
    if (blocked.has(item.word)) return [];
    if (absent.has(item.word)) return [item];
    const base = pending.get(item.word);
    return item.draft && base ? [{...item, repair:base.word, originalExample:base.displayExample || base.exam}] : [];
  });
}
