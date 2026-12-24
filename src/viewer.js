// 三款共用：滑過播放、點開觀看、左右切換、開場輪播
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const play = (v) => { if (!calm.matches) v.play?.().catch(() => {}); };

/* ---------- 點開觀看 ---------- */

const SITES = [[/(^|\.)instagram\.com$/, 'Instagram'], [/(^|\.)(youtube\.com|youtu\.be)$/, 'YouTube'], [/(^|\.)vimeo\.com$/, 'Vimeo'], [/(^|\.)tiktok\.com$/, 'TikTok'], [/(^|\.)threads\.(net|com)$/, 'Threads']];
const siteName = (url) => SITES.find(([test]) => test.test(new URL(url).hostname))?.[1];

function show(it) {
  if (it.kind === 'post') {
    return it.images.map((src, i) => Object.assign(new Image(), { src, alt: it.images.length > 1 ? `${it.title}，第 ${i + 1} 張` : it.title }));
  }
  if (it.file) {
    const v = document.createElement('video');
    Object.assign(v, { src: it.file, poster: it.poster, controls: true, loop: true, playsInline: true, autoplay: !calm.matches });
    v.setAttribute('aria-label', it.title);
    return [v];
  }
  if (it.embed) {
    return [Object.assign(document.createElement('iframe'), {
      src: it.embed, title: it.title, allow: 'autoplay; encrypted-media; fullscreen; picture-in-picture',
      referrerPolicy: 'strict-origin-when-cross-origin', allowFullscreen: true,
    })];
  }
  return it.poster ? [Object.assign(new Image(), { src: it.poster, alt: it.title })] : [];
}

function initViewer(on, clips) {
  const items = JSON.parse($('#items').textContent);
  const box = $('dialog.viewer');
  const stage = $('.stage', box);
  let now = null;

  const fill = (it) => {
    now = it;
    box.dataset.kind = it.kind;
    $('h2', box).textContent = it.title;
    $('.note', box).textContent = it.note;
    const link = $('.go', box);
    link.hidden = !it.link;
    if (it.link) {
      const site = siteName(it.link);
      link.href = it.link;
      link.textContent = site ? `在 ${site} 上看` : '看原始連結';
    }
    const count = it.images?.length || 1;
    const cols = Math.ceil(Math.sqrt(count));
    stage.style.setProperty('--fit', (it.full * cols) / Math.ceil(count / cols));
    stage.style.setProperty('--r', it.full);
    stage.style.setProperty('--cols', cols);
    stage.replaceChildren(...show(it));
    box.scrollTop = 0;
  };

  // 從縮圖展開、關閉時收回
  const thumb = (id) => $(`[data-id="${id}"] .frame`);
  const seen = (e) => {
    if (!e) return false;
    const r = e.getBoundingClientRect();
    return r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };
  const morph = (from, act, to) => {
    if (!document.startViewTransition || calm.matches) { act(); return; }
    if (seen(from)) from.style.viewTransitionName = 'shot';
    const t = document.startViewTransition(() => {
      if (from) from.style.viewTransitionName = '';
      act();
      const e = to();
      if (seen(e)) e.style.viewTransitionName = 'shot';
    });
    t.finished.finally(() => { for (const e of [from, to()]) if (e) e.style.viewTransitionName = ''; });
  };
  const mark = (id) => history.replaceState(null, '', id ? `#${id}` : location.pathname);
  const open = (id) => {
    const it = items.find((x) => x.id === id);
    if (!it) return;
    clips.forEach((v) => v.pause());
    morph(thumb(id), () => { fill(it); box.showModal(); }, () => stage.firstElementChild);
    mark(id);
  };
  const shut = () => {
    if (!box.open) return;
    const { id } = now;
    morph(stage.firstElementChild, () => box.close(), () => thumb(id));
  };
  const step = (d) => {
    const set = items.filter((x) => x.kind === now.kind);
    fill(set[(set.indexOf(now) + d + set.length) % set.length]);
    mark(now.id);
  };

  on(document, 'click', (e) => {
    const a = e.target.closest('[data-id]');
    if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    open(a.dataset.id);
  });
  on($('.prev', box), 'click', () => step(-1));
  on($('.next', box), 'click', () => step(1));
  on($('.shut', box), 'click', shut);
  on(box, 'cancel', (e) => { e.preventDefault(); shut(); });
  on(box, 'click', (e) => { if (e.target === box) shut(); });
  on(box, 'close', () => { stage.replaceChildren(); mark(''); });
  on(box, 'keydown', (e) => {
    if (e.target.closest('video')) return;
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'ArrowRight') step(1);
  });
  if (items.some((x) => `#${x.id}` === location.hash)) open(location.hash.slice(1));
  return box;
}

/* ---------- 縮圖播放 ---------- */

function initClips(on, clips, box) {
  // 滑鼠與鍵盤：停在作品上就播放
  for (const v of clips) {
    const a = v.closest('a');
    on(a, 'mouseenter', () => play(v));
    on(a, 'mouseleave', () => v.pause());
    on(a, 'focus', () => { if (a.matches(':focus-visible')) play(v); });
    on(a, 'blur', () => v.pause());
  }
  if (!matchMedia('(hover:none)').matches) return;
  // 觸控：只播最靠近畫面中央的一支，4.5 秒後停下
  let current = null;
  let timer;
  let wait;
  const pick = () => {
    if (box.open) return;
    let best = null;
    let near = Infinity;
    for (const v of clips) {
      const r = v.getBoundingClientRect();
      const y = Math.abs((r.top + r.bottom - innerHeight) / 2);
      const x = Math.abs((r.left + r.right - innerWidth) / 2);
      if (y < innerHeight * 0.3 && x < innerWidth * 0.5 && x + y < near) { near = x + y; best = v; }
    }
    if (best === current) return;
    current?.pause();
    clearTimeout(timer);
    current = best;
    if (!best) return;
    play(best);
    timer = setTimeout(() => best.pause(), 4500);
  };
  on(window, 'scroll', () => { clearTimeout(wait); wait = setTimeout(pick, 160); }, { passive: true, capture: true });
  setTimeout(pick, 600);
}

/* ---------- 橫向作品列的左右鍵 ---------- */

function initRails(on) {
  for (const rail of $$('[data-rail]')) {
    const arrows = $('.arrows', rail.closest('section'));
    const [back, next] = $$('button', arrows);
    const sync = () => {
      const room = rail.scrollWidth - rail.clientWidth;
      arrows.style.visibility = room > 8 ? '' : 'hidden';
      back.disabled = rail.scrollLeft < 8;
      next.disabled = rail.scrollLeft > room - 8;
    };
    const go = (d) => rail.scrollBy({
      left: d * (rail.dataset.rail === 'one' ? rail.firstElementChild.offsetWidth : rail.clientWidth * 0.75),
      behavior: calm.matches ? 'auto' : 'smooth',
    });
    on(back, 'click', () => go(-1));
    on(next, 'click', () => go(1));
    on(rail, 'scroll', sync, { passive: true });
    on(window, 'resize', sync);
    sync();
  }
}

/* ---------- 目錄標示目前所在分區 ---------- */

function initIndex(on) {
  const index = $$('.index a');
  if (!index.length) return;
  const parts = index.map((a) => $(a.getAttribute('href')));
  const spy = () => {
    let k = parts.findLastIndex((e) => e.getBoundingClientRect().top <= innerHeight * 0.4);
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) k = parts.length - 1;
    index.forEach((a, i) => (i === Math.max(k, 0) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  on(window, 'scroll', spy, { passive: true });
  spy();
}

/* ---------- 開場輪播 ---------- */

function initFilm(on, box, signal) {
  const film = $('.film');
  if (!film) return;
  const LENGTH = 4800;
  const bars = $$('.seg i', film);
  const lines = $$('.sub', film);
  const button = $('.pp', film);
  const tall = matchMedia('(orientation:portrait) and (max-width:799px)');
  let k = 0;
  let t = 0;
  let last = 0;
  let run = !calm.matches;
  let visible = true;
  const live = () => run && visible && !box.open;
  const draw = () => {
    lines.forEach((line, i) => { line.hidden = i !== k; });
    $$(tall.matches ? '.reel.tall > *' : '.reel.wide > *', film).forEach((v, i) => {
      v.classList.toggle('on', i === k);
      if (i === k && live()) v.play?.().catch(() => {});
      else v.pause?.();
    });
    bars.forEach((bar, i) => {
      const now = run ? t / LENGTH : 1;
      bar.style.setProperty('--p', i < k ? 1 : i > k ? 0 : now);
    });
    button.setAttribute('aria-label', run ? '暫停' : '播放');
    $('path', button).setAttribute('d', run ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z');
  };
  on(button, 'click', () => { run = !run; draw(); });
  $$('.seg', film).forEach((seg, i) => on(seg, 'click', () => { k = i; t = 0; draw(); }));
  on(tall, 'change', draw);
  const view = new IntersectionObserver((e) => { visible = e[0].isIntersecting; draw(); });
  view.observe(film);
  const dialog = new MutationObserver(draw);
  dialog.observe(box, { attributes: true, attributeFilter: ['open'] });
  on(signal, 'abort', () => { view.disconnect(); dialog.disconnect(); });
  const tick = (n) => {
    if (signal.aborted) return;
    const dt = Math.min(100, n - last);
    last = n;
    if (live()) {
      t += dt;
      if (t >= LENGTH) { t = 0; k = (k + 1) % lines.length; draw(); }
      else bars[k].style.setProperty('--p', t / LENGTH);
    }
    requestAnimationFrame(tick);
  };
  draw();
  requestAnimationFrame(tick);
}

// 回傳停止函式，編輯頁的預覽每次重畫前會呼叫
export function init() {
  const controller = new AbortController();
  const { signal } = controller;
  const on = (target, type, fn, options) => target.addEventListener(type, fn, target === signal ? options : { ...options, signal });
  const clips = $$('video.clip');
  const box = initViewer(on, clips);
  initClips(on, clips, box);
  initRails(on);
  initIndex(on);
  initFilm(on, box, signal);
  return () => controller.abort();
}

if (!('preview' in document.documentElement.dataset)) init();
