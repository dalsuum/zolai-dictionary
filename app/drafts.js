import { scan, keyOf } from './corpus.js';

export const parts = [0,1,2,3,4,5,6,7,19,-1];

export function validateDraft(d) {
  if (!parts.includes(d?.pos) || !['suggestion','uncertain','abstain'].includes(d.status))
    throw Error('Invalid draft classification.');
  for (const value of [d.en,d.my,d.reason]) {
    if (typeof value !== 'string' || value.length > 500 || /[<>\x00-\x1f]/.test(value))
      throw Error('Invalid definition or review note.');
  }
  if (d.status !== 'abstain' && (!/[a-z]/i.test(d.en) || !/[\u1000-\u1021]/.test(d.my)))
    throw Error('Expected English and Myanmar text.');
  return { en:d.en, my:d.my, pos:d.pos, status:d.status, reason:d.reason };
}

export function readDrafts(source) {
  const seen = new Set();
  const rows = source.trim().split('\n');
  if (rows.length > 100) throw Error('Use a single pilot file of up to 100 drafts.');
  const forms = rows.map(line => {
    const {format,word,count,examples,draft} = JSON.parse(line);
    if (format !== 'zolai-draft-v1' || typeof word !== 'string' || keyOf(word) !== word ||
        seen.has(word) || !Number.isSafeInteger(count) || count < 1 ||
        !Array.isArray(examples) || !examples.length || examples.length > 5)
      throw Error('Invalid or duplicate draft.');
    seen.add(word);
    for (const ex of examples) {
      if (![ex.id,ex.ctd,ex.eng,ex.mya].every(v => typeof v === 'string' && v.length <= 2000) ||
          !scan(JSON.stringify(ex)).forms.some(f => f.word === word))
        throw Error('Draft context does not match the headword.');
    }
    return {word,count,ref:examples[0].id,sentence:examples[0].ctd,examples,draft:validateDraft(draft)};
  });
  return {rows:forms.length,forms};
}
