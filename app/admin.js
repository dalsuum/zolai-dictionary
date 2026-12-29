import { mountCorpus, loadBase } from './corpus-panel.js';
import { reviewable } from './corpus.js';
let corpus, candidate;
import { AuthService }       from './auth.js?v=2';
import { DictionaryService } from './dictionary.js';
import { FirestoreSync }     from './firestore-sync.js?v=3';
import { sanitize, parseSense } from './utils.js';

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

// ── Services ─────────────────────────────────────────────────────────────────
const auth  = new AuthService();
const svc   = new DictionaryService();
const fsync = new FirestoreSync();

// ── State ─────────────────────────────────────────────────────────────────────
let pendingOnly = false;
let filterVal  = '';
let editTarget = null;
let toastTimer;

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $app          = document.getElementById('app');
const $nav          = document.getElementById('mainNav');
const $editOverlay  = document.getElementById('editOverlay');
const $deleteOverlay= document.getElementById('deleteOverlay');
const $toast        = document.getElementById('toast');

// ── Boot ──────────────────────────────────────────────────────────────────────
async function boot() {
  await svc.init();

  populatePosSelect();

  // Listen to auth state — renders correct screen whenever it changes
  auth.onAuthChange((user, message) => {
    updateNav(user);
    if (user) {
      corpus?.remove();
      corpus = mountCorpus($app, fsync, openCandidate);
      renderTable();
      // Subscribe to live updates so other admins' edits appear instantly
      fsync.startListening(edits => {
        svc.applyOverlay(edits);
        corpus?.update(edits.keys());
        renderTable();
      });
    } else {
      fsync.stopListening();
      corpus?.remove();
      corpus = null;
      resetCandidate();
      closeEditModal();
      closeDeleteModal();
      renderSignIn(message);
    }
  });

  // Modal close bindings
  document.getElementById('modalCancelBtn') .addEventListener('click', closeEditModal);
  document.getElementById('deleteCancelBtn').addEventListener('click', closeDeleteModal);
  document.getElementById('modalSaveBtn')   .addEventListener('click', handleSave);

  [$editOverlay, $deleteOverlay].forEach(o =>
    o.addEventListener('click', e => { if (e.target === o) o.hidden = true; })
  );
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { $editOverlay.hidden = true; $deleteOverlay.hidden = true; }
  });
}

// ── Nav ───────────────────────────────────────────────────────────────────────
function updateNav(user) {
  // Remove previous user chip if any
  $nav.querySelector('.nav-user')?.remove();
  $nav.querySelector('.nav-back')?.remove();

  const backLink = document.createElement('a');
  backLink.className = 'nav-back';
  backLink.href = 'index.html';
  backLink.textContent = '← Dictionary';

  if (user) {
    const chip = document.createElement('div');
    chip.className = 'nav-user';
    chip.innerHTML = `
      ${user.photoURL ? `<img src="${sanitize(user.photoURL)}" alt="${sanitize(user.displayName)}" referrerpolicy="no-referrer" />` : ''}
      <span class="nav-user-name">${sanitize(user.displayName || 'Administrator')}</span>
      <button class="btn btn-secondary" style="padding:4px 10px;font-size:12px" id="signOutBtn">Sign out</button>`;
    $nav.appendChild(backLink);
    $nav.appendChild(chip);
    $nav.querySelector('#signOutBtn').addEventListener('click', () => auth.signOut());
  } else {
    $nav.appendChild(backLink);
  }
}

// ── Sign-in screen ────────────────────────────────────────────────────────────
function renderSignIn(errorMsg = '') {
  $app.innerHTML = `
    <div class="signin-screen">
      <div class="signin-logo">◆</div>
      <h2>Admin access</h2>
      <p>Sign in with your authorized Google account to manage the dictionary.</p>
      <button class="btn-google" id="googleSignInBtn">
        <!-- Google "G" logo SVG -->
        <svg width="18" height="18" viewBox="0 0 48 48">
          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.18 1.48-4.97 2.31-8.16 2.31-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
          <path fill="none" d="M0 0h48v48H0z"/>
        </svg>
        Continue with Google
      </button>
      ${errorMsg ? `<div class="signin-error">${sanitize(errorMsg)}</div>` : ''}
    </div>`;

  document.getElementById('googleSignInBtn').addEventListener('click', handleSignIn);
}

async function handleSignIn() {
  const btn = document.getElementById('googleSignInBtn');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span> Signing in…`;
  }
  try {
    await auth.signIn();
    // onAuthChange fires automatically → renderTable() called there
  } catch (err) {
    renderSignIn(err.message);
  }
}

// ── Admin table ───────────────────────────────────────────────────────────────
function renderTable() {
  const all = svc.allWords().filter(w => !pendingOnly ||
    svc.sensesFor(w.word).some(s => s.needsReview));
  const f        = filterVal.toLowerCase().trim();
  const filtered = f
    ? all.filter(w => {
        const senses = svc.sensesFor(w.word);
        return w.word.toLowerCase().includes(f)
          || senses.some(s => s.sense.toLowerCase().includes(f));
      })
    : all;

  $app.innerHTML = `
    <!-- ── Dictionary table ───────────────────────────────────────────── -->
    <div class="toolbar">
      <h1>Dictionary management
        <span class="muted" style="font-size:14px;font-weight:400">${all.length.toLocaleString()} words</span>
      </h1>
      <div class="toolbar-right">
        <label><input type="checkbox" id="pendingOnly" ${pendingOnly ? 'checked' : ''}> Needs review</label>
        <input class="input filter-input" type="search" id="filterInput"
               placeholder="Filter words…" value="${sanitize(filterVal)}"
               aria-label="Filter word list" />
        <button class="btn btn-primary" id="addBtn">+ Add word</button>
      </div>
    </div>

    <div class="table-wrap" role="region" aria-label="Word list">
      <table class="data-table">
        <thead><tr>
          <th class="col-word">Zolai</th>
          <th class="col-en">English</th>
          <th class="col-my">Myanmar</th>
          <th class="col-pos">POS</th>
          <th class="col-actions">Actions</th>
        </tr></thead>
        <tbody>
          ${filtered.length === 0
            ? `<tr><td colspan="5" class="no-results">No words match your filter.</td></tr>`
            : filtered.map(w => rowHTML(w)).join('')}
        </tbody>
      </table>
    </div>`;

  document.getElementById('pendingOnly').onchange = e => {
    pendingOnly = e.target.checked;
    renderTable();
  };
  document.getElementById('filterInput').addEventListener('input', e => {
    filterVal = e.target.value; renderTable();
  });
  document.getElementById('addBtn').addEventListener('click', openAddModal);

  $app.querySelectorAll('[data-edit]').forEach(btn =>
    btn.addEventListener('click', () => openEditModal(btn.dataset.edit))
  );
  $app.querySelectorAll('[data-delete]').forEach(btn =>
    btn.addEventListener('click', () => openDeleteModal(btn.dataset.delete))
  );
}

function rowHTML(word) {
  const senses = svc.sensesFor(word.word);
  const en  = senses.find(s => s.wseq === 0);
  const my  = senses.find(s => s.wseq === 1);
  const pos = svc.synset(en?.wrte ?? 0);
  const p   = pal(pos.id);
  const { definition } = parseSense(en?.sense ?? '');
  return `<tr>
    <td class="col-word">${sanitize(word.word)}</td>
    <td class="col-en">${sanitize(definition || en?.suggestion || 'Pending')}</td>
    <td class="col-my">${sanitize((my?.sense || my?.suggestion || '—').slice(0,40))}</td>
    <td class="col-pos"><span class="badge" style="background:${p.bg};color:${p.text};border-color:${p.bd}">${en?.needsReview ? 'Needs review' : sanitize(pos.name)}</span></td>
    <td class="col-actions"><div class="row-actions">
      <button class="btn btn-secondary btn-sm" data-edit="${sanitize(word.word)}">Edit</button>
      <button class="btn btn-danger    btn-sm" data-delete="${sanitize(word.word)}">Del</button>
    </div></td>
  </tr>`;
}

// ── POS dropdown ──────────────────────────────────────────────────────────────
function populatePosSelect() {
  const $sel = document.getElementById('f-pos');
  svc.allSynsets().forEach(s => {
    const opt = document.createElement('option');
    opt.value = s.id; opt.textContent = s.name;
    $sel.appendChild(opt);
  });
}

// ── Edit modal ────────────────────────────────────────────────────────────────
function resetCandidate() {
  candidate = null;
  document.getElementById('aiReview')?.remove();
  document.getElementById('f-word').readOnly = false;
  document.getElementById('corpusContext')?.remove();
}

function openCandidate(item) {
  openAddModal();
  candidate = item;
  const field = document.getElementById('f-word');
  field.value = item.repair || item.word;
  if (item.repair) document.getElementById('f-exam').value = item.originalExample || '';
  field.readOnly = true;
  const context = document.createElement('p');
  context.id = 'corpusContext';
  context.style.cssText = 'max-height:8rem;overflow:auto;overflow-wrap:anywhere';
  context.textContent = item.ref + ' — ' + item.sentence;
  if (item.draft) {
    const d = item.draft;
    context.textContent = 'AI · ' + d.status + ' — ' + d.reason + ' | ' + context.textContent;
    document.getElementById('f-pos').value = d.pos === -1 || d.status === 'abstain' ? '' : String(d.pos);
    if (d.status !== 'abstain') {
      document.getElementById('f-sense-en').value = d.en;
      document.getElementById('f-sense-my').value = d.my;
    }
    const label = document.createElement('label');
    label.id = 'aiReview';
    label.innerHTML = '<input type="checkbox"> I checked the meanings and part of speech.';
    document.getElementById('modalSaveBtn').before(label);
  }
  document.getElementById('modalTitle').after(context);
  document.getElementById('modalTitle').textContent = item.repair ? 'Review definition' : 'Review missing word';
  document.getElementById('modalSaveBtn').textContent = item.repair ? 'Publish definition' : 'Publish new word';
  document.getElementById('f-sense-en').focus();
}

function openAddModal() {
  resetCandidate();
  editTarget = null;
  document.getElementById('modalTitle').textContent = 'Add word';
  document.getElementById('modalSaveBtn').textContent = 'Add word';
  ['f-word','f-sense-en','f-sense-my','f-exam','f-notes'].forEach(id =>
    document.getElementById(id).value = '');
  document.getElementById('f-pos').selectedIndex = 0;
  $editOverlay.hidden = false;
  document.getElementById('f-word').focus();
}

function openEditModal(word) {
  resetCandidate();
  editTarget = word;
  const senses = svc.sensesFor(word);
  const en = senses.find(s => s.wseq === 0);
  const my = senses.find(s => s.wseq === 1);
  const { definition, notes } = parseSense(en?.sense ?? '');
  if (en?.needsReview) {
    openCandidate({word,repair:word,originalExample:en.displayExample || en.exam,ref:'Review',sentence:'Check both languages and select a part of speech.',draft:{
      en:en.suggestion || '',my:my?.suggestion || '',status:'unverified',pos:-1,reason:'Corpus entry'
    }});
    document.getElementById('corpusContext').textContent = 'Check the suggested meanings and select a part of speech before publishing.';
    return;
  }
  document.getElementById('modalTitle').textContent  = `Edit — ${word}`;
  document.getElementById('modalSaveBtn').textContent = 'Save changes';
  document.getElementById('f-word').value     = word;
  document.getElementById('f-pos').value      = en?.wrte ?? 0;
  document.getElementById('f-sense-en').value = definition;
  document.getElementById('f-sense-my').value = my?.sense ?? '';
  document.getElementById('f-exam').value     = en?.exam ?? '';
  document.getElementById('f-notes').value    = notes;
  $editOverlay.hidden = false;
  document.getElementById('f-word').focus();
}

function closeEditModal() { $editOverlay.hidden = true; }

async function handleSave() {
  const word    = document.getElementById('f-word').value.trim();
  const senseEn = document.getElementById('f-sense-en').value.trim();
  const senseMy = document.getElementById('f-sense-my').value.trim();
  const wrte    = parseInt(document.getElementById('f-pos').value, 10);
  const exam    = document.getElementById('f-exam').value.trim();
  const notes   = document.getElementById('f-notes').value.trim();
  if (!word || !senseEn) { showToast('Zolai word and English meaning are required.', 'error'); return; }

  if (candidate?.draft && (!document.querySelector('#aiReview input')?.checked ||
      !Number.isInteger(wrte) || !senseMy)) {
    showToast('Check both meanings, choose a part of speech and confirm review.', 'error');
    return;
  }
  // Disable Save button to prevent double-clicks while waiting for Firestore
  const $btn = document.getElementById('modalSaveBtn');
  if ($btn) { $btn.disabled = true; $btn.textContent = 'Saving…'; }

  try {
    // Write to Firestore — single source of truth, syncs to all visitors
    const entry = { wrte, senseEn, senseMy, exam, notes };
    const selected = candidate;
    if (selected) {
      const [current] = reviewable([selected], await loadBase(), new Set());
      if (!current || current.repair !== selected.repair || word !== (current.repair || current.word))
        throw Error('This word cannot be added. Check the dictionary again.');
      if (candidate !== selected || !corpus) return;
      await fsync.saveEdit(word, entry, true);
      corpus?.update([selected.word]);
    } else {
      await fsync.saveEdit(word, entry);
    }
    // The onSnapshot listener will automatically re-render the table
    showToast(editTarget ? 'Word updated for everyone ✓' : 'Word added for everyone ✓');
    closeEditModal();
  } catch (err) {
    showToast(`Save failed: ${err.message}`, 'error');
  } finally {
    if ($btn) { $btn.disabled = false; $btn.textContent = candidate?.repair ? 'Publish definition' : candidate ? 'Publish new word' : editTarget ? 'Save changes' : 'Add word'; }
  }
}

// ── Delete modal ──────────────────────────────────────────────────────────────
function openDeleteModal(word) {
  document.getElementById('deleteMsg').innerHTML =
    `Delete <strong>"${sanitize(word)}"</strong>? This will hide it from all visitors.`;
  document.getElementById('deleteConfirmBtn').onclick = async () => {
    const $btn = document.getElementById('deleteConfirmBtn');
    if ($btn) { $btn.disabled = true; $btn.textContent = 'Deleting…'; }
    try {
      await fsync.markDeleted(word);
      $deleteOverlay.hidden = true;
      showToast('Word hidden for everyone ✓');
    } catch (err) {
      showToast(`Delete failed: ${err.message}`, 'error');
    } finally {
      if ($btn) { $btn.disabled = false; $btn.textContent = 'Hide word'; }
    }
  };
  $deleteOverlay.hidden = false;
}
function closeDeleteModal() { $deleteOverlay.hidden = true; }

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(msg, type = 'success') {
  $toast.textContent = msg;
  $toast.className = `toast toast--visible toast--${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $toast.className = 'toast'; }, 2800);
}

boot();
