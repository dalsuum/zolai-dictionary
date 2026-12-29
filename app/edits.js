/** Only these dictionary fields may cross the public/private boundary. */
export function publicEdit(input) {
  const word = input.word.trim().normalize('NFC');
  if (!/^[a-zA-ZÀ-ÖØ-öø-ÿ][a-zA-ZÀ-ÖØ-öø-ÿ ’'-]{0,99}$/.test(word)) {
    throw new Error('Use a Zolai headword of up to 100 letters, spaces, apostrophes or hyphens.');
  }
  if (input.deleted === true) {
    return { word, deleted: true, wrte: 0, senseEn: '', senseMy: '', exam: '', notes: '' };
  }
  const wrte = input.wrte ?? 0;
  if (![0,1,2,3,4,5,6,7,19].includes(wrte)) throw new Error('Invalid part of speech.');
  const edit = { word, deleted: false, wrte };
  for (const [field, limit] of Object.entries({ senseEn: 1000, senseMy: 1000, exam: 4000, notes: 2000 })) {
    const value = (input[field] ?? '').trim();
    if (value.length > limit) throw new Error(field + ' is too long.');
    edit[field] = value;
  }
  if (!edit.senseEn) throw new Error('An English meaning is required.');
  return edit;
}

export function revisionPair(input, actor, revision, timestamp) {
  const edit = publicEdit(input);
  const key = edit.word.toLowerCase();
  return {
    key,
    published: { ...edit, revision, editedAt: timestamp },
    audit: { key, actor, at: timestamp, deleted: edit.deleted },
  };
}
