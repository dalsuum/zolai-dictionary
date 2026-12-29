import { escapeRegex, sanitize } from './utils.js';
import { links } from './example-links.js';

// Phrase hints are scoped to this example, never definitions of the headword.
const phrases = new Map([
  ['lai-un', ['after that ye were come forth out of Egypt', 'ye were']],
  ['lai-atpa', ['Seraiah was the scribe', 'scribe']],
  ['lai-atte', ['the sons of Shisha, scribes', 'scribes']],
  ['lai-ah', ['The Emims dwelt therein in times past', 'in times past']],
  ['lai-in', ['When the Almighty was yet with me', 'When']],
  ['lai-inah', ['as I wrote afore', 'wrote']],
]);

function terms(query) {
  return Array.from(query.matchAll(/"([^"]+)"|(\S+)/g), m => (m[1] ?? m[2]).trim())
    .filter(t => t && t.length <= 100);
}

function whole(phrase) {
  return new RegExp('(?<![\\p{L}\\p{M}\\p{N}])' + escapeRegex(phrase) +
    '(?![\\p{L}\\p{M}\\p{N}])', 'giu');
}

function equivalents(word, definition, english) {
  const key = word.toLowerCase();
  const hint = phrases.get(key);
  if (hint && english.includes(hint[0])) return [hint[1]];
  // A verse excerpt is not a gloss. Never split it into individual keywords.
  const labels = definition.split('/').map(x => x.trim());
  const variants = labels.flatMap(x => {
    if (!/^[a-z]{3,}$/i.test(x) || /s$/i.test(x)) return [x];
    const plural = /[^aeiou]y$/i.test(x) ? x.slice(0,-1)+'ies' : x + (/([xz]|ch|sh)$/i.test(x) ? 'es' : 's');
    return [x, plural];
  });
  const glosses = definition.length <= 70 && !/[,;:!?]/.test(definition)
    ? variants.map(x => x.trim().replace(/^to\s+/i,'').replace(/\s*\([^)]*\)$/,'').trim())
      .filter(x => x && x.split(/\s+/).length <= 2 && whole(x).test(english))
    : [];
  if (glosses.length && definition.split(/\s+/).length <= 10) return [...new Set(glosses)];
  const candidate = links.get(key);
  return candidate ? [candidate] : [];
}

export function highlightEnglish(english, query, word, definition, tedim) {
  const tokens = terms(query);
  const matches = [];
  const add = (pattern, paired) => {
    for (const m of english.matchAll(pattern))
      matches.push({start:m.index,end:m.index+m[0].length,paired});
  };
  const lookup = pairedQueries(word, definition, query);
  if ((lookup.tedim !== query || tokens.some(t => word.toLowerCase().includes(t.toLowerCase()))) &&
      whole(word).test(tedim)) {
    for (const phrase of equivalents(word,definition,english)) add(whole(phrase),true);
  }
  for (const token of tokens) add(new RegExp(escapeRegex(token),'gi'),false);
  // Match raw text and escape each slice once, including matches inside HTML-like input.
  matches.sort((a,b)=>a.start-b.start || b.end-a.end);
  let html = '', cursor = 0;
  for (const {start,end,paired} of matches) {
    if (start < cursor) continue;
    html += sanitize(english.slice(cursor,start));
    html += paired ? '<mark title="Suggested English equivalent">' : '<mark>';
    html += sanitize(english.slice(start,end)) + '</mark>';
    cursor = end;
  }
  return html + sanitize(english.slice(cursor));
}

// Link a headword to its primary English label when the entry lists synonyms.
// Avoid treating verse fragments or words inside unrelated sentences as aliases.
export function pairedQueries(word, definition, query) {
  const defaults = { tedim: query, english: query };
  const labels = definition.split(/\s+\/\s+/);
  if (!query || !labels.every(x => /^[a-z]+(?: [a-z]+)?$/i.test(x)))
    return defaults;
  const key = query.replace(/^"([^"]+)"$/, '$1').toLowerCase();
  if (word.toLowerCase() === key)
    return { tedim: query, english: '"' + labels[0] + '"' };
  if (labels.some(x => x.toLowerCase() === key))
    return { tedim: '"' + word + '"', english: query };
  return defaults;
}
