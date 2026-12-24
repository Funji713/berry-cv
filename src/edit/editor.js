import { FIELD_IDS, RATIOS, normalize, parseVideo, ratioValue, safeUrl } from '../assets/render.js';
import { MEDIA_DIR, createClient, sameContent } from './github.js';
import { LOOKS } from '../assets/styles.js';
import { prepareImage } from './images.js';
import { prepareVideo } from './videos.js';
import { clearDraft, loadDraft, saveDraft } from './store.js';

const $ = (id) => document.getElementById(id);
const frame = $('preview');

const state = {
  repo: null,
  data: null,
  sourceText: '', // GitHub 上的原文，發布時用來判斷有沒有被別處更新
  baseText: '',   // 補齊欄位後的同一份內容，用來判斷有沒有變更
  media: new Map(), // 還沒發布的圖片與影片：path → { blob, url }
  tab: 'home',
  work: -1,
  look: '',         // 預覽的版本，空字串是目前首頁
  lastLook: LOOKS[0].id,
  spot: '',         // 正在編輯的作品，預覽會捲到它
  busy: false,
};

/* ---------- 小工具 ---------- */

function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
    else if (key === 'class') node.className = value;
    else if (key === 'style') node.style.cssText = value;
    else if (key in node && typeof value !== 'string') node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  node.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}

const ICONS = { up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', remove: 'M6 6l12 12M18 6L6 18' };
function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}
const iconButton = (name, label, props) =>
  h('button', { type: 'button', class: 'icon', 'aria-label': label, title: label, ...props }, icon(name));

const get = (path) => path.split('.').reduce((o, k) => o?.[k], state.data);
// 檔案處理完時清單可能已經換過順序，所以先拿到那一件本身，不靠編號
const holder = (path) => {
  const cut = path.lastIndexOf('.');
  return [get(path.slice(0, cut)), path.slice(cut + 1)];
};
const set = (path, value) => {
  const [owner, key] = holder(path);
  owner[key] = value;
};
const serialize = () => `${JSON.stringify(state.data, null, 2)}\n`;
const isDirty = () => !sameContent(serialize(), state.baseText);
const mediaUrl = (path) => state.media.get(path)?.url || `../${path}`;
const mediaIn = (text) => new Set(text.match(new RegExp(`${MEDIA_DIR}/[\\w.-]+`, 'g')) || []);
const draftKey = () => `${state.repo.owner}/${state.repo.repo}`;

let toastTimer;
function toast(message, action) {
  clearTimeout(toastTimer);
  const box = $('toast');
  box.replaceChildren(h('span', {}, message), ...(action ? [action] : []));
  box.hidden = false;
  toastTimer = setTimeout(() => { box.hidden = true; }, action ? 9000 : 5000);
}

// 回傳使用者按下的按鈕；按 Esc 關閉則回傳空字串
function ask({ title, body, actions }) {
  const dialog = $('ask');
  $('ask-title').textContent = title;
  $('ask-body').textContent = body;
  $('ask-actions').replaceChildren(...actions.map((a) =>
    h('button', { value: a.value, class: a.class || '', autofocus: a.safe === true }, a.label)));
  dialog.returnValue = '';
  dialog.showModal();
  return new Promise((ok) => {
    dialog.addEventListener('close', () => { const v = dialog.returnValue; dialog.returnValue = ''; ok(v); }, { once: true });
  });
}

/* ---------- 變更、草稿、預覽 ---------- */

let draftTimer;
let previewTimer;
let ready = false;

const spotOf = (path) => path.match(/^(reels|posts|threads|videos)\.\d+/)?.[0] || '';

function changed({ rerender = false, at = '' } = {}) {
  state.spot = spotOf(at);
  updateStatus();
  clearTimeout(draftTimer);
  draftTimer = setTimeout(storeDraft, 400);
  schedulePreview();
  if (rerender) renderForm();
}

async function storeDraft() {
  try {
    if (!isDirty()) { await clearDraft(draftKey()); return; }
    const media = [...state.media].map(([path, m]) => [path, m.blob]);
    await saveDraft(draftKey(), { text: serialize(), sourceText: state.sourceText, media });
  } catch {
    $('status').textContent = '這個瀏覽器無法存草稿，請先發布再離開';
  }
}

function updateStatus() {
  if (state.busy) return;
  const dirty = isDirty();
  $('status').textContent = dirty ? '草稿已存在這台裝置' : '';
  $('publish').disabled = !dirty;
  $('discard').hidden = !dirty;
}

function schedulePreview(section) {
  clearTimeout(previewTimer);
  previewTimer = setTimeout(() => sendPreview(section), section ? 0 : 120);
}
function sendPreview(section) {
  if (!ready) return;
  const media = Object.fromEntries([...state.media].map(([path, m]) => [path, m.url]));
  const work = !state.look && state.tab === 'works' ? state.data.works[state.work] : null;
  frame.contentWindow.postMessage(
    { type: 'render', data: state.data, media, look: state.look, page: work ? 'work' : 'home', slug: work?.slug, section, spot: state.spot },
    location.origin,
  );
  state.spot = '';
}

function setLook(look) {
  state.look = look;
  if (look) state.lastLook = look;
  for (const b of $('looks').children) b.setAttribute('aria-pressed', String(b.dataset.look === look));
}

/* ---------- 欄位 ---------- */

let nextId = 0;

function text(label, path, { type = 'text', rows = false, required = false, hint, onchange, check } = {}) {
  const id = `f${(nextId += 1)}`;
  const error = h('p', { class: 'error', id: `${id}-e` });
  const describe = [hint && `${id}-h`, `${id}-e`].filter(Boolean).join(' ');
  const input = h(rows ? 'textarea' : 'input', {
    id, 'data-path': path, 'aria-describedby': describe, required,
    ...(rows ? {} : { type }),
    ...(type === 'url' ? { inputmode: 'url', autocapitalize: 'none', spellcheck: 'false', placeholder: 'https://' } : {}),
    ...(type === 'email' ? { autocapitalize: 'none', spellcheck: 'false' } : {}),
  });
  input.value = get(path) ?? '';
  const problem = () => {
    const value = input.value.trim();
    if (required && !value) return `請填寫${label}`;
    if (type === 'url' && value && !safeUrl(value)) return '網址要以 https:// 開頭';
    if (type === 'email' && value && !/^\S+@\S+\.\S+$/.test(value)) return '這不像完整的電子郵件地址';
    return check?.(value) || '';
  };
  const showProblem = () => {
    const message = problem();
    error.textContent = message;
    input.setAttribute('aria-invalid', String(Boolean(message)));
  };
  input.addEventListener('input', () => {
    set(path, input.value);
    onchange?.(input.value);
    if (error.textContent) showProblem();
    changed({ at: path });
  });
  input.addEventListener('blur', showProblem);
  return h('div', { class: 'field' },
    h('label', { for: id }, label), hint && h('p', { class: 'hint', id: `${id}-h` }, hint), input, error);
}

function choice(label, path, options, { shapes = false } = {}) {
  const name = `f${(nextId += 1)}`;
  return h('fieldset', { class: 'field' }, h('legend', {}, label),
    h('div', { class: shapes ? 'choices ratios' : 'choices' }, options.map((o) =>
      h('label', { 'data-field': shapes ? null : o.id, title: shapes ? o.name : null },
        h('input', {
          type: 'radio', name, value: o.id, checked: get(path) === o.id, 'data-path': path,
          onchange: () => { set(path, o.id); changed(); },
        }),
        shapes && h('span', { class: 'shape', style: `--r:${ratioValue(o.id)}` }),
        h('span', {}, shapes ? o.id : o.name)))));
}

function toggle(label, path) {
  return h('label', { class: 'check' },
    h('input', { type: 'checkbox', 'data-path': path, checked: get(path) === true, onchange: (e) => { set(path, e.target.checked); changed(); } }), label);
}

const keep = ({ path, blob }) => state.media.set(path, { blob, url: URL.createObjectURL(blob) });

// 注音等輸入法選字到一半時重畫欄位會吃掉字，等選完再畫
let composing = false;
$('form').addEventListener('compositionstart', () => { composing = true; });
$('form').addEventListener('compositionend', () => { composing = false; });
const typed = () => composing && new Promise((ok) => { $('form').addEventListener('compositionend', () => setTimeout(ok), { once: true }); });

async function addFiles(files, { prepare = prepareImage, onReady, at }) {
  if (prepare === prepareVideo) toast('正在處理影片');
  let failed = false;
  for (const file of files) {
    try {
      const ready = await prepare(file);
      keep(ready);
      if (ready.poster) keep(ready.poster);
      onReady(ready);
    } catch (error) { failed = true; toast(error.message); }
  }
  if (prepare === prepareVideo && !failed) $('toast').hidden = true;
  await typed();
  changed({ rerender: true, at });
}

const IMAGES = 'image/png,image/jpeg,image/webp,image/gif,image/avif';
function picker(label, options) {
  const input = h('input', {
    type: 'file', accept: options.accept || IMAGES, multiple: options.multiple, 'data-path': options.field,
    onchange: () => addFiles([...input.files], options),
  });
  return h('label', { class: 'file' }, label, input);
}

function dropZone(options, ...children) {
  const zone = h('div', {
    class: 'drop',
    ondragover: (e) => { e.preventDefault(); zone.classList.add('over'); },
    ondragleave: () => zone.classList.remove('over'),
    ondrop: (e) => {
      e.preventDefault();
      zone.classList.remove('over');
      const files = [...e.dataTransfer.files];
      if (files.length) addFiles(options.multiple ? files : files.slice(0, 1), options);
    },
  }, ...children);
  return zone;
}

function image(label, path, { onReady, fallback = '' } = {}) {
  const value = get(path);
  const shown = value ? mediaUrl(value) : fallback;
  const [owner, key] = holder(path);
  const options = { at: path, field: path, onReady: (img) => { owner[key] = img.path; onReady?.(img); } };
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label),
    dropZone(options,
      shown && h('img', { src: shown, alt: '' }),
      picker(shown ? '換一張' : '選擇或拖放圖片', options),
      value && h('button', { type: 'button', class: 'ghost', onclick: () => { set(path, ''); changed({ rerender: true, at: path }); } }, '移除')));
}

function video(label, path) {
  const item = get(path);
  const options = {
    at: path, field: `${path}.file`, accept: 'video/mp4,video/quicktime,.mp4,.mov', prepare: prepareVideo,
    onReady: (v) => Object.assign(item, { file: v.path, w: v.w, h: v.h, poster: v.poster.path }),
  };
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label),
    dropZone(options,
      item.file && h('img', { src: mediaUrl(item.poster), alt: '' }),
      picker(item.file ? '換一支' : '選擇或拖放影片', options),
      item.file && h('button', {
        type: 'button', class: 'ghost',
        onclick: () => { Object.assign(item, { file: '', w: 0, h: 0, poster: '' }); changed({ rerender: true, at: path }); },
      }, '移除')));
}

function gallery(label, path) {
  const images = get(path);
  const options = { multiple: true, at: path, field: path, onReady: ({ path: src, w, h: height }) => images.push({ src, w, h: height }) };
  return h('div', { class: 'field' }, h('span', { class: 'label' }, label),
    images.map((img, i) => h('div', { class: 'shot' },
      h('img', { src: mediaUrl(img.src), alt: `第 ${i + 1} 張` }),
      moveButtons(path, i, images.length, `第 ${i + 1} 張`),
      iconButton('remove', `刪除第 ${i + 1} 張`, { onclick: () => removeItem(path, i, `第 ${i + 1} 張`) }))),
    dropZone(options, picker('選擇或拖放圖片', options)));
}

/* ---------- 可增減、排序的清單 ---------- */

const opened = new WeakSet();

function moveItem(path, from, to) {
  const list = get(path);
  list.splice(to, 0, ...list.splice(from, 1));
  changed({ rerender: true, at: `${path}.${to}` });
}
function focusMove(path, index, direction) {
  const target = $('form').querySelector(`[data-move="${path}.${index}.${direction}"]`);
  (target?.disabled ? target.parentElement.querySelector('.icon:not(:disabled)') : target)?.focus();
}
const moveButtons = (path, index, length, name) => ['up', 'down'].map((dir) => {
  const to = index + (dir === 'up' ? -1 : 1);
  return iconButton(dir, `${dir === 'up' ? '上移' : '下移'}${name}`, {
    disabled: to < 0 || to >= length, 'data-move': `${path}.${index}.${dir}`,
    onclick: () => { moveItem(path, index, to); focusMove(path, to, dir); },
  });
});
function removeItem(path, index, name) {
  const list = get(path);
  const [item] = list.splice(index, 1);
  changed({ rerender: true, at: path });
  toast(`已刪除「${name}」`, h('button', {
    type: 'button',
    onclick: () => { list.splice(Math.min(index, list.length), 0, item); $('toast').hidden = true; changed({ rerender: true }); },
  }, '復原'));
}

// first：新的一件放最前面，新增按鈕也在最上面
function list(path, { titleOf, untitled, thumbOf, fields, add, blank, first = false }) {
  const items = get(path);
  const adder = add && h('button', {
    type: 'button', class: first ? 'primary' : '',
    onclick: () => {
      const item = blank();
      const at = `${path}.${first ? 0 : items.length}`;
      items[first ? 'unshift' : 'push'](item);
      opened.add(item);
      changed({ rerender: true, at });
      $('form').querySelector(`[data-item="${at}"] :is(input, textarea)`)?.focus();
    },
  }, add);
  return h('div', { class: 'list' }, first && adder,
    items.map((item, i) => {
      const title = () => titleOf(item) || untitled;
      const name = h('span', {}, title());
      const thumb = thumbOf && h('i', { class: 'mini' });
      const refresh = () => {
        name.textContent = title();
        const src = thumbOf?.(item);
        if (thumb) thumb.style.backgroundImage = src ? `url("${src}")` : '';
      };
      refresh();
      return h('div', { class: 'item' },
        h('details', {
          'data-item': `${path}.${i}`, open: opened.has(item),
          ontoggle: (e) => { if (e.target.open) opened.add(item); else opened.delete(item); },
        }, h('summary', {
          onclick: (e) => { if (!e.currentTarget.parentElement.open) { state.spot = spotOf(`${path}.${i}`); if (state.spot) schedulePreview(); } },
        }, thumb, name), h('div', { class: 'item-body' }, fields(`${path}.${i}`, refresh))),
        h('div', { class: 'item-tools' },
          moveButtons(path, i, items.length, `「${title()}」`),
          iconButton('remove', `刪除「${title()}」`, { onclick: () => removeItem(path, i, title()) })));
    }),
    !first && adder);
}

/* ---------- 各分頁 ---------- */

const TABS = {
  home: { name: '首頁', section: 'top', render: homeForm },
  reels: { name: 'Reels', section: 'reels', render: reelsForm, look: true },
  posts: { name: '貼文', section: 'posts', render: postsForm, look: true },
  videos: { name: '影片', section: 'videos', render: videosForm, look: true },
  works: { name: '作品', section: 'works', render: worksForm, look: false },
  resume: { name: '履歷', section: 'resume', render: resumeForm },
  contact: { name: '聯絡', section: 'contact', render: contactForm },
  settings: { name: '設定', section: 'top', render: settingsForm },
};

function homeForm() {
  return [
    text('名字', 'profile.name', { required: true }),
    text('介紹', 'profile.intro', { rows: true }),
    h('div', { class: 'field' }, h('span', { class: 'label' }, '三個專長'),
      h('div', { class: 'trio' }, FIELD_IDS.map((id, i) => {
        const input = h('input', {
          type: 'text', 'aria-label': `專長 ${i + 1}`, 'data-path': `fields.${i}.name`,
          oninput: () => { set(`fields.${i}.name`, input.value); changed(); },
        });
        input.value = get(`fields.${i}.name`);
        return input;
      }))),
    image('主視覺背景圖', 'profile.heroImage'),
    text('作品精華影片', 'profile.reel', { type: 'url', hint: 'YouTube 或 Vimeo 網址' }),
  ];
}

/* ---------- Reels、貼文、影片 ---------- */

function newId(prefix) {
  const used = new Set([...state.data.reels, ...state.data.posts, ...state.data.videos].map((x) => x.id));
  let id;
  do { id = `${prefix}-${crypto.randomUUID().slice(0, 6)}`; } while (used.has(id));
  return id;
}
const blankClip = (prefix) => () => ({ id: newId(prefix), title: '', file: '', w: 0, h: 0, poster: '', cover: '', link: '', note: '' });
const clipThumb = (x) => {
  const own = x.cover || x.poster;
  return own ? mediaUrl(own) : parseVideo(x.link)?.thumb;
};
const noteField = (at) => text('說明', `${at}.note`, { rows: true, hint: '點開作品時顯示' });

function reelsForm() {
  return [list('reels', {
    first: true, add: '新增 Reels', blank: blankClip('r'), titleOf: (x) => x.title, untitled: '未命名的 Reels', thumbOf: clipThumb,
    fields: (at, refresh) => [
      video('影片', at),
      text('標題', `${at}.title`, { required: true, onchange: refresh }),
      text('Instagram 連結', `${at}.link`, { type: 'url', onchange: refresh }),
      noteField(at),
      image('封面', `${at}.cover`, { fallback: get(`${at}.poster`) && mediaUrl(get(`${at}.poster`)) }),
    ],
  })];
}

function postsForm() {
  return [
    h('h2', { style: 'margin-top:0' }, 'IG 貼文'),
    list('posts', {
      first: true, add: '新增 IG 貼文', blank: () => ({ id: newId('p'), title: '', images: [], link: '', note: '' }),
      titleOf: (x) => x.title, untitled: '未命名的貼文', thumbOf: (x) => x.images[0] && mediaUrl(x.images[0].src),
      fields: (at, refresh) => [
        gallery('圖片', `${at}.images`),
        text('標題', `${at}.title`, { required: true, onchange: refresh }),
        text('Instagram 連結', `${at}.link`, { type: 'url' }),
        noteField(at),
      ],
    }),
    h('h2', { id: 'threads-form' }, 'Threads'),
    list('threads', {
      first: true, add: '新增 Threads', blank: () => ({ text: '', link: '' }), titleOf: (x) => x.text.trim(), untitled: '還沒有內容',
      fields: (at, refresh) => [
        text('內容', `${at}.text`, { rows: true, required: true, onchange: refresh }),
        text('Threads 連結', `${at}.link`, { type: 'url' }),
      ],
    }),
  ];
}

function videosForm() {
  return [list('videos', {
    first: true, add: '新增影片', blank: blankClip('v'), titleOf: (x) => x.title, untitled: '未命名的影片', thumbOf: clipThumb,
    fields: (at, refresh) => [
      text('YouTube 或 Vimeo 網址', `${at}.link`, { type: 'url', onchange: refresh }),
      video('或上傳影片檔', at),
      text('標題', `${at}.title`, { required: true, onchange: refresh }),
      noteField(at),
      image('封面', `${at}.cover`, { fallback: clipThumb({ ...get(at), cover: '' }) }),
    ],
  })];
}

/* ---------- 作品頁 ---------- */

const slugProblem = (index) => (value) => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(value)) return '只能用小寫英文、數字和連字號';
  if (state.data.works.some((w, i) => i !== index && w.slug === value)) return '另一件作品已經用了這個網址';
  return '';
};
function newSlug() {
  let n = state.data.works.length + 1;
  while (state.data.works.some((w) => w.slug === `work-${n}`)) n += 1;
  return `work-${n}`;
}

function openWork(index) {
  state.tab = 'works';
  state.work = index;
  setLook('');
  renderForm({ top: true });
  sendPreview();
}

function worksForm() {
  if (state.data.works[state.work]) return workForm(state.work);
  const { works } = state.data;
  return [
    h('button', {
      type: 'button', class: 'primary',
      onclick: () => {
        works.unshift({
          slug: newSlug(), title: '', field: 'design', ratio: '16:9', cover: '', summary: '', client: '',
          year: String(new Date().getFullYear()), role: '', tools: '', video: '', link: '', story: [], metrics: [], images: [], hidden: false,
        });
        changed();
        openWork(0);
        $('form').querySelector('[data-path="works.0.title"]').focus();
      },
    }, '新增作品'),
    h('div', { class: 'list' }, works.map((work, i) => {
      const src = work.cover ? mediaUrl(work.cover) : parseVideo(work.video)?.thumb;
      const thumb = h('span', { style: `--r:${ratioValue(work.ratio)}` });
      if (src) thumb.style.backgroundImage = `url("${src}")`;
      return h('div', { class: `work-row${work.hidden ? ' off' : ''}`, 'data-field': work.field },
        h('span', { class: 'thumb' }, thumb),
        h('button', { type: 'button', class: 'work-open', onclick: () => openWork(i) }, `${work.title || '未命名作品'}${work.hidden ? '（已隱藏）' : ''}`),
        moveButtons('works', i, works.length, `「${work.title}」`));
    })),
  ];
}

function workForm(index) {
  const p = `works.${index}`;
  const work = state.data.works[index];
  const matchRatio = (img) => {
    const r = img.w / img.h;
    const best = RATIOS.reduce((a, b) => (Math.abs(Math.log(ratioValue(b.id) / r)) < Math.abs(Math.log(ratioValue(a.id) / r)) ? b : a));
    if (best.id !== work.ratio) { work.ratio = best.id; toast(`已依圖片把比例改成 ${best.id}`); }
  };
  return [
    h('div', {}, h('button', { type: 'button', onclick: () => { state.work = -1; renderForm({ top: true }); schedulePreview('works'); } }, '回到所有作品')),
    text('標題', `${p}.title`, { required: true }),
    choice('類型', `${p}.field`, state.data.fields),
    image('封面', `${p}.cover`, { onReady: matchRatio }),
    choice('比例', `${p}.ratio`, RATIOS, { shapes: true }),
    text('影片', `${p}.video`, { type: 'url', hint: 'YouTube 或 Vimeo 網址，可在頁面內播放' }),
    text('簡介', `${p}.summary`, { rows: true }),
    h('div', { class: 'pair' }, text('客戶', `${p}.client`), text('年份', `${p}.year`)),
    text('負責項目', `${p}.role`),
    text('工具', `${p}.tools`),
    h('h2', {}, '成效數字'),
    list(`${p}.metrics`, {
      titleOf: (m) => [m.value, m.label].filter(Boolean).join('　'), untitled: '未填寫', add: '新增數字', blank: () => ({ value: '', label: '' }),
      fields: (at, refresh) => h('div', { class: 'pair' }, text('數字', `${at}.value`, { onchange: refresh }), text('說明', `${at}.label`, { onchange: refresh })),
    }),
    h('h2', {}, '內文段落'),
    list(`${p}.story`, {
      titleOf: (s) => s.heading, untitled: '未命名段落', add: '新增段落', blank: () => ({ heading: '', body: '' }),
      fields: (at, refresh) => [text('小標', `${at}.heading`, { onchange: refresh }), text('內容', `${at}.body`, { rows: true })],
    }),
    h('h2', {}, '更多圖片'),
    list(`${p}.images`, {
      titleOf: (m) => m.alt, untitled: '圖片',
      fields: (at, refresh) => [
        h('img', { src: mediaUrl(get(`${at}.src`)), alt: '', style: 'max-width:100%;max-height:14rem' }),
        text('圖片說明', `${at}.alt`, { onchange: refresh }),
      ],
    }),
    (() => {
      const options = { multiple: true, onReady: (img) => work.images.push({ src: img.path, alt: '', w: img.w, h: img.h }) };
      return dropZone(options, picker('選擇或拖放多張圖片', options));
    })(),
    h('h2', {}, '頁面'),
    text('線上版本連結', `${p}.link`, { type: 'url' }),
    text('網址名稱', `${p}.slug`, { required: true, check: slugProblem(index) }),
    toggle('先不顯示在網站上', `${p}.hidden`),
    h('div', {}, h('button', {
      type: 'button', class: 'danger',
      onclick: () => { state.work = -1; removeItem('works', index, work.title || '未命名作品'); renderForm({ top: true }); schedulePreview('works'); },
    }, '刪除這件作品')),
  ];
}

function resumeForm() {
  return [
    h('h2', { style: 'margin-top:0' }, '工作經歷'),
    list('jobs', {
      titleOf: (j) => [j.title, j.company].filter(Boolean).join('　'), untitled: '未填寫的經歷', add: '新增經歷',
      blank: () => ({ title: '', company: '', start: '', end: '', fields: [], body: '' }),
      fields: (at, refresh) => [
        text('職稱', `${at}.title`, { onchange: refresh }),
        text('公司', `${at}.company`, { onchange: refresh }),
        h('div', { class: 'pair' }, text('開始', `${at}.start`), text('結束', `${at}.end`)),
        h('fieldset', { class: 'field' }, h('legend', {}, '涵蓋專長'),
          h('div', { class: 'choices' }, state.data.fields.map((f) => h('label', { 'data-field': f.id },
            h('input', {
              type: 'checkbox', checked: get(`${at}.fields`).includes(f.id),
              onchange: (e) => {
                const now = new Set(get(`${at}.fields`));
                if (e.target.checked) now.add(f.id); else now.delete(f.id);
                set(`${at}.fields`, FIELD_IDS.filter((id) => now.has(id)));
                changed();
              },
            }), h('span', {}, f.name))))),
        text('工作內容', `${at}.body`, { rows: true, hint: '一行一點' }),
      ],
    }),
    h('h2', {}, '技能'),
    ...state.data.fields.map((f, i) => text(f.name, `fields.${i}.skills`, { rows: true, hint: i === 0 ? '一行一項' : undefined })),
    h('h2', {}, '學歷'),
    list('education', {
      titleOf: (e) => e.school, untitled: '未填寫的學歷', add: '新增學歷', blank: () => ({ school: '', degree: '', period: '' }),
      fields: (at, refresh) => [text('學校', `${at}.school`, { onchange: refresh }), text('科系與學位', `${at}.degree`), text('期間', `${at}.period`)],
    }),
    h('h2', {}, '列印時的抬頭'),
    text('專業描述', 'profile.role'),
    text('所在地', 'profile.location'),
  ];
}

function contactForm() {
  return [
    text('標題', 'contact.heading'),
    text('電子郵件', 'contact.email', { type: 'email' }),
    h('h2', {}, '連結'),
    list('contact.links', {
      titleOf: (l) => l.label || l.url, untitled: '未填寫的連結', add: '新增連結', blank: () => ({ label: '', url: '' }),
      fields: (at, refresh) => [text('名稱', `${at}.label`, { onchange: refresh }), text('網址', `${at}.url`, { type: 'url', onchange: refresh })],
    }),
  ];
}

function settingsForm() {
  const account = readConnection();
  const { owner, repo } = state.repo;
  const importer = h('input', { type: 'file', accept: 'application/json,.json', onchange: () => importBackup(importer.files[0]) });
  return [
    text('網站標題', 'settings.title'),
    text('網站描述', 'settings.description', { rows: true }),
    image('分享縮圖', 'settings.shareImage'),
    toggle('讓 Google 等搜尋引擎找得到', 'settings.searchable'),
    h('h2', {}, 'GitHub'),
    account
      ? h('div', { class: 'row' }, h('span', { style: 'flex:1' }, `已用 ${account.login} 連結 ${owner}/${repo}`),
        h('button', { type: 'button', onclick: () => { forgetConnection(); renderForm(); toast('已中斷連結'); } }, '中斷連結'))
      : h('div', {}, h('button', { type: 'button', onclick: () => connect().then((c) => c && renderForm()) }, '連結 GitHub')),
    h('h2', {}, '備份'),
    h('div', { class: 'row' },
      h('button', { type: 'button', onclick: downloadBackup }, '下載文字內容'),
      h('label', { class: 'file' }, '匯入備份', importer)),
  ];
}

function downloadBackup() {
  const url = URL.createObjectURL(new Blob([serialize()], { type: 'application/json' }));
  h('a', { href: url, download: `site-${new Date().toISOString().slice(0, 10)}.json` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function importBackup(file) {
  if (!file) return;
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.works) || !parsed.profile) throw new Error('shape');
    state.data = normalize({ ...state.data, ...parsed }); // 舊備份沒有的區塊保留現在的內容
    changed({ rerender: true });
    toast('已匯入，確認預覽後再發布');
  } catch { toast('這不是從這裡下載的備份檔，內容沒有變動。'); }
}

/* ---------- 畫面 ---------- */

function renderForm({ top = false } = {}) {
  const form = $('form');
  const y = top ? 0 : form.scrollTop;
  const active = form.contains(document.activeElement) ? document.activeElement : null;
  const { selectionStart: from, selectionEnd: to } = active || {};
  form.replaceChildren(...TABS[state.tab].render().filter(Boolean));
  form.scrollTop = y;
  // 重畫後游標留在原本的欄位
  const again = active?.dataset.path && form.querySelector(`[data-path="${active.dataset.path}"]`);
  if (again) {
    again.focus({ preventScroll: true });
    if (typeof from === 'number' && again.type !== 'file') again.setSelectionRange(from, to);
  }
  $('tabs').replaceChildren(...Object.entries(TABS).map(([id, tab]) =>
    h('button', { type: 'button', 'aria-current': state.tab === id ? 'page' : null, 'data-tab': id, onclick: () => openTab(id) }, tab.name)));
}

function openTab(id) {
  state.tab = id;
  state.work = -1;
  if (TABS[id].look === true && !state.look) setLook(state.lastLook);
  if (TABS[id].look === false) setLook('');
  renderForm({ top: true });
  sendPreview(TABS[id].section);
  $('tabs').querySelector(`[data-tab="${id}"]`).focus();
}

// 點預覽 → 找到對應欄位並聚焦
const TAB_OF = { reels: 'reels', posts: 'posts', threads: 'posts', videos: 'videos', contact: 'contact', jobs: 'resume', education: 'resume' };

function openPath(path) {
  const [root, index, key] = path.split('.');
  document.body.classList.remove('is-preview');
  $('toggle-preview').setAttribute('aria-pressed', 'false');
  let focus = path;
  if (root === 'works') {
    if (state.tab !== 'works' || state.work !== Number(index)) openWork(Number(index));
    if (!key) focus = `${path}.title`;
  } else {
    state.tab = key === 'skills' ? 'resume' : TAB_OF[root] || 'home';
    state.work = -1;
    const item = path.match(/^((reels|posts|threads|videos|jobs|education)|contact\.links)\.\d+/)?.[0];
    if (item) opened.add(get(item));
    if (TABS[state.tab].look && !state.look) { setLook(state.lastLook); schedulePreview(TABS[state.tab].section); }
    if (item === path && TABS[state.tab].look) focus = `${path}.${root === 'threads' ? 'text' : 'title'}`;
    renderForm();
  }
  const form = $('form');
  const target = form.querySelector(`[data-path="${focus}"]`)
    || form.querySelector(`[data-item="${path}"] :is(input, textarea)`)
    || form.querySelector(`[data-item^="${path}."] summary`);
  target?.scrollIntoView({ block: 'center' });
  target?.focus({ preventScroll: true });
}

function fitPreview() {
  const screen = $('screen');
  const width = document.body.classList.contains('is-preview') && innerWidth < 900
    ? screen.clientWidth
    : Number(document.querySelector('[data-width][aria-pressed="true"]').dataset.width);
  const scale = Math.min(1, screen.clientWidth / width);
  frame.style.width = `${width}px`;
  frame.style.height = `${screen.clientHeight / scale}px`;
  frame.style.transform = `translateX(${Math.max(0, (screen.clientWidth - width * scale) / 2)}px) scale(${scale})`;
}

/* ---------- GitHub 連結與發布 ---------- */

const connectionKey = () => `cv-editor:${state.repo.owner}/${state.repo.repo}`;
function readConnection() {
  const raw = sessionStorage.getItem(connectionKey()) || localStorage.getItem(connectionKey());
  try { return raw ? JSON.parse(raw) : null; } catch { return null; }
}
function forgetConnection() {
  sessionStorage.removeItem(connectionKey());
  localStorage.removeItem(connectionKey());
}
const clientFor = (token) => createClient({ ...state.repo, token });

function connect(message = '') {
  const dialog = $('connect');
  const form = $('connect-form');
  const { owner, repo } = state.repo;
  const query = new URLSearchParams({
    name: `${repo} 編輯`.slice(0, 40), description: `編輯 ${owner}/${repo} 網站內容`, target_name: owner, expires_in: '180', contents: 'write',
  });
  $('token-link').href = `https://github.com/settings/personal-access-tokens/new?${query}`;
  $('repo-name').textContent = repo;
  $('connect-error').textContent = message;
  form.reset();
  dialog.showModal();
  return new Promise((ok) => {
    let result = null;
    const submit = async (event) => {
      event.preventDefault();
      const token = $('token').value.trim();
      const button = $('connect-submit');
      button.disabled = true;
      $('connect-error').textContent = '';
      try {
        const account = await clientFor(token).check();
        result = { token, ...account };
        forgetConnection();
        ($('remember').checked ? localStorage : sessionStorage).setItem(connectionKey(), JSON.stringify(result));
        dialog.close();
      } catch (error) {
        $('connect-error').textContent = error.message;
        $('token').focus();
      } finally { button.disabled = false; }
    };
    form.addEventListener('submit', submit);
    dialog.addEventListener('close', () => { form.removeEventListener('submit', submit); form.reset(); ok(result); }, { once: true });
  });
}

function firstProblem() {
  const { data } = state;
  if (!data.profile.name.trim()) return { path: 'profile.name', message: '請填寫名字' };
  const pieces = [
    ['reels', '一支 Reels', 'file', '還沒有影片', (x) => x.file || (x.cover && x.link.trim())],
    ['posts', '一則 IG 貼文', 'images', '還沒有圖片', (x) => x.images.length],
    ['videos', '一支影片', 'link', '需要影片檔，或 YouTube、Vimeo 網址', (x) => x.file || ['embed', 'file'].includes(parseVideo(x.link)?.kind)],
  ];
  for (const [key, what, field, missing, complete] of pieces) {
    for (const [i, item] of data[key].entries()) {
      if (!item.title.trim()) return { path: `${key}.${i}.title`, message: `有${what}還沒有標題` };
      if (item.link.trim() && !safeUrl(item.link)) return { path: `${key}.${i}.link`, message: `「${item.title}」的網址不完整` };
      if (!complete(item)) return { path: `${key}.${i}.${field}`, message: `「${item.title}」${missing}` };
    }
  }
  for (const [i, item] of data.threads.entries()) {
    if (!item.text.trim()) return { path: `threads.${i}.text`, message: '有一則 Threads 還沒有內容' };
    if (item.link.trim() && !safeUrl(item.link)) return { path: `threads.${i}.link`, message: '有一則 Threads 的網址不完整' };
  }
  for (const [i, work] of data.works.entries()) {
    if (!work.title.trim()) return { path: `works.${i}.title`, message: '有一件作品還沒有標題' };
    const slug = slugProblem(i)(work.slug);
    if (slug) return { path: `works.${i}.slug`, message: `「${work.title}」的網址名稱：${slug}` };
    for (const key of ['video', 'link']) {
      if (work[key].trim() && !safeUrl(work[key])) return { path: `works.${i}.${key}`, message: `「${work.title}」有一個網址不完整` };
    }
  }
  const link = data.contact.links.findIndex((l) => l.url.trim() && !safeUrl(l.url));
  if (link >= 0) return { path: `contact.links.${link}`, message: '有一個聯絡連結的網址不完整' };
  if (data.profile.reel.trim() && !safeUrl(data.profile.reel)) return { path: 'profile.reel', message: '作品精華影片的網址不完整' };
  return null;
}

const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });

// 部署完成後，網站上的 build.json 會換成這次的 commit
async function waitUntilLive(commit) {
  if (['localhost', '127.0.0.1'].includes(location.hostname)) return 'local';
  const until = Date.now() + 5 * 60 * 1000;
  while (Date.now() < until) {
    await sleep(4000);
    try {
      const response = await fetch(`../build.json?t=${Date.now()}`, { cache: 'no-store' });
      if (response.ok && (await response.json()).commit === commit) return 'live';
    } catch { /* 網路暫時中斷，下一輪再試 */ }
  }
  return 'late';
}

function setBusy(label) {
  state.busy = Boolean(label);
  $('publish').disabled = state.busy;
  $('discard').hidden = true;
  if (label) $('status').textContent = label;
  else updateStatus();
}

async function publish({ force = false } = {}) {
  if (state.busy) return;
  const problem = firstProblem();
  if (problem) {
    openPath(problem.path);
    toast(problem.message);
    return;
  }
  const account = readConnection() || await connect();
  if (!account) return;

  const sent = serialize();
  const used = mediaIn(sent);
  const media = new Map([...state.media].filter(([path]) => used.has(path)).map(([path, m]) => [path, m.blob]));
  const remove = [...mediaIn(state.sourceText)].filter((path) => !used.has(path));
  setBusy('準備發布');
  let commit;
  try {
    commit = await clientFor(account.token).publish({
      text: sent, baseText: state.sourceText, media, remove, force,
      message: '從編輯頁更新網站內容',
      author: { name: account.login, email: `${account.id}+${account.login}@users.noreply.github.com` },
      onStep: ({ step, done, total }) => { $('status').textContent = step === 'files' ? `上傳檔案 ${done + 1}/${total}` : '儲存內容'; },
    });
  } catch (error) {
    setBusy('');
    if (error.kind === 'auth') { forgetConnection(); if (await connect(error.message)) publish({ force }); return; }
    if (error.kind === 'conflict') { await resolveConflict(account); return; }
    toast(error.message || '發布失敗，請再試一次。草稿還在。');
    return;
  }

  state.sourceText = sent;
  state.baseText = sent;
  await storeDraft();
  setBusy('已儲存，網站更新中');
  const result = await waitUntilLive(commit);
  setBusy('');
  if (result === 'live') toast('網站已更新', h('a', { href: state.look ? `../${state.look}/` : '../', target: '_blank', rel: 'noopener' }, '看網站'));
  else if (result === 'local') toast('已存到 GitHub');
  else toast('內容已存到 GitHub，但網站還沒更新完成，請稍後重新整理網站確認。');
}

async function resolveConflict(account) {
  const answer = await ask({
    title: 'GitHub 上有較新的內容',
    body: '可能是另一台電腦先發布了。用你的草稿發布會蓋過那一版；載入最新版會捨棄你這次的變更。',
    actions: [
      { value: '', label: '先不處理', class: 'ghost', safe: true },
      { value: 'theirs', label: '載入最新版' },
      { value: 'mine', label: '用我的草稿發布', class: 'primary' },
    ],
  });
  if (answer === 'mine') publish({ force: true });
  if (answer === 'theirs') {
    try { await useContent(await clientFor(account.token).load()); toast('已載入最新版'); }
    catch (error) { toast(error.message); }
  }
}

function adopt(source) {
  state.sourceText = source;
  state.data = normalize(JSON.parse(source));
  state.baseText = serialize();
}

async function useContent(source) {
  adopt(source);
  for (const m of state.media.values()) URL.revokeObjectURL(m.url);
  state.media.clear();
  state.work = -1;
  await clearDraft(draftKey()).catch(() => {});
  renderForm({ top: true });
  updateStatus();
  sendPreview(TABS[state.tab].section);
}

/* ---------- 啟動 ---------- */

const fetchText = async (url) => {
  const response = await fetch(url, { cache: 'no-store' });
  if (!response.ok) throw new Error(url);
  return response.text();
};

async function start() {
  state.repo = JSON.parse(await fetchText('../build.json'));
  let source = await fetchText('../content/site.json');
  const account = readConnection();
  if (account) {
    // 剛發布完還在部署時，GitHub 上的內容會比網站新
    try { source = await clientFor(account.token).load(); }
    catch (error) { if (error.kind === 'auth') forgetConnection(); }
  }
  adopt(source);

  const draft = await loadDraft(draftKey()).catch(() => null);
  if (draft && !sameContent(draft.text, state.baseText)) {
    // 草稿保留它當初依據的版本，這樣別處若已更新，發布時才會提醒
    adopt(draft.sourceText);
    state.data = normalize({ ...JSON.parse(source), ...JSON.parse(draft.text) }); // 舊草稿沒有的區塊用現在的內容
    for (const [path, blob] of draft.media) state.media.set(path, { blob, url: URL.createObjectURL(blob) });
  }

  const wanted = location.hash.match(/^#works\/([\w-]+)$/)?.[1];
  const index = state.data.works.findIndex((w) => w.slug === wanted);
  if (index >= 0) { state.tab = 'works'; state.work = index; }
  renderForm();
  updateStatus();
  sendPreview();
}

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== frame.contentWindow) return;
  const { type, path, slug, section } = event.data || {};
  if (type === 'ready') { ready = true; if (state.data) sendPreview(); }
  if (type === 'edit') openPath(path);
  if (type === 'open-work') openWork(state.data.works.findIndex((w) => w.slug === slug));
  if (type === 'open-home') openTab({ works: 'works', resume: 'resume', contact: 'contact' }[section] || 'home');
});

$('publish').addEventListener('click', () => publish());
$('discard').addEventListener('click', async () => {
  const answer = await ask({
    title: '放棄所有未發布的變更？', body: '草稿會刪除，內容回到上次發布的版本。',
    actions: [{ value: '', label: '繼續編輯', class: 'ghost', safe: true }, { value: 'yes', label: '放棄變更', class: 'danger' }],
  });
  if (answer === 'yes') await useContent(state.sourceText);
});
$('toggle-preview').addEventListener('click', (event) => {
  const on = document.body.classList.toggle('is-preview');
  event.target.setAttribute('aria-pressed', String(on));
  fitPreview();
});
$('looks').append(...[{ id: '', name: '目前首頁' }, ...LOOKS].map(({ id, name }) =>
  h('button', {
    type: 'button', 'data-look': id, 'aria-pressed': String(id === state.look),
    onclick: () => { setLook(id); sendPreview(TABS[state.tab].section); },
  }, name)));
for (const button of document.querySelectorAll('[data-width]')) {
  button.addEventListener('click', () => {
    for (const b of document.querySelectorAll('[data-width]')) b.setAttribute('aria-pressed', String(b === button));
    fitPreview();
  });
}
for (const button of document.querySelectorAll('[data-close]')) button.addEventListener('click', () => button.closest('dialog').close());
new ResizeObserver(fitPreview).observe($('screen'));

start().catch(() => {
  $('publish').disabled = true;
  $('form').replaceChildren(h('p', {}, '內容載入失敗，請檢查網路後重新整理這一頁。'));
});
