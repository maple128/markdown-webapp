'use strict';
// bump-version.sh가 sw.js의 VERSION과 함께 바꾼다.
const APP_VERSION = '1.0.3';
const $ = id => document.getElementById(id);
const app = $('app'), editor = $('editor'), content = $('content'), preview = $('preview');
const pasteDialog = $('paste-dialog'), pasteBox = $('paste-box');
const nameInput = $('name'), fileInput = $('file'), toastBox = $('toast');

// localStorage는 같은 github.io 주소의 다른 프로젝트와 공유되므로 고유한 이름을 쓴다.
const STORE_KEY = 'markdown-webapp:document';
const DEFAULT_NAME = '제목 없음.md';
const wide = matchMedia('(min-width: 700px)');
const state = { name: DEFAULT_NAME, dirty: false, mode: 'read' };

/* ---------- 미리보기 ---------- */
const md = markdownit({
  html: true, linkify: true,
  highlight: (code, lang) => lang && hljs.getLanguage(lang)
    ? hljs.highlight(code, { language: lang, ignoreIllegals: true }).value : ''
}).use(markdownitTaskLists);
md.renderer.rules.table_open = () => '<div class="table"><table>';
md.renderer.rules.table_close = () => '</table></div>';

function render() {
  // 본문의 HTML은 스크립트를 제거한 뒤에만 표시한다.
  content.innerHTML = DOMPurify.sanitize(md.render(editor.value), { FORBID_TAGS: ['style', 'form'] });
  const seen = {};
  content.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach(h => {
    const base = h.textContent.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen[base] = (seen[base] ?? -1) + 1;
    if (!h.id) h.id = n ? `${base}-${n}` : base;
  });
}

content.addEventListener('click', event => {
  const link = event.target.closest('a[href]');
  if (!link) return;
  event.preventDefault();
  const href = link.getAttribute('href');
  if (href.startsWith('#')) {
    let id = href.slice(1);
    try { id = decodeURIComponent(id); } catch {}
    if (id) content.querySelector('#' + CSS.escape(id))?.scrollIntoView({ behavior: 'smooth' });
  } else if (/^(https?|mailto|tel):/i.test(href)) {
    window.open(href, '_blank', 'noopener');
  } else {
    toast('다른 파일로 연결된 링크는 열 수 없습니다.');
  }
});

/* ---------- 화면 상태 ---------- */
let toastTimer;
function toast(message) {
  toastBox.textContent = message;
  toastBox.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastBox.classList.remove('show'), 3000);
}

function refresh() {
  const mode = state.mode === 'split' && !wide.matches ? 'edit' : state.mode;
  app.dataset.mode = mode;
  app.toggleAttribute('data-empty', !editor.value);
  document.querySelectorAll('[data-set-mode]').forEach(b => b.setAttribute('aria-pressed', b.dataset.setMode === mode));
  if (document.activeElement !== nameInput) nameInput.value = state.name;
  $('dirty').hidden = !state.dirty;
  $('copy').disabled = $('save').disabled = !editor.value;
}

function setMode(mode) {
  state.mode = mode;
  if (mode === 'read') editor.blur();
  render();
  refresh();
  persist();
}

/* ---------- 마지막 문서 자동 보관 ---------- */
let persistTimer, storeFailed = false;
function persist() {
  clearTimeout(persistTimer);
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...state, text: editor.value }));
    storeFailed = false;
  } catch {
    if (!storeFailed) toast('자동 보관에 실패했습니다. 파일로 저장해 주세요.');
    storeFailed = true;
  }
}
function restore() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE_KEY));
    if (typeof saved?.text !== 'string') return;
    editor.value = saved.text;
    state.name = saved.name || DEFAULT_NAME;
    state.dirty = !!saved.dirty;
    state.mode = ['read', 'split', 'edit'].includes(saved.mode) ? saved.mode : 'read';
  } catch {}
}

function changed() {
  state.dirty = true;
  refresh();
  clearTimeout(persistTimer);
  persistTimer = setTimeout(() => { persist(); if (app.dataset.mode === 'split') render(); }, 200);
}

/* ---------- 문서 바꾸기 ---------- */
function replaceDocument(text, name, mode) {
  if (state.dirty && editor.value &&
      !confirm('파일로 저장하지 않은 수정 내용이 있습니다.\n버리고 계속할까요?')) return false;
  editor.value = text;
  editor.setSelectionRange(0, 0);
  editor.scrollTop = preview.scrollTop = 0;
  state.name = name;
  state.dirty = false;
  setMode(mode);
  return true;
}

function decode(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xFF && bytes[1] === 0xFE) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xFE && bytes[1] === 0xFF) return new TextDecoder('utf-16be').decode(bytes);
  if (bytes.includes(0)) return null; // 사진 등 텍스트가 아닌 파일
  for (const encoding of ['utf-8', 'euc-kr']) { // euc-kr은 윈도우 CP949까지 포함한다
    try { return new TextDecoder(encoding, { fatal: true }).decode(bytes); } catch {}
  }
  return null;
}

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  if (!file) return;
  try {
    const text = decode(await file.arrayBuffer());
    if (text === null) toast('텍스트 파일이 아니어서 열 수 없습니다.');
    else replaceDocument(text, file.name, 'read');
  } catch {
    toast('파일을 읽지 못했습니다.');
  } finally {
    fileInput.value = ''; // 같은 파일을 다시 고를 수 있게 한다
  }
});

async function pasteDocument() {
  let text;
  try {
    // iOS는 버튼을 누른 직후에만 허용하므로, 확인 창보다 먼저 읽는다.
    text = await navigator.clipboard.readText();
  } catch {
    // iOS가 클립보드 읽기를 거부하면 사용자가 직접 붙여넣는다.
    pasteBox.value = '';
    pasteDialog.showModal();
    pasteBox.focus();
    return;
  }
  openPasted(text);
}

function openPasted(text) {
  if (pasteDialog.open) pasteDialog.close();
  if (!text.trim()) return toast('복사한 글이 없습니다.');
  replaceDocument(text, DEFAULT_NAME, 'read');
}

/* ---------- 내보내기 ---------- */
async function copyAll() {
  try {
    await navigator.clipboard.writeText(editor.value);
    toast('전체 내용을 복사했습니다.');
  } catch {
    toast('복사하지 못했습니다.');
  }
}

function setName() {
  let name = nameInput.value.trim().replace(/[\/\\:]/g, '-') || DEFAULT_NAME;
  if (!/\.(md|markdown|mdown|mkd|txt)$/i.test(name)) name += '.md';
  state.name = nameInput.value = name;
  persist();
}

async function saveFile() {
  setName();
  const text = editor.value;
  const files = ['text/markdown', 'text/plain'].map(type => new File([text], state.name, { type }));
  const file = files.find(f => navigator.canShare?.({ files: [f] }));
  if (file) {
    try {
      await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name !== 'AbortError') toast('저장하지 못했습니다. 다시 시도해 주세요.');
      return;
    }
  } else {
    const url = URL.createObjectURL(files[0]);
    const a = document.createElement('a');
    a.href = url;
    a.download = state.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  if (editor.value === text) state.dirty = false;
  refresh();
  persist();
}

/* ---------- 연결 ---------- */
$('open').onclick = $('empty-open').onclick = () => fileInput.click();
$('paste').onclick = $('empty-paste').onclick = pasteDocument;
$('paste-ok').onclick = () => openPasted(pasteBox.value);
$('paste-cancel').onclick = () => pasteDialog.close();
pasteBox.addEventListener('paste', event => {
  const text = event.clipboardData?.getData('text/plain');
  if (!text) return;
  event.preventDefault();
  openPasted(text);
});
$('empty-write').onclick = () => { setMode('edit'); editor.focus(); };
$('new').onclick = () => replaceDocument('', DEFAULT_NAME, 'read');
$('copy').onclick = copyAll;
$('save').onclick = saveFile;
document.querySelectorAll('[data-set-mode]').forEach(b => { b.onclick = () => setMode(b.dataset.setMode); });
nameInput.addEventListener('change', setName);
nameInput.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) nameInput.blur(); });
editor.addEventListener('input', changed);
wide.addEventListener('change', () => { render(); refresh(); });
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });

// iOS 키보드는 화면을 줄이지 않고 덮으므로, 실제로 보이는 영역에 맞춘다.
const viewport = window.visualViewport;
function fitViewport() {
  if (viewport.scale > 1.01) return; // 확대해서 보는 중
  app.style.setProperty('--height', viewport.height + 'px');
  app.style.setProperty('--top', viewport.offsetTop + 'px');
}
if (viewport) {
  viewport.addEventListener('resize', fitViewport);
  viewport.addEventListener('scroll', fitViewport);
  fitViewport();
}

$('version').textContent = 'v' + APP_VERSION;
restore();
render();
refresh();
navigator.storage?.persist?.().catch(() => {});

/* ---------- 업데이트 ---------- */
// 앱을 연 뒤 아직 아무것도 누르지 않았으면 바로 새 버전으로 바꾸고, 사용 중이면 버튼만 보여준다.
let touched = false;
for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, { capture: true });
function applyUpdate() {
  persist();
  if (!storeFailed) location.reload();
}
$('update').onclick = applyUpdate;
if (navigator.serviceWorker) {
  const worker = navigator.serviceWorker;
  let installed = !!worker.controller; // 처음 설치할 때는 알리지 않는다
  worker.addEventListener('controllerchange', () => {
    if (!installed) { installed = true; return; }
    if (touched) $('update').hidden = false;
    else applyUpdate();
  });
  worker.register('sw.js', { updateViaCache: 'none' }).then(registration => {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) registration.update().catch(() => {});
    });
  }).catch(() => {});
}
