// 內容 JSON → HTML。build.mjs 與編輯頁預覽共用這一份，兩邊看到的結果因此一致。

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
// 盡量在逗號後面換行
const phrase = (text) => (text.match(/[^，]+，?/g) || []).map((x) => html`<span class="ph">${x}</span>`);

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
  return {
    settings: {
      title: str(settings.title),
      description: str(settings.description),
      shareImage: str(settings.shareImage),
      searchable: settings.searchable === true,
    },
    profile: { name: str(profile.name), intro: str(profile.intro), role: str(profile.role), location: str(profile.location) },
    reels: identified(d.reels, 'r', clip),
    videos: identified(d.videos, 'v', clip),
    posts: identified(d.posts, 'p', post),
    threads: arr(d.threads).map((t) => ({ text: str(t?.text), link: str(t?.link) })),
    jobs: arr(d.jobs).map((j) => ({ title: str(j?.title), company: str(j?.company), start: str(j?.start), end: str(j?.end), body: str(j?.body) })),
    fields: arr(d.fields).map((f) => ({ name: str(f?.name), skills: str(f?.skills) })),
    education: arr(d.education).map((e) => ({ school: str(e?.school), degree: str(e?.degree), period: str(e?.period) })),
    contact: {
      heading: str(contact.heading),
      email: str(contact.email),
      links: arr(contact.links).map((l) => ({ label: str(l?.label), url: str(l?.url) })),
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

/* ---------- 作品 ---------- */

// r 是版面上的比例，full 是點開後的原始比例
function collect(data, media) {
  const url = (path) => (path ? media(path) : '');
  const clipOf = (kind, r) => (x) => {
    const found = parseVideo(x.link);
    const outside = /\/shorts\//.test(x.link) ? 9 / 16 : r;
    const poster = url(x.cover || x.poster);
    return {
      kind, r, full: x.file && x.w && x.h ? x.w / x.h : outside,
      file: url(x.file) || (found?.kind === 'file' ? found.src : ''),
      embed: x.file || found?.kind !== 'embed' ? '' : found.src,
      poster: poster || found?.thumb || '',
      bars: !poster && Boolean(found?.thumb) && outside > 1, // YouTube 縮圖上下自帶黑邊
    };
  };
  const postOf = (x) => {
    const [first] = x.images;
    const r = first?.w && first?.h ? Math.min(1.91, Math.max(9 / 16, first.w / first.h)) : 4 / 5;
    return { kind: 'post', r, full: r, images: x.images.map((m) => url(m.src)) };
  };
  const take = (key, shape) => data[key].map((x, i) => ({ id: x.id, title: x.title, note: x.note, link: safeUrl(x.link), at: `${key}.${i}`, ...shape(x) }));
  return { reels: take('reels', clipOf('reel', 9 / 16)), videos: take('videos', clipOf('video', 16 / 9)), posts: take('posts', postOf) };
}

const svg = (d, cls = '') => html`<svg${cls && html` class="${cls}"`} viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const PLAY = svg('M7 4.5v15l12.5-7.5z', 'mark');
const PILE = svg('M8 3h11a2 2 0 0 1 2 2v11h-2V5H8zM5 7h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'mark');
const LEFT = svg('M15 5l-7 7 7 7');
const RIGHT = svg('M9 5l7 7-7 7');
const CROSS = svg('M6 6l12 12M18 6L6 18');
const PAUSE = svg('M6 4h4v16H6zM14 4h4v16h-4z');

function thumb(x) {
  if (x.images) return html`${x.images[0] && html`<img src="${x.images[0]}" alt="" loading="lazy">`}${x.images.length > 1 && PILE}`;
  if (!x.file) return html`${x.poster && html`<img src="${x.poster}" alt="" loading="lazy">`}${PLAY}`;
  const [w, h] = x.kind === 'reel' ? [480, 854] : [1280, 720];
  return html`<video class="clip" src="${x.file}"${x.poster && html` poster="${x.poster}"`} width="${w}" height="${h}" muted loop playsinline preload="none" loading="lazy" aria-hidden="true"></video>${PLAY}`;
}

/* ---------- 頁面 ---------- */

const SECTIONS = [['reels', 'Reels'], ['videos', '影片'], ['posts', '貼文'], ['threads', 'Threads'], ['cv', '履歷'], ['mail', '聯絡']];

// 開場每句字幕配一支作品，照清單順序，優先用有影片檔的
function film(side, count, pool) {
  const usable = pool.filter((x) => x.file || x.poster);
  const moving = usable.filter((x) => x.file);
  const from = moving.length ? moving : usable;
  return from.length > 0 && html`<div class="reel ${side}">${Array.from({ length: count }, (_, i) => {
    const x = from[i % from.length];
    const cls = [i === 0 && 'on', !x.file && x.bars && 'bars'].filter(Boolean).join(' ');
    const on = cls && html` class="${cls}"`;
    return x.file
      ? html`<video src="${x.file}"${x.poster && html` poster="${x.poster}"`} preload="none" muted loop playsinline aria-hidden="true"${on}></video>`
      : html`<img src="${x.poster}" alt=""${on}>`;
  })}</div>`;
}

// ctx: { root, media(path), edit }
export function renderBody(rawData, ctx) {
  const data = normalize(rawData);
  const { profile, contact } = data;
  const items = collect(data, ctx.media);
  const at = (path) => (ctx.edit ? html` data-edit="${path}"` : '');
  const links = contact.links.map((l, i) => ({ ...l, url: safeUrl(l.url), at: `contact.links.${i}` })).filter((l) => l.url);

  // 沒有內容的分區連同目錄一起收起來
  const has = {
    reels: data.reels.length, videos: data.videos.length, posts: data.posts.length, threads: data.threads.length,
    cv: data.jobs.length + data.fields.length + data.education.length, mail: 1,
  };
  const subs = [{ text: `嗨，我是 ${profile.name}。`, at: 'profile.name' }, ...lines(profile.intro).map((text) => ({ text, at: 'profile.intro' }))];

  const works = (list) => list.map((x) => html`<li><a href="${x.link || `#${x.id}`}" data-id="${x.id}"${at(x.at)}><span class="frame" style="--r:${x.r}">${thumb(x)}</span><span class="t">${x.title}</span></a></li>`);
  const head = (title, arrows) => html`<div class="head"><h2>${title}</h2>${arrows && html`<div class="arrows"><button type="button" aria-label="往前">${LEFT}</button><button type="button" aria-label="往後">${RIGHT}</button></div>`}</div>`;
  const part = (id, body) => has[id] > 0 && html`<section id="${id}">${body}</section>`;

  return html`<a class="skip" href="#main">跳到主要內容</a>
<header class="film" id="top">${film('wide', subs.length, [...items.videos, ...items.reels])}${film('tall', subs.length, [...items.reels, ...items.videos])}
<div class="top"><h1${at('profile.name')}>${profile.name}</h1><nav aria-label="分區"><ul>${SECTIONS.filter(([id]) => has[id]).map(([id, name]) => html`<li><a href="#${id}">${name}</a></li>`)}</ul></nav></div>
${subs.map((s, i) => html`<p class="sub"${at(s.at)}${i > 0 && html` hidden`}>${phrase(s.text)}</p>`)}
<div class="scrub"><button class="pp" type="button" aria-label="暫停">${PAUSE}</button>${subs.map((_, i) => html`<button class="seg" type="button" aria-label="第 ${i + 1} 段"><i></i></button>`)}</div></header>
<main id="main">
${part('reels', html`${head('Reels', true)}<ul class="rail" data-rail tabindex="0" aria-label="Reels，可左右捲動">${works(items.reels)}</ul>`)}
${part('videos', html`${head('剪輯影片')}<ul class="videos">${works(items.videos)}</ul>`)}
${part('posts', html`${head('IG 貼文', true)}<ul class="rail" data-rail tabindex="0" aria-label="IG 貼文，可左右捲動">${works(items.posts)}</ul>`)}
${part('threads', html`${head('Threads', true)}<ul class="cards" data-rail="one" tabindex="0" aria-label="Threads，可左右捲動">${data.threads.map((t, i) => html`<li>${safeUrl(t.link)
    ? html`<a class="say" href="${safeUrl(t.link)}" target="_blank" rel="noopener"${at(`threads.${i}`)}>${t.text}</a>`
    : html`<p class="say"${at(`threads.${i}`)}>${t.text}</p>`}</li>`)}</ul>`)}
${has.cv > 0 && html`<section class="cv" id="cv"><h2>履歷</h2>
<div class="paper"><p>${profile.name}</p><p>${[profile.role, profile.location, contact.email].filter(Boolean).join('　')}</p><p>${links.map((l) => l.url).join('　')}</p></div>
<div class="jobs">${data.jobs.map((x, i) => html`<article class="job"${at(`jobs.${i}`)}><p class="y">${[x.start, x.end].filter(Boolean).join(' – ')}</p><h3>${x.title}</h3><p>${x.company}</p><ul>${lines(x.body).map((l) => html`<li>${l}</li>`)}</ul></article>`)}</div>
<div class="sk">${data.fields.map((f, i) => html`<div${at(`fields.${i}`)}><h3>${f.name}</h3><ul>${lines(f.skills).map((l) => html`<li>${l}</li>`)}</ul></div>`)}
${data.education.length > 0 && html`<div><h3>學歷</h3>${data.education.map((x, i) => html`<div class="school"${at(`education.${i}`)}><p>${x.school}</p><p>${x.degree}</p><p>${x.period}</p></div>`)}</div>`}</div></section>`}
</main>
<footer class="end" id="mail"><h2${at('contact.heading')}>${phrase(contact.heading || '聯絡')}</h2>
${contact.email && html`<a class="mail" href="mailto:${contact.email}"${at('contact.email')}>${contact.email}</a>`}
<ul>${links.map((l) => html`<li><a href="${l.url}" rel="me noopener"${at(l.at)}>${l.label || l.url}</a></li>`)}</ul>
</footer>
<dialog class="viewer" aria-labelledby="vt"><div class="stage"></div><div class="info"><h2 id="vt"></h2><p class="note"></p><a class="go" target="_blank" rel="noopener"></a></div>
<div class="ctl"><button class="prev" type="button" aria-label="上一件">${LEFT}</button><button class="next" type="button" aria-label="下一件">${RIGHT}</button><button class="shut" type="button" aria-label="關閉" autofocus>${CROSS}</button></div></dialog>
<script type="application/json" id="items">${new Safe(JSON.stringify(Object.values(items).flat()).replace(/</g, '\\u003c'))}</script>`.toString();
}

export const FONT_URL = 'https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600&display=swap';

// ctx 另外需要 siteUrl；version 是產生這一頁的 commit，編輯頁靠它確認發布完成
export function renderDocument(rawData, ctx) {
  const data = normalize(rawData);
  const { settings } = data;
  const title = settings.title || data.profile.name;
  return html`<!doctype html>
<html lang="zh-Hant-TW"${ctx.version && html` data-version="${ctx.version}"`}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${settings.description}">
${!settings.searchable && html`<meta name="robots" content="noindex">`}
<meta name="theme-color" content="#142022">
<link rel="canonical" href="${ctx.siteUrl}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${settings.description}">
<meta property="og:url" content="${ctx.siteUrl}">
${settings.shareImage && html`<meta property="og:image" content="${ctx.siteUrl + settings.shareImage}"><meta name="twitter:card" content="summary_large_image">`}
<link rel="icon" href="${ctx.root}assets/icon.png" type="image/png">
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
