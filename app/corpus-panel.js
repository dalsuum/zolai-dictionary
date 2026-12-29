import { readDrafts } from './drafts.js';
import { scan, reviewable } from './corpus.js';

export function mountCorpus(anchor, sync, review) {
  const root = document.createElement('details');
  root.className = 'container';
  root.style.paddingBlock = '1rem';
  root.innerHTML = `
    <summary style="cursor:pointer;font-weight:600">Hugging Face Corpus Import</summary>
    <p>Choose verses.jsonl or parallel.jsonl from Tedim-Bible-Corpus, or an OpenRouter drafts.jsonl file (32 MiB max).
    AI suggestions require human review. Review stays in this tab. Only individually published entries go live.</p>
    <input type="file" accept=".jsonl" aria-label="Tedim JSONL file">
    <p role="status"></p>
    <section hidden>
      <input class="input" type="search" placeholder="Filter words for review" aria-label="Filter words for review">
      <label>Minimum occurrences <input type="number" min="1" value="1" style="width:5rem"></label>
      <button class="btn btn-secondary" data-reset>Restore skipped</button>
      <div data-list></div>
      <button class="btn btn-secondary" data-prev>Previous</button>
      <span data-page></span>
      <button class="btn btn-secondary" data-next>Next</button>
    </section>`;
  anchor.before(root);
  const get = selector => root.querySelector(selector);
  const file = get('[type=file]'), search = get('[type=search]'), min = get('[type=number]');
  const status = get('[role=status]'), list = get('[data-list]');
  let result, base, keys = new Set(), page = 0;
  const skipped = new Set();
  function render() {
    if (!result) return;
    const candidates = reviewable(result.forms, base, keys);
    const filter = search.value.trim().toLowerCase().replace(/[‘’]/g, "'");
    const items = candidates.filter(x => !skipped.has(x.word) &&
      x.count >= Math.max(1, Number(min.value)) && x.word.includes(filter));
    status.textContent = [result.rows + ' rows', result.forms.length + ' distinct forms',
      candidates.length + ' for review', items.length + ' shown by filters'].join(' · ');
    const pages = Math.max(1, Math.ceil(items.length / 10));
    page = Math.min(page, pages - 1);
    get('[data-page]').textContent = ' ' + (page + 1) + ' / ' + pages + ' ';
    get('[data-prev]').disabled = !page;
    get('[data-next]').disabled = page + 1 === pages;
    list.replaceChildren();
    for (const item of items.slice(page * 10, page * 10 + 10)) {
      const row = document.createElement('article');
      row.style.cssText = 'padding:1rem 0;border-bottom:1px solid #8884;overflow-wrap:anywhere';
      row.innerHTML = '<strong></strong><p></p><button class="btn btn-primary btn-sm">Enrich</button> <button class="btn btn-secondary btn-sm">Skip</button>';
      row.querySelector('strong').textContent = item.word + ' · ' + item.count + ' occurrences';
      row.querySelector('p').textContent = item.ref + ' — ' + item.sentence;
      if (item.draft) {
        const d = item.draft;
        const note = document.createElement('p');
        note.textContent = 'AI · ' + d.status + ' · ' +
          (d.status === 'abstain' ? 'No suggestion' : d.en + ' / ' + d.my) + ' — ' + d.reason;
        row.querySelector('p').after(note);
        const evidence = document.createElement('details');
        evidence.innerHTML = '<summary>Compare parallel verses</summary>';
        for (const ex of item.examples) {
          const verse = document.createElement('p');
          verse.style.whiteSpace = 'pre-line';
          verse.textContent = [ex.id, ex.ctd, ex.eng, ex.mya].join('\n');
          evidence.append(verse);
        }
        note.after(evidence);
      }
      if (item.repair) row.querySelector('button').textContent = 'Review definition';
      row.querySelector('button').onclick = () => review(item);
      row.lastElementChild.onclick = () => { skipped.add(item.word); render(); };
      list.append(row);
    }
  }
  file.onchange = async () => {
    const input = file.files[0];
    if (!input) return;
    result = null;
    get('section').hidden = true;
    file.disabled = true;
    status.textContent = 'Checking dictionary and scanning Tedim text…';
    try {
      if (input.size > 32 * 1024 * 1024) throw Error('File exceeds 32 MiB.');
      const [words, ids, source] = await Promise.all([loadBase(), sync.serverKeys(), input.text()]);
      if (!root.isConnected) return;
      base = words;
      for (const key of ids) keys.add(key);
      skipped.clear();
      page = 0;
      search.value = '';
      min.value = 1;
      const first = JSON.parse(source.trim().split('\n',1)[0]);
      result = first?.format === 'zolai-draft-v1' ? readDrafts(source) : scan(source);
      render();
      get('section').hidden = false;
    } catch (err) {
      result = null;
      status.textContent = 'Import stopped. ' + err.message;
    } finally { file.disabled = false; file.value = ''; }
  };
  search.oninput = min.oninput = () => { page = 0; render(); };
  get('[data-reset]').onclick = () => { skipped.clear(); page = 0; render(); };
  get('[data-prev]').onclick = () => { page--; render(); };
  get('[data-next]').onclick = () => { page++; render(); };
  return {
    update(ids) { for (const key of ids) keys.add(key); render(); },
    remove() { root.remove(); },
  };
}

export async function loadBase() {
  const response = await fetch('/db/words.json', { cache: 'no-store' });
  if (!response.ok) throw Error('Cannot check base dictionary.');
  return response.json();
}
