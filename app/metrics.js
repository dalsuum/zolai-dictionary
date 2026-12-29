// Use a separate, sandboxed document so analytics cannot read search fields,
// page links, admin state or the current URL. Only two fixed counters cross.
let frame;
let ready = false;
let searches = 0;
let views = 0;
let timer;

function schedule() {
  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;
  if (!frame) {
    frame = document.createElement('iframe');
    frame.hidden = true;
    frame.title = 'Anonymous usage counts';
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.referrerPolicy = 'no-referrer';
    frame.src = '/metrics.html';
    frame.addEventListener('load', () => { ready = true; flush(); });
    document.body.appendChild(frame);
    window.addEventListener('pagehide', flush);
  }
  timer ??= setTimeout(flush, 15000);
}

function flush() {
  clearTimeout(timer);
  timer = null;
  if (!ready || (!searches && !views)) return;
  // A sandboxed document has an opaque origin. Send anonymous counts only.
  frame.contentWindow.postMessage({ searches, views }, '*');
  searches = views = 0;
}

export function countSearch() { searches++; schedule(); }
export function countView() { views++; schedule(); }
