import { RATIOS, ratioValue } from './render.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/* ---------- 主視覺畫板：名字隨畫板比例重新排版 ---------- */

// 量出名字在字寬 50、100、150 時的寬度（以 em 計）與字高，之後只做內插，不必每一格重新量測。
function measure(word) {
  const span = word.querySelector('span');
  const probe = span.cloneNode(true);
  probe.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap;font-size:100px;display:inline-block';
  word.append(probe);
  const widths = [50, 100, 150].map((s) => {
    probe.style.fontVariationSettings = `"wdth" ${s}`;
    return probe.getBoundingClientRect().width / 100;
  });
  const pen = document.createElement('canvas').getContext('2d');
  const style = getComputedStyle(probe);
  pen.font = `${style.fontWeight} 100px ${style.fontFamily}`;
  const box = pen.measureText(span.textContent.toUpperCase());
  probe.remove();
  return {
    widths,
    ascent: box.actualBoundingBoxAscent / 100 || 0.72,
    descent: Math.max(0, box.actualBoundingBoxDescent / 100 || 0),
  };
}

function fitWord(word, m) {
  const span = word.querySelector('span');
  word.parentElement.style.setProperty('--wr', ((m.ascent + m.descent) / m.widths[0]).toFixed(4));
  const W = word.clientWidth;
  const H = word.clientHeight;
  if (!W || !H || !m.widths[0]) return;
  const glyph = m.ascent + m.descent;
  let size = H / glyph;
  const need = W / size;
  const [a, b, c] = m.widths;
  let stretch;
  if (need <= a) { stretch = 50; size = W / a; }
  else if (need <= b) stretch = 50 + (50 * (need - a)) / (b - a || 1);
  else if (need <= c) stretch = 100 + (50 * (need - b)) / (c - b || 1);
  else stretch = 150;
  span.style.fontSize = `${size}px`;
  span.style.fontVariationSettings = `"wdth" ${stretch.toFixed(1)}`;
  span.style.height = `${size * glyph}px`;
  span.style.lineHeight = `${size * glyph}px`;
}

function initHero(root, signal) {
  const board = root.querySelector('[data-board]');
  if (!board) return;
  const stage = board.parentElement;
  const word = board.querySelector('[data-word]');
  const handle = board.querySelector('[data-handle]');
  const radios = [...root.querySelectorAll('[data-ratios] input')];
  let metrics = measure(word);

  const show = (id) => {
    for (const radio of radios) radio.checked = radio.value === id;
    board.style.width = '';
    board.style.height = '';
    board.style.setProperty('--r', ratioValue(id));
  };

  const observer = new ResizeObserver(() => fitWord(word, metrics));
  observer.observe(word);
  signal.addEventListener('abort', () => observer.disconnect());
  document.fonts.ready.then(() => { metrics = measure(word); fitWord(word, metrics); });
  document.fonts.addEventListener?.('loadingdone', () => { metrics = measure(word); fitWord(word, metrics); }, { signal });

  // 進場只演一次：從短影音比例展開到預設比例。
  const rest = matchMedia('(max-width: 719px)').matches ? '4:5' : '16:9';
  let intro = 0;
  if (calm.matches || root.dataset?.preview === 'again') show(rest);
  else {
    board.classList.add('is-held');
    show('9:16');
    document.fonts.ready.then(() => {
      intro = setTimeout(() => { board.classList.remove('is-held'); show(rest); }, 450);
    });
  }
  const stopIntro = () => { clearTimeout(intro); board.classList.remove('is-held'); };

  for (const radio of radios) {
    radio.addEventListener('change', () => { stopIntro(); show(radio.value); }, { signal });
  }

  const nearest = (r) => RATIOS.reduce((best, x) =>
    Math.abs(Math.log(ratioValue(x.id) / r)) < Math.abs(Math.log(ratioValue(best.id) / r)) ? x : best).id;

  handle.addEventListener('pointerdown', (down) => {
    if (down.button !== 0) return;
    down.preventDefault();
    stopIntro();
    handle.setPointerCapture(down.pointerId);
    board.classList.add('is-dragging');
    const box = board.getBoundingClientRect();
    const scale = box.width / board.offsetWidth || 1;
    const dx = box.right - down.clientX;
    const dy = box.bottom - down.clientY;
    let id = nearest(box.width / box.height);
    const move = (e) => {
      const w = Math.min(stage.clientWidth, Math.max(130, (e.clientX + dx - box.left) / scale));
      const h = Math.min(stage.clientHeight, Math.max(110, (e.clientY + dy - box.top) / scale));
      board.style.width = `${w}px`;
      board.style.height = `${h}px`;
      id = nearest(w / h);
      for (const radio of radios) radio.checked = radio.value === id;
    };
    const up = () => {
      handle.removeEventListener('pointermove', move);
      board.classList.remove('is-dragging');
      board.getBoundingClientRect();
      show(id);
    };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('lostpointercapture', up, { once: true });
  }, { signal });
}

/* ---------- 作品篩選 ---------- */

function initFilters(root, signal) {
  const wall = root.querySelector('[data-wall]');
  const buttons = [...root.querySelectorAll('[data-filter]')];
  if (!wall || !buttons.length) return;
  const status = root.querySelector('[data-filter-status]');
  const items = [...wall.children];
  const apply = (id) => {
    const update = () => {
      for (const item of items) item.hidden = id !== 'all' && item.dataset.field !== id;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.filter === id));
      const button = buttons.find((b) => b.dataset.filter === id);
      status.textContent = `${button.textContent}：${items.filter((i) => !i.hidden).length} 件作品`;
    };
    if (document.startViewTransition && !calm.matches) document.startViewTransition(update);
    else update();
  };
  for (const b of buttons) b.addEventListener('click', () => apply(b.dataset.filter), { signal });
  for (const link of root.querySelectorAll('[data-filter-link]')) {
    link.addEventListener('click', () => {
      if (buttons.some((b) => b.dataset.filter === link.dataset.filterLink)) apply(link.dataset.filterLink);
    }, { signal });
  }
}

/* ---------- 影片：點了才載入播放器 ---------- */

function initPlayers(root, signal) {
  for (const button of root.querySelectorAll('[data-play]')) {
    button.addEventListener('click', () => {
      const inHero = button.dataset.into === 'hero';
      const host = inHero ? root.querySelector('[data-board]') : button.closest('[data-player]');
      let player;
      if (button.dataset.kind === 'file') {
        player = document.createElement('video');
        player.controls = true;
        player.autoplay = true;
        player.playsInline = true;
      } else {
        player = document.createElement('iframe');
        player.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        player.allowFullscreen = true;
      }
      player.src = button.dataset.play;
      player.title = inHero ? '作品精華影片' : button.getAttribute('aria-label') || '影片';
      player.className = 'player';
      host.querySelector('.player')?.remove();
      host.append(player);
      if (inHero) {
        root.querySelector('[data-ratios] input[value="16:9"]')?.click();
        host.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
      }
      player.focus();
    }, { signal });
  }
}

export function init(root = document.body) {
  const controller = new AbortController();
  const { signal } = controller;
  initHero(root, signal);
  initFilters(root, signal);
  initPlayers(root, signal);
  root.querySelector('[data-print]')?.addEventListener('click', () => window.print(), { signal });
  return () => controller.abort();
}

if (!('preview' in document.documentElement.dataset)) init();
