import { renderBody } from '../assets/render.js';
import { init } from '../assets/site.js';
import { renderLook } from '../assets/styles.js';
import { init as initLook } from '../assets/viewer.js';

let stop;
let current = '';
document.body.dataset.preview = 'again';

const homeSheets = [...document.querySelectorAll('link[data-home]')];
const lookFonts = Object.assign(document.createElement('link'), { rel: 'stylesheet' });
const lookStyle = document.createElement('style');
const SECTIONS = { resume: 'cv', contact: 'mail' }; // 三款的分區名稱與首頁不同

const send = (message) => parent.postMessage(message, location.origin);
const jump = (options) => scrollTo({ behavior: 'instant', ...options });

function dress(look) {
  for (const sheet of homeSheets) sheet.disabled = Boolean(look);
  document.body.classList.toggle('look', Boolean(look));
  if (!look) { lookFonts.remove(); lookStyle.remove(); }
}

function drawLook({ look, data, media, section, spot }, y) {
  const rails = [...document.querySelectorAll('[data-rail]')].map((r) => r.scrollLeft);
  const { fonts, css, body } = renderLook(look, data, { assets: '../assets/', edit: true, media: (path) => media[path] || `../${path}` });
  if (lookFonts.href !== fonts) lookFonts.href = fonts;
  if (lookStyle.textContent !== css) lookStyle.textContent = css;
  if (!lookStyle.isConnected) document.head.prepend(lookFonts, lookStyle);
  document.body.innerHTML = body;
  stop = initLook();
  jump({ top: y });
  document.querySelectorAll('[data-rail]').forEach((r, i) => r.scrollTo({ left: rails[i] || 0, behavior: 'instant' }));
  if (section) document.getElementById(SECTIONS[section] || section)?.scrollIntoView({ behavior: 'instant' });
  // 正在編輯的那一件不在畫面內時，捲過去（同一件在開場也可能出現，取最後一個）
  const target = spot && [...document.querySelectorAll(`[data-edit="${spot}"]`)].at(-1);
  if (!target) return;
  const r = target.getBoundingClientRect();
  const inside = r.top >= 0 && r.left >= 0 && r.right <= innerWidth && Math.min(r.bottom, r.top + innerHeight * 0.8) <= innerHeight;
  if (!inside) target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
}

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent || event.data?.type !== 'render') return;
  const { data, media, look, page, slug, section } = event.data;
  const key = look || (page === 'work' ? `work/${slug}` : 'home');
  const y = key === current ? scrollY : 0;
  current = key;
  stop?.();
  dress(look);
  if (look) { drawLook(event.data, section ? 0 : y); return; }
  document.body.innerHTML = renderBody(data, {
    page, slug, root: '../', edit: true, media: (path) => media[path] || `../${path}`,
  });
  stop = init(document.body);
  const target = section && document.getElementById(section);
  if (target) target.scrollIntoView();
  else scrollTo(0, y);
});

// 點預覽裡的內容，左邊就打開對應的欄位
document.addEventListener('click', (event) => {
  const spot = event.target.closest('[data-edit]');
  const link = event.target.closest('a');
  if (spot) {
    event.preventDefault();
    event.stopImmediatePropagation();
    send({ type: 'edit', path: spot.dataset.edit });
    return;
  }
  if (event.target.closest('[data-print]')) event.stopImmediatePropagation();
  if (!link) return;
  event.preventDefault();
  const hash = new URL(link.href, location.href).hash.slice(1);
  const slug = link.getAttribute('href').match(/works\/([\w-]+)\/$/)?.[1];
  if (slug) send({ type: 'open-work', slug });
  else if (document.getElementById(hash)) document.getElementById(hash).scrollIntoView();
  else if (!current.match(/^[abd]$/)) send({ type: 'open-home', section: hash });
}, true);

send({ type: 'ready' });
