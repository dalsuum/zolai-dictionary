import { highlightEnglish, pairedQueries } from './example-highlight.js';
import { DictionaryService } from './dictionary.js';
import { debounce, sanitize, parseSense, parseExam, truncate, escapeRegex, MAX_QUERY_LENGTH } from './utils.js';

// FirestoreSync is loaded lazily — it pulls in the Firebase SDK (~150KB)
// which we don't want blocking initial paint on mobile / slow connections.
let fsync = null;
async function loadFirestoreSync() {
  if (fsync) return fsync;
  const { FirestoreSync } = await import('./firestore-sync.js?v=2');
  fsync = new FirestoreSync();
  return fsync;
}

// ── POS palette ──────────────────────────────────────────────────────────────
const POS_PAL = {
   0:{bg:'#E1F5EE',text:'#085041',bd:'#9FE1CB'},
   1:{bg:'#E6F1FB',text:'#0C447C',bd:'#B5D4F4'},
   2:{bg:'#FAEEDA',text:'#633806',bd:'#FAC775'},
   3:{bg:'#FAECE7',text:'#4A1B0C',bd:'#F5C4B3'},
   4:{bg:'#F1EFE8',text:'#2C2C2A',bd:'#D3D1C7'},
   5:{bg:'#F1EFE8',text:'#2C2C2A',bd:'#D3D1C7'},
   6:{bg:'#EEEDFE',text:'#26215C',bd:'#CECBF6'},
   7:{bg:'#FCEBEB',text:'#501313',bd:'#F7C1C1'},
  19:{bg:'#EAF3DE',text:'#173404',bd:'#C0DD97'},
};
const pal = id => POS_PAL[id] ?? POS_PAL[0];

// ── State ─────────────────────────────────────────────────────────────────────
const svc      = new DictionaryService();
let selected   = null;
let query      = '';
let browsePage = 0;
let wikiCache  = {};
const aiCache = new Map();
const aiLoading = new Set();
const PAGE_SZ  = 80;

// ── DOM ───────────────────────────────────────────────────────────────────────
const $app   = document.getElementById('app');
const $toast = document.getElementById('toast');
let toastTimer;

// ── Progress ──────────────────────────────────────────────────────────────────
function setProgress(msg, pct) {
  const $b = document.getElementById('bootBar');
  const $s = document.getElementById('bootStatus');
  if ($b) $b.style.width = pct + '%';
  if ($s) $s.textContent = msg;
}
function showBootError(msg) {
  const $s = document.getElementById('bootScreen');
  if ($s) $s.innerHTML = `
    <div class="boot-brand">Zo<em>lai</em></div>
    <div class="boot-error">${sanitize(msg)}</div>
    <button class="btn btn-primary" id="retryBoot">Retry</button>`;
  $s.querySelector("#retryBoot").addEventListener("click", () => location.reload());
}

import { countSearch, countView } from './metrics.js';
import { aiEnabled, requestContext } from './context.js';

// ── Boot ──────────────────────────────────────────────────────────────────────
async function boot() {
  try {
    // ── Phase 1: Load core dictionary data (blocking) ─────────────────────
    // This is the only thing the user truly needs to see the app working.
    // IndexedDB cache makes repeat visits < 100ms; first visit is the
    // 4.6MB words.json download.
    await svc.init((msg, pct) => setProgress(msg, pct));

    // Render the UI IMMEDIATELY — Firestore sync happens in background below
    document.getElementById('navMeta').textContent =
      `${svc.wordCount.toLocaleString()} words · Tedim · English · မြန်မာ`;
    renderPage();

    // ── Phase 2: Background sync (non-blocking) ────────────────────────────
    // Firebase SDK is ~150KB — defer it until AFTER the user can see the app.
    // Use requestIdleCallback so it loads during a quiet moment, falling back
    // to setTimeout for browsers (Safari) without that API.
    const idle = window.requestIdleCallback || (cb => setTimeout(cb, 200));
    idle(async () => {
      try {
        const fs = await loadFirestoreSync();

        // Subscribe to live updates from admin sessions — propagates within ~1s
        fs.startListening(edits => {
          svc.applyOverlay(edits);
          renderList();
          if (selected)     renderDetail(selected);
        });
      } catch (err) {
        console.warn('[boot] Firestore sync unavailable:', err.message);
      }
    });

  } catch (err) {
    showBootError(`Failed to load: ${err.message}`);
  }
}

// ── Page scaffold ─────────────────────────────────────────────────────────────
function renderPage() {
  const prefs  = svc.getPrefs();
  $app.innerHTML = `
    <div class="container">
      <div class="search-wrap">
        <input class="search-input" id="searchInput" type="search"
               placeholder="Search Zolai, English, or Myanmar — multiple words OK"
               value="${sanitize(query)}" autocomplete="off" aria-label="Search"
               maxlength="200" />
        <div class="search-meta">
          <span class="muted" id="searchCount"></span>
          <div class="toggle-row">
            <label class="toggle" aria-label="Toggle images">
              <input type="checkbox" id="imgToggle" ${prefs.showImages ? 'checked' : ''} />
              <span class="toggle-track"></span>
            </label>
            <span class="toggle-label">Images</span>
          </div>
        </div>
      </div>
      <div class="layout">
        <div id="listPane"></div>
        <div id="detailPane"></div>
      </div>
    </div>`;

  // Search
  document.getElementById('searchInput').addEventListener(
    'input', debounce(e => {
      // Cap query length — defends against DoS via massive regex patterns
      query = String(e.target.value ?? '').slice(0, MAX_QUERY_LENGTH);
      browsePage = 0; renderList();
      if (query.trim().length >= 2) countSearch();
    }, 200)
  );
  // Images toggle
  document.getElementById('imgToggle').addEventListener('change', e => {
    svc.setPrefs({ showImages: e.target.checked });
    if (selected) renderDetail(selected);
  });

  renderList();
  renderDetail(null);
}

// ── Highlight ─────────────────────────────────────────────────────────────────
// SECURITY: text is sanitized FIRST (HTML entities), then we wrap matches
// in <mark>. This is the only intentional non-sanitized HTML insertion in
// the app. The <mark> tags have no attributes, so injection is impossible.
function hl(text, q) {
  const safe = sanitize(text ?? '');
  if (!q || !q.trim()) return safe;

  // Split query into terms (respecting "quoted phrases")
  const terms = [];
  const re = /"([^"]+)"|(\S+)/g;
  let m;
  while ((m = re.exec(q)) !== null) {
    const t = (m[1] ?? m[2]).trim();
    // Skip ultra-short or empty terms; cap individual term length
    if (t && t.length <= 100) terms.push(t);
  }
  if (!terms.length) return safe;

  // Build a single combined regex so highlights don't overlap.
  // escapeRegex prevents users from injecting regex syntax.
  try {
    const escaped = terms.map(escapeRegex).join('|');
    return safe.replace(new RegExp(`(${escaped})`, 'gi'), '<mark>$1</mark>');
  } catch { return safe; }
}

// ── List pane ─────────────────────────────────────────────────────────────────
function renderList() {
  const $l = document.getElementById('listPane');
  if (!$l) return;
  const q = query.trim();

  if (q) {
    const res = svc.search(q);
    document.getElementById('searchCount').textContent =
      `${res.length} result${res.length !== 1 ? 's' : ''}`;
    if (!res.length) {
      $l.innerHTML = `<p class="no-results">No results for "<strong>${sanitize(q)}</strong>"</p>`;
      return;
    }
    $l.innerHTML = `<div class="word-list">${res.slice(0,200).map(r => cardHTML(r, q)).join('')}</div>`;
  } else {
    const all   = svc.allWords();
    const total = all.length;
    const pages = Math.ceil(total / PAGE_SZ);
    const off   = browsePage * PAGE_SZ;
    const slice = all.slice(off, off + PAGE_SZ);
    document.getElementById('searchCount').textContent = `${total.toLocaleString()} words`;

    const alpha = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].map(ch => {
      const idx = all.findIndex(w => w.word.toUpperCase().startsWith(ch));
      if (idx === -1) return '';
      const pg = Math.floor(idx / PAGE_SZ);
      return `<button data-page="${pg}" class="${browsePage===pg?'cur':''}">${ch}</button>`;
    }).join('');

    $l.innerHTML = `
      <p class="section-label-sm">Browse — page ${browsePage+1} of ${pages}</p>
      <div class="browse-grid">${slice.map(w => chipHTML(w)).join('')}</div>
      <div class="browse-nav">
        <button ${browsePage===0?'disabled':''} data-page="${browsePage-1}">‹</button>
        ${alpha}
        <button ${browsePage>=pages-1?'disabled':''} data-page="${browsePage+1}">›</button>
        <span class="page-info">${off+1}–${Math.min(off+PAGE_SZ,total)} of ${total.toLocaleString()}</span>
      </div>`;
  }

  $l.querySelectorAll('[data-page]').forEach(el => {
    el.addEventListener('click', () => { browsePage = Number(el.dataset.page); renderList(); });
  });
  $l.querySelectorAll('[data-word]').forEach(el => {
    el.addEventListener('click', () => selectWord(el.dataset.word));
    if (el.dataset.word === selected) el.classList.add('is-active');
  });
}



function cardHTML({ word, senses }, q) {
  const en  = senses.find(s => s.wseq === 0);
  const my  = senses.find(s => s.wseq === 1);
  const pos = svc.synset(en?.wrte ?? 0);
  const p   = pal(pos.id);
  const { definition } = parseSense(en?.sense || en?.suggestion || '');
  const paired = pairedQueries(word.word, definition, q);
  return `<div class="word-card${selected===word.word?' is-active':''}" data-word="${sanitize(word.word)}">
    <div class="wc-zolai">${hl(word.word, paired.tedim)}</div>
    <div class="wc-en">${definition ? hl(truncate(definition, 55), paired.english) : 'Meaning pending'}</div>
    ${(my?.sense || my?.suggestion) ? `<div class="wc-my">${hl(truncate(my.sense || my.suggestion, 45), q)}</div>` : ''}
    <div class="wc-foot"><span class="badge" style="background:${p.bg};color:${p.text};border-color:${p.bd}">${en?.needsReview ? (en.suggestion ? 'Suggested · unreviewed' : 'Example only') : sanitize(pos.name)}</span></div>
  </div>`;
}

function chipHTML(w) {
  const senses = svc.sensesFor(w.word);
  const en = senses.find(s => s.wseq === 0);
  const my = senses.find(s => s.wseq === 1);
  const { definition } = parseSense(en?.sense || en?.suggestion || '');
  return `<div class="chip${selected===w.word?' is-active':''}" data-word="${sanitize(w.word)}">
    <span class="chip-z">${sanitize(w.word)}</span>
    <span class="chip-e">${sanitize(truncate(en?.needsReview ? (definition ? 'Possible: ' + definition : 'Meaning pending') : definition, 28))}</span>
    ${(my?.sense || my?.suggestion) ? `<span class="chip-m">${sanitize(truncate(my.sense || my.suggestion, 20))}</span>` : ''}
  </div>`;
}

// ── Detail pane ───────────────────────────────────────────────────────────────
function renderDetail(word) {
  const $d = document.getElementById('detailPane');
  if (!$d) return;

  if (!word) {
    $d.innerHTML = `<div class="detail detail-empty">
      <div class="detail-empty-brand">Zo<em>lai</em></div>
      <span class="muted" style="font-size:13px">Select a word to view details</span>
    </div>`;
    return;
  }

  const senses = svc.sensesFor(word);
  const en     = senses.find(s => s.wseq === 0);
  const my     = senses.find(s => s.wseq === 1);
  if (!en) { $d.innerHTML = `<div class="detail"><p class="no-results">No entry found.</p></div>`; return; }

  const pos   = svc.synset(en.wrte);
  const p     = pal(pos.id);
  const { definition, notes } = parseSense(en.sense || en.suggestion);
  const { zolai: exZ, translation: exT } = parseExam(en.displayExample || en.exam);
  const prefs = svc.getPrefs();
  const q = query.trim();  // current search query for highlighting

  const paired = pairedQueries(word, definition, q);

  // Skip images when only a verse is available.
  const keyword = buildImgKeyword(definition);
  // Google Images search using best available term
  const searchTerm = keyword || word;
  const gUrl = `https://www.google.com/search?udm=2&q=${encodeURIComponent(searchTerm + ' ' + word + ' Zomi Tedim Myanmar')}`;

  $d.innerHTML = `<div class="detail">

    ${prefs.showImages && keyword ? `
    <div class="img-area" id="imgArea">
      <div class="img-loading">
        <span class="spinner"></span>
        <span style="font-size:12px;color:var(--text-3)">
          ${keyword ? `Searching image for &ldquo;${sanitize(keyword)}&rdquo;&hellip;` : 'Looking for image&hellip;'}
        </span>
      </div>
    </div>` : ''}

    <div class="detail-zolai">${hl(word, paired.tedim)}</div>
    <div class="detail-pos">
      <span class="badge" style="background:${p.bg};color:${p.text};border-color:${p.bd}">${en?.needsReview ? (en.suggestion ? 'Suggested · unreviewed' : 'Example only') : sanitize(pos.name)}</span>
      ${!en.needsReview && pos.shortname ? `<span style="font-size:11px;color:var(--text-3);margin-left:5px">${sanitize(pos.shortname)}</span>` : ''}
    </div>

    <div class="meanings">
      <div class="meaning-row">
        <span class="lang-tag lang-en">EN</span>
        <span class="meaning-en">${definition ? hl(definition, paired.english) : 'Meaning pending review'}</span>
      </div>
      ${(my?.sense || my?.suggestion) ? `<div class="meaning-row">
        <span class="lang-tag lang-my">MM</span>
        <span class="meaning-my">${hl(my.sense || my.suggestion, q)}</span>
      </div>` : ''}
    </div>

    ${notes ? `<div class="section">
      <div class="section-lbl">Notes</div>
      <p class="notes-text">${hl(notes, q)}</p>
    </div>` : ''}

    ${exZ ? `<div class="section">
      <div class="section-lbl">Example</div>
      <p class="example-text">${hl(exZ, paired.tedim)}</p>
      ${exT ? `<p class="example-trans">${highlightEnglish(exT, q, word, definition, exZ)}</p>` : ''}
    </div>` : ''}

    ${en.excerpt ? `<details class="section">
      <summary>Other corpus excerpts</summary>
      <p class="example-trans">${hl(en.excerpt, q)}</p>
      ${my?.excerpt ? `<p class="example-trans">${hl(my.excerpt, q)}</p>` : ''}
    </details>` : ''}

    ${aiEnabled ? `<div class="ai-section" id="aiSection">
      ${aiCache.get(word)
        ? `<div class="ai-context">${sanitize(aiCache.get(word))}</div>`
        : `<button class="ai-btn-sm" id="aiBtn">✦ AI cultural context</button>`}
    </div>` : ''}

  </div>`;

  // Wire AI button
  document.getElementById('aiBtn')?.addEventListener('click', () => getAICtx(word));

  // Load image async (non-blocking)
  if (prefs.showImages && keyword) loadImage(word, keyword, gUrl);
}

// ── Image helpers ─────────────────────────────────────────────────────────────
const IMG_STOP = new Set([
  'and','the','for','but','in','now','of','he','she','they','his','her',
  'it','then','so','thus','when','if','as','that','a','an','all','there',
  'behold','therefore','both','every','each','thou','thy','thee','ye',
  'unto','after','before','until','because','since','though','from',
  'with','by','at','upon','through','against','among','between','neither',
  'nor','let','shall','will','may','said','came','went','who','which','was',
  'been','have','had','does','did','not','also','him','them','our','its',
  'their','out','down','up','can','are','nor','but','yet','too','give',
  'gave','take','took','make','made','see','saw','know','say','tell','told',
  'call','begin','began','primary','general','common','used','refers',
  'describes','expresses','context','term','word','freq','bible','source'
]);
const VERSE_START = new Set([
  'and','the','for','but','in','now','of','he','she','they','his','her',
  'it','then','so','thus','when','if','as','that','a','an','all','there',
  'behold','therefore','both','every','each','thou','thy','thee','ye',
  'unto','after','before','until','because','since','though','from',
  'with','by','at','upon','through','against','among','between','neither','nor'
]);

function buildImgKeyword(definition) {
  const def      = definition.split(' — ')[0].trim();
  const firstWd  = def.split(' ')[0].toLowerCase().replace(/[^a-z]/g, '');
  const isVerse  = VERSE_START.has(firstWd) || def.split(' ').length > 8;

  if (!isVerse) {
    // Real definition: "House / home", "To love", "God"
    const clean = def.split('/')[0].replace(/[^a-zA-Z\s]/g, ' ').toLowerCase().trim();
    const words = clean.split(/\s+/).filter(w => w.length > 2 && !IMG_STOP.has(w));
    return words.slice(0, 2).join(' ') || null;
  }

  return null;
}

async function loadImage(word, keyword, gUrl) {
  const cacheKey = keyword || '__nkw__';

  // Cap cache size to prevent memory leak over long sessions
  if (Object.keys(wikiCache).length > 200) wikiCache = {};

  if (wikiCache[cacheKey] !== undefined) {
    fillImage(word, keyword, wikiCache[cacheKey], gUrl); return;
  }

  if (keyword) {
    try {
      const url  = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(keyword)}&prop=pageimages&format=json&pithumbsize=640&origin=*`;
      const data = await (await fetch(url)).json();
      const page = Object.values(data?.query?.pages ?? {})[0];
      wikiCache[cacheKey] = page?.thumbnail?.source ?? null;
    } catch { wikiCache[cacheKey] = null; }
  } else {
    wikiCache[cacheKey] = null;
  }

  fillImage(word, keyword, wikiCache[cacheKey], gUrl);
}

function fillImage(word, keyword, src, gUrl) {
  if (selected !== word) return;
  const $a = document.getElementById('imgArea');
  if (!$a) return;

  if (src) {
    $a.innerHTML = `
      <img src="${sanitize(src)}" alt="${sanitize(keyword || word)}"
           style="width:100%;height:160px;object-fit:cover;border-radius:var(--r);display:block"
           />
      <div class="img-actions">
        <span style="color:var(--text-3)">📷 Wikipedia · ${sanitize(keyword || '')}</span>
        <a href="${sanitize(gUrl)}" target="_blank" rel="noopener" style="margin-left:auto">More images</a>
      </div>`;
    $a.querySelector('img').addEventListener('error', () => fillImage(word, keyword, null, gUrl));
  } else {
    $a.innerHTML = `
      <div class="img-prompt">
        <span style="font-size:13px;color:var(--text-2)">
          Image search: <strong>${sanitize(keyword || word)}</strong>
        </span>
        <a class="btn btn-secondary" href="${sanitize(gUrl)}" target="_blank" rel="noopener"
           style="font-size:12px;padding:6px 14px">🔍 Search Google Images</a>
      </div>`;
  }
}

// ── Select word ───────────────────────────────────────────────────────────────
function selectWord(word) {
  selected = word;
  document.querySelectorAll('[data-word]').forEach(el =>
    el.classList.toggle('is-active', el.dataset.word === word)
  );
  renderDetail(word);
  countView();
}

async function getAICtx(word) {
  if (!aiEnabled || aiLoading.has(word)) return;
  aiLoading.add(word);
  const btn = document.getElementById('aiBtn');
  if (btn) { btn.disabled = true; btn.textContent = 'Loading…'; }
  try {
    aiCache.set(word, await requestContext(word));
  } catch {
    showToast('AI context is unavailable. Try again later.', 'error');
  } finally {
    aiLoading.delete(word);
    if (selected === word) renderDetail(word);
  }
}

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  $toast.textContent = msg;
  $toast.className   = `toast toast--visible toast--${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.className = 'toast'; }, 2800);
}

boot();
