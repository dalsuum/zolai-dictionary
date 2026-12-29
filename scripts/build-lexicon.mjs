import { readFileSync, writeFileSync } from 'node:fs';
import { parseSense } from '../app/utils.js';
const db = JSON.parse(readFileSync(new URL('../db/words.json', import.meta.url)));
const lexicon = new Map();
for (const row of db.senses) {
  const key = row.word.toLowerCase();
  if (row.wseq === 0 && row.sense && !row.needsReview && !lexicon.has(key)) lexicon.set(key, parseSense(row.sense).definition);
}
writeFileSync(new URL('../functions/lexicon.json', import.meta.url), JSON.stringify([...lexicon]));
