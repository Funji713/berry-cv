// 三款共用：滑過播放、點開觀看、左右切換
(() => {
const media = new URL('media/', document.currentScript.src).href;
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const items = JSON.parse($('#items').textContent);
const box = $('dialog.viewer');
const stage = $('.stage', box);
let now = null;

const picture = (src, alt) => Object.assign(new Image(), { src: `${media}${src}.webp`, alt });
const player = (it) => {
  const v = document.createElement('video');
  Object.assign(v, { src: `${media}${it.id}.mp4`, poster: `${media}${it.id}.webp`, controls: true, loop: true, playsInline: true, autoplay: !calm.matches });
  v.setAttribute('aria-label', it.title);
  return v;
};
const fill = (it) => {
  now = it;
  box.dataset.kind = it.kind;
  $('h2', box).textContent = it.title;
  $('.note', box).textContent = it.note;
  const link = $('.go', box);
  link.href = it.link;
  link.textContent = it.kind === 'video' ? '在 YouTube 上看' : '在 Instagram 上看';
  const count = it.images?.length || 1;
  const cols = Math.ceil(Math.sqrt(count));
  stage.style.setProperty('--fit', (it.r * cols) / Math.ceil(count / cols));
  stage.style.setProperty('--r', it.r);
  stage.style.setProperty('--cols', cols);
  stage.replaceChildren(...(it.images
    ? it.images.map((s, i) => picture(s, count > 1 ? `${it.title}，第 ${i + 1} 張` : it.title))
    : [player(it)]));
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
const clips = $$('video.clip');
const stopAll = () => clips.forEach((v) => v.pause());
const mark = (id) => history.replaceState(null, '', id ? `#${id}` : location.pathname);
const open = (id) => {
  const it = items.find((x) => x.id === id);
  if (!it) return;
  stopAll();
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
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-id]');
  if (!a || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  open(a.dataset.id);
});
$('.prev', box).onclick = () => step(-1);
$('.next', box).onclick = () => step(1);
$('.shut', box).onclick = shut;
box.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
box.addEventListener('click', (e) => { if (e.target === box) shut(); });
box.addEventListener('close', () => { stage.replaceChildren(); mark(''); });
box.addEventListener('keydown', (e) => {
  if (e.target.closest('video')) return;
  if (e.key === 'ArrowLeft') step(-1);
  if (e.key === 'ArrowRight') step(1);
});

// 滑鼠與鍵盤：停在作品上就播放
const play = (v) => { if (!calm.matches) v.play().catch(() => {}); };
for (const v of clips) {
  const a = v.closest('a');
  a.addEventListener('mouseenter', () => play(v));
  a.addEventListener('mouseleave', () => v.pause());
  a.addEventListener('focus', () => { if (a.matches(':focus-visible')) play(v); });
  a.addEventListener('blur', () => v.pause());
}
// 觸控：只播最靠近畫面中央的一支，4.5 秒後停下
if (matchMedia('(hover:none)').matches) {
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
  addEventListener('scroll', () => { clearTimeout(wait); wait = setTimeout(pick, 160); }, { passive: true, capture: true });
  setTimeout(pick, 600);
}

// 橫向作品列的左右鍵
for (const rail of $$('[data-rail]')) {
  const [back, next] = $$('.arrows button', rail.closest('section'));
  const sync = () => {
    back.disabled = rail.scrollLeft < 8;
    next.disabled = rail.scrollLeft > rail.scrollWidth - rail.clientWidth - 8;
  };
  const go = (d) => rail.scrollBy({
    left: d * (rail.dataset.rail === 'one' ? rail.firstElementChild.offsetWidth : rail.clientWidth * 0.75),
    behavior: calm.matches ? 'auto' : 'smooth',
  });
  back.onclick = () => go(-1);
  next.onclick = () => go(1);
  rail.addEventListener('scroll', sync, { passive: true });
  addEventListener('resize', sync);
  sync();
}

// 目錄標示目前所在分區
const index = $$('.index a');
if (index.length) {
  const parts = index.map((a) => $(a.getAttribute('href')));
  const spy = () => {
    let k = parts.findLastIndex((e) => e.getBoundingClientRect().top <= innerHeight * 0.4);
    if (scrollY + innerHeight >= document.documentElement.scrollHeight - 4) k = parts.length - 1;
    index.forEach((a, i) => (i === Math.max(k, 0) ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current')));
  };
  addEventListener('scroll', spy, { passive: true });
  spy();
}
if (items.some((x) => `#${x.id}` === location.hash)) open(location.hash.slice(1));
})();
