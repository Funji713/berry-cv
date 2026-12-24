// 內容 JSON → HTML。build.mjs 與編輯頁預覽共用這一份，兩邊看到的結果因此一致。

export const RATIOS = [
  { id: '3:1', name: '橫幅' },
  { id: '16:9', name: '橫式影片' },
  { id: '1:1', name: '方形貼文' },
  { id: '4:5', name: '直式貼文' },
  { id: '9:16', name: '短影音' },
];

export const FIELD_IDS = ['design', 'edit', 'marketing'];

export const ratioValue = (id) => {
  const [w, h] = String(id).split(':').map(Number);
  return w > 0 && h > 0 ? w / h : 16 / 9;
};

/* ---------- 安全的樣板：插入的值一律跳脫 ---------- */

class Safe {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escape = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);
const put = (value) => {
  if (value === null || value === undefined || value === false || value === true) return '';
  if (Array.isArray(value)) return value.map(put).join('');
  return value instanceof Safe ? value.value : escape(value);
};
export const html = (strings, ...values) =>
  new Safe(strings.reduce((out, s, i) => out + s + (i < values.length ? put(values[i]) : ''), ''));

const lines = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean);
const paragraphs = (text) => lines(text).map((l) => html`<p>${l}</p>`);

export const safeUrl = (url) => {
  const value = String(url || '').trim();
  return /^https?:\/\//i.test(value) ? value : '';
};

/* ---------- 補齊缺漏欄位，讓舊資料或手改的 JSON 也能渲染 ---------- */

const str = (v) => (typeof v === 'string' ? v : v === undefined || v === null ? '' : String(v));
const arr = (v) => (Array.isArray(v) ? v : []);

// 每件作品要有不重複的代號，點開時的網址才固定
function identified(list, prefix, shape) {
  const seen = new Set();
  return arr(list).map((x) => {
    const item = x || {};
    let id = /^[a-z][\w-]*$/i.test(str(item.id)) ? str(item.id) : '';
    for (let n = 1; !id || seen.has(id); n += 1) id = `${prefix}${n}`;
    seen.add(id);
    return { id, title: str(item.title), ...shape(item) };
  });
}
const clip = (x) => ({
  file: str(x.file), w: Number(x.w) || 0, h: Number(x.h) || 0, poster: str(x.poster), cover: str(x.cover), link: str(x.link), note: str(x.note),
});
const post = (x) => ({
  images: arr(x.images).map((m) => ({ src: str(m?.src), w: Number(m?.w) || 0, h: Number(m?.h) || 0 })).filter((m) => m.src),
  link: str(x.link), note: str(x.note),
});

export function normalize(input) {
  const d = input && typeof input === 'object' ? input : {};
  const settings = d.settings || {};
  const profile = d.profile || {};
  const contact = d.contact || {};
  const fields = arr(d.fields);
  return {
    settings: {
      title: str(settings.title),
      description: str(settings.description),
      shareImage: str(settings.shareImage),
      searchable: settings.searchable === true,
    },
    profile: {
      name: str(profile.name),
      intro: str(profile.intro),
      role: str(profile.role),
      location: str(profile.location),
      heroImage: str(profile.heroImage),
      reel: str(profile.reel),
    },
    fields: FIELD_IDS.map((id, i) => {
      const f = fields.find((x) => x && x.id === id) || {};
      return { id, name: str(f.name) || ['設計', '剪輯', '行銷'][i], skills: str(f.skills) };
    }),
    reels: identified(d.reels, 'r', clip),
    posts: identified(d.posts, 'p', post),
    threads: arr(d.threads).map((t) => ({ text: str(t?.text), link: str(t?.link) })),
    videos: identified(d.videos, 'v', clip),
    works: arr(d.works).map((w, i) => ({
      slug: str(w.slug) || `work-${i + 1}`,
      title: str(w.title),
      field: FIELD_IDS.includes(w.field) ? w.field : FIELD_IDS[0],
      ratio: RATIOS.some((r) => r.id === w.ratio) ? w.ratio : '16:9',
      cover: str(w.cover),
      summary: str(w.summary),
      client: str(w.client),
      year: str(w.year),
      role: str(w.role),
      tools: str(w.tools),
      video: str(w.video),
      link: str(w.link),
      story: arr(w.story).map((s) => ({ heading: str(s.heading), body: str(s.body) })),
      metrics: arr(w.metrics).map((m) => ({ value: str(m.value), label: str(m.label) })),
      images: arr(w.images).map((m) => ({
        src: str(m.src), alt: str(m.alt), w: Number(m.w) || 0, h: Number(m.h) || 0,
      })),
      hidden: w.hidden === true,
    })),
    jobs: arr(d.jobs).map((j) => ({
      title: str(j.title),
      company: str(j.company),
      start: str(j.start),
      end: str(j.end),
      fields: arr(j.fields).filter((f) => FIELD_IDS.includes(f)),
      body: str(j.body),
    })),
    education: arr(d.education).map((e) => ({
      school: str(e.school), degree: str(e.degree), period: str(e.period),
    })),
    contact: {
      heading: str(contact.heading),
      email: str(contact.email),
      links: arr(contact.links).map((l) => ({ label: str(l.label), url: str(l.url) })),
    },
  };
}

/* ---------- 影片網址 ---------- */

export function parseVideo(url) {
  const value = safeUrl(url);
  if (!value) return null;
  const yt = value.match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{11})/i);
  if (yt) {
    return {
      kind: 'embed',
      src: `https://www.youtube-nocookie.com/embed/${yt[1]}?autoplay=1&rel=0&playsinline=1`,
      thumb: `https://i.ytimg.com/vi/${yt[1]}/hqdefault.jpg`,
    };
  }
  const vimeo = value.match(/vimeo\.com\/(?:video\/)?(\d+)(?:\/(\w+))?/i);
  if (vimeo) {
    const hash = vimeo[2] ? `&h=${vimeo[2]}` : '';
    return { kind: 'embed', src: `https://player.vimeo.com/video/${vimeo[1]}?autoplay=1${hash}`, thumb: '' };
  }
  if (/\.(mp4|webm)(\?.*)?$/i.test(value)) return { kind: 'file', src: value, thumb: '' };
  return { kind: 'link', src: value, thumb: '' };
}

/* ---------- 共用片段 ---------- */

const mark = (ctx, path) => (ctx.edit ? new Safe(` data-edit="${escape(path)}"`) : '');
const periodOf = (job) => [job.start, job.end].filter(Boolean).join(' – ');
const visibleWorks = (data) => data.works.map((work, index) => ({ work, index })).filter((x) => !x.work.hidden);

function header(data, ctx) {
  const home = ctx.page === 'home' ? '' : ctx.root;
  return html`
<a class="skip" href="#main">跳到主要內容</a>
<header class="top">
  <a class="top-name" href="${home || '#top'}">${data.profile.name}</a>
  <nav aria-label="主選單">
    <a href="${home}#works">作品</a>
    <a href="${home}#resume">履歷</a>
    <a href="${home}#contact">聯絡</a>
  </nav>
</header>`;
}

function footer(data, ctx) {
  const c = data.contact;
  const target = ctx.page === 'work' ? `#works/${ctx.slug}` : '';
  return html`
<footer class="contact" id="contact"${mark(ctx, 'contact.heading')}>
  <h2>${c.heading || '聯絡'}</h2>
  ${c.email && html`<a class="mail" href="mailto:${c.email}"${mark(ctx, 'contact.email')}>${c.email}</a>`}
  ${c.links.some((l) => safeUrl(l.url)) && html`<ul class="links"${mark(ctx, 'contact.links')}>
    ${c.links.filter((l) => safeUrl(l.url)).map((l) => html`<li><a href="${safeUrl(l.url)}" rel="me noopener">${l.label || l.url}</a></li>`)}
  </ul>`}
  <a class="edit-entry" href="${ctx.root}edit/${target}" rel="nofollow">編輯網站</a>
</footer>`;
}

// 沒有封面時，用標題前兩個字當海報字，版面不會出現破圖。
function cover(work, ctx, { eager = false } = {}) {
  const video = parseVideo(work.video);
  const src = work.cover ? ctx.media(work.cover) : video && video.thumb;
  if (src) {
    return html`<img src="${src}" alt="" ${eager ? new Safe('fetchpriority="high"') : new Safe('loading="lazy"')} decoding="async">`;
  }
  const glyphs = [...work.title.replace(/[\s「」『』（）()]/g, '')].slice(0, 2).join('') || '作品';
  return html`<span class="glyph" aria-hidden="true">${glyphs}</span>`;
}

const boardStyle = (work) =>
  new Safe(`style="--r:${ratioValue(work.ratio).toFixed(4)};view-transition-name:w-${escape(work.slug)}"`);

/* ---------- 首頁 ---------- */

function hero(data, ctx) {
  const p = data.profile;
  const reel = parseVideo(p.reel);
  const works = visibleWorks(data);
  const sizes = data.fields.map((f) => [...f.name].length);
  const total = sizes.reduce((a, b) => a + b, 0) + 0.5 * (sizes.length - 1);
  return html`
<section class="hero" id="top">
  <div class="stage">
    <div class="board" data-board>
      ${p.heroImage && html`<img class="board-image" src="${ctx.media(p.heroImage)}" alt="" fetchpriority="high"${mark(ctx, 'profile.heroImage')}>`}
      <h1 class="word" data-word${mark(ctx, 'profile.name')}><span>${p.name}</span></h1>
      <ul class="lanes" style="--rows:${sizes.length};--row-chars:${total};--max-chars:${Math.max(...sizes)}"${mark(ctx, 'fields.0.name')}>
        ${data.fields.map((f) => html`<li>${works.some((x) => x.work.field === f.id)
          ? html`<a href="#works" data-filter-link="${f.id}">${f.name}</a>` : f.name}</li>`)}
      </ul>
      <span class="handle" data-handle aria-hidden="true"></span>
    </div>
  </div>
  <fieldset class="ratios" data-ratios>
    <legend class="vh">切換主視覺比例</legend>
    ${RATIOS.map((r) => html`<label title="${r.name}">
      <input class="vh" type="radio" name="ratio" value="${r.id}"${r.id === '16:9' && new Safe(' checked')}>
      <span class="ratio-shape" style="--r:${ratioValue(r.id).toFixed(4)}"></span>
      <span>${r.id}</span>
    </label>`)}
  </fieldset>
  <div class="hero-text">
    <div class="intro"${mark(ctx, 'profile.intro')}>${paragraphs(p.intro)}</div>
    <div class="actions">
      ${reel && reel.kind !== 'link'
        ? html`<button class="button" type="button" data-play="${reel.src}" data-kind="${reel.kind}" data-into="hero">播放作品精華</button>`
        : html`<a class="button" href="#works">看作品</a>`}
      <a class="button plain" href="#resume">看履歷</a>
    </div>
  </div>
</section>`;
}

function worksSection(data, ctx) {
  const works = visibleWorks(data);
  const used = data.fields.filter((f) => works.some((x) => x.work.field === f.id));
  const nameOf = (id) => data.fields.find((f) => f.id === id).name;
  return html`
<section class="works" id="works">
  <div class="works-head">
    <h2>作品</h2>
    ${used.length > 1 && html`<div class="filters" role="group" aria-label="依類型篩選作品">
      <button type="button" data-filter="all" aria-pressed="true">全部</button>
      ${used.map((f) => html`<button type="button" data-filter="${f.id}" data-field="${f.id}" aria-pressed="false">${f.name}</button>`)}
    </div>`}
  </div>
  ${works.length ? html`<ul class="wall" data-wall>
    ${works.map(({ work, index }) => html`<li class="work" data-field="${work.field}" style="--r:${ratioValue(work.ratio).toFixed(4)}"${mark(ctx, `works.${index}`)}>
      <a href="${ctx.root}works/${work.slug}/">
        <span class="frame" ${boardStyle(work)}>${cover(work, ctx)}</span>
        <span class="work-title">${work.title}</span>
        <span class="work-field">${nameOf(work.field)}</span>
      </a>
    </li>`)}
  </ul>` : html`<p class="empty">作品整理中。</p>`}
  <p class="vh" role="status" data-filter-status></p>
</section>`;
}

function resumeSection(data, ctx) {
  const nameOf = (id) => data.fields.find((f) => f.id === id).name;
  const p = data.profile;
  const c = data.contact;
  return html`
<section class="resume" id="resume">
  <div class="sheet">
    <div class="sheet-head">
      <h2 class="screen-only">履歷</h2>
      <button class="button plain screen-only" type="button" data-print>列印或存成 PDF</button>
      <div class="print-only print-head">
        <p class="print-name">${p.name}</p>
        <p>${[p.role, p.location, c.email].filter(Boolean).join('　')}</p>
        <p>${c.links.map((l) => safeUrl(l.url)).filter(Boolean).join('　')}</p>
      </div>
    </div>
    <div class="sheet-main">
      ${data.jobs.length > 0 && html`<h3 class="vh">工作經歷</h3>`}
      ${data.jobs.map((job, i) => html`<article class="job"${mark(ctx, `jobs.${i}`)}>
        <p class="job-time">${periodOf(job)}</p>
        <div class="job-fields">${job.fields.map((f) => html`<span data-field="${f}">${nameOf(f)}</span>`)}</div>
        <div class="job-text">
          <h4>${job.title}</h4>
          <p class="job-company">${job.company}</p>
          ${lines(job.body).length > 0 && html`<ul>${lines(job.body).map((l) => html`<li>${l}</li>`)}</ul>`}
        </div>
      </article>`)}
    </div>
    <div class="sheet-side">
      ${data.fields.map((f, i) => lines(f.skills).length > 0 && html`<section class="skill" data-field="${f.id}"${mark(ctx, `fields.${i}.skills`)}>
        <h3>${f.name}</h3>
        <ul>${lines(f.skills).map((s) => html`<li>${s}</li>`)}</ul>
      </section>`)}
      ${data.education.length > 0 && html`<section class="skill">
        <h3>學歷</h3>
        ${data.education.map((e, i) => html`<div class="school"${mark(ctx, `education.${i}`)}>
          <p>${e.school}</p><p>${e.degree}</p><p>${e.period}</p>
        </div>`)}
      </section>`}
    </div>
  </div>
</section>`;
}

/* ---------- 作品頁 ---------- */

function workMain(data, ctx, index) {
  const work = data.works[index];
  const r = ratioValue(work.ratio);
  const video = parseVideo(work.video);
  const playable = video && video.kind !== 'link';
  const at = (key) => mark(ctx, `works.${index}.${key}`);
  const facts = [['客戶', work.client, 'client'], ['年份', work.year, 'year'], ['負責', work.role, 'role'], ['工具', work.tools, 'tools']]
    .filter((f) => f[1]);
  const outside = safeUrl(work.link) || (video && video.kind === 'link' ? video.src : '');
  const images = work.images.filter((m) => m.src);
  const metrics = work.metrics.filter((m) => m.value);
  const story = work.story.filter((s) => s.heading || s.body);
  const others = visibleWorks(data);
  const here = others.findIndex((x) => x.index === index);
  const next = others.length > 1 ? others[(here + 1) % others.length].work : null;
  return html`
<main id="main" class="project ${r < 1 ? 'is-tall' : 'is-wide'}" data-field="${work.field}">
  <div class="project-media">
    <div class="frame" data-player ${boardStyle(work)}${at('cover')}>
      ${cover(work, ctx, { eager: true })}
      ${playable && html`<button class="play" type="button" data-play="${video.src}" data-kind="${video.kind}" aria-label="播放「${work.title}」"><span></span></button>`}
    </div>
  </div>
  <div class="project-text">
    <h1${at('title')}>${work.title}</h1>
    ${work.summary && html`<div class="summary"${at('summary')}>${paragraphs(work.summary)}</div>`}
    ${facts.length > 0 && html`<dl class="facts">${facts.map(([k, v, key]) => html`<div${at(key)}><dt>${k}</dt><dd>${v}</dd></div>`)}</dl>`}
    ${outside && html`<a class="button" href="${outside}" target="_blank" rel="noopener"${at('link')}>看線上版本</a>`}
  </div>
  ${metrics.length > 0 && html`<dl class="metrics"${at('metrics')}>${metrics.map((m) => html`<div><dt>${m.label}</dt><dd>${m.value}</dd></div>`)}</dl>`}
  ${story.length > 0 && html`<div class="story"${at('story')}>${story.map((s) => html`<section>${s.heading && html`<h2>${s.heading}</h2>`}<div>${paragraphs(s.body)}</div></section>`)}</div>`}
  ${images.length > 0 && html`<ul class="wall gallery"${at('images')}>${images.map((m) => html`<li class="work" style="--r:${(m.w && m.h ? m.w / m.h : 1).toFixed(4)}">
    <span class="frame"><img src="${ctx.media(m.src)}" alt="${m.alt}" loading="lazy" decoding="async"></span></li>`)}</ul>`}
  ${next && html`<a class="next" href="${ctx.root}works/${next.slug}/" data-field="${next.field}">
    <span>下一件作品</span><strong>${next.title}</strong></a>`}
</main>`;
}

/* ---------- 對外介面 ---------- */

// ctx: { page: 'home' | 'work', slug, root, media(path), edit }
export function renderBody(rawData, ctx) {
  const data = normalize(rawData);
  if (ctx.page === 'work') {
    const index = data.works.findIndex((w) => w.slug === ctx.slug);
    if (index >= 0) return html`${header(data, ctx)}${workMain(data, ctx, index)}${footer(data, ctx)}`.toString();
  }
  const home = { ...ctx, page: 'home' };
  return html`${header(data, home)}<main id="main">${hero(data, home)}${worksSection(data, home)}${resumeSection(data, home)}</main>${footer(data, home)}`.toString();
}

export const FONT_URL = 'https://fonts.googleapis.com/css2?family=Anybody:wdth,wght@50..150,100..900&family=Noto+Sans+TC:wght@400;700&family=WDXL+Lubrifont+TC&display=swap';

export function renderDocument(rawData, ctx) {
  const data = normalize(rawData);
  const work = ctx.page === 'work' ? data.works.find((w) => w.slug === ctx.slug) : null;
  const siteTitle = data.settings.title || data.profile.name;
  const title = work ? `${work.title}｜${data.profile.name}` : siteTitle;
  const description = (work ? lines(work.summary)[0] : data.settings.description) || data.settings.description;
  const image = (work && work.cover) || data.settings.shareImage || data.profile.heroImage;
  const pageUrl = ctx.siteUrl + (work ? `works/${work.slug}/` : '');
  return html`<!doctype html>
<html lang="zh-Hant-TW">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${description}">
${!data.settings.searchable && html`<meta name="robots" content="noindex">`}
<meta name="theme-color" content="#dfe3f4">
<link rel="canonical" href="${pageUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${pageUrl}">
${image && html`<meta property="og:image" content="${ctx.siteUrl + image}"><meta name="twitter:card" content="summary_large_image">`}
<link rel="icon" href="${ctx.root}assets/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONT_URL}">
<link rel="stylesheet" href="${ctx.root}assets/site.css">
<script type="module" src="${ctx.root}assets/site.js"></script>
</head>
<body>
${new Safe(renderBody(data, ctx))}
</body>
</html>
`.toString();
}
