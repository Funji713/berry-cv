// 三款候選風格。build.mjs 輸出到 /a/、/b/、/d/ 與比較頁 /styles/，編輯頁預覽也用這一份
import { normalize, parseVideo, safeUrl } from './render.js';

export const LOOKS = [{ id: 'a', name: 'A 留白' }, { id: 'b', name: 'B 放映' }, { id: 'd', name: 'D 聊天' }];
const INTRO = ['我剪 Reels 和影片，也設計 IG、Threads 上的貼文。', '從企劃、製作到上架，都可以交給我。'];

const MARKS = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (v) => {
  if (typeof v === 'string') return v.replace(/[&<>"']/g, (x) => MARKS[x]);
  if (Array.isArray(v)) return v.map(esc);
  return v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, esc(x)])) : v;
};

// r 是版面上的比例，full 是點開後的原始比例
function collect(data, media) {
  const url = (path) => (path ? media(path) : '');
  const clip = (kind, r) => (x) => {
    const video = parseVideo(x.link);
    const outside = /\/shorts\//.test(x.link) ? 9 / 16 : r;
    return {
      kind, r, full: x.file && x.w && x.h ? x.w / x.h : outside,
      file: url(x.file) || (video?.kind === 'file' ? video.src : ''),
      embed: x.file || video?.kind !== 'embed' ? '' : video.src,
      poster: url(x.cover || x.poster) || video?.thumb || '',
    };
  };
  const post = (x) => {
    const [first] = x.images;
    const r = first?.w && first?.h ? Math.min(1.91, Math.max(9 / 16, first.w / first.h)) : 4 / 5;
    return { kind: 'post', r, full: r, images: x.images.map((m) => url(m.src)) };
  };
  return [['reels', clip('reel', 9 / 16)], ['posts', post], ['videos', clip('video', 16 / 9)]].flatMap(([key, shape]) =>
    data[key].map((x, i) => ({ id: x.id, title: x.title, note: x.note, link: safeUrl(x.link), at: `${key}.${i}`, ...shape(x) })));
}

// ctx: { assets, media(path), edit }，回傳 { fonts, css, body }
export function renderLook(id, rawData, ctx) {
const { assets } = ctx;
const data = normalize(rawData);
const raw = collect(data, ctx.media);
const items = esc(raw);
const site = esc(data);
const { name } = site.profile;
const j = (a, f) => a.map(f).join('');
const lines = (t) => t.split('\n').filter(Boolean);
const phrase = (t) => t.replace(/[^，]+[，]?/g, (x) => `<span class="ph">${x}</span>`);
const when = (x) => [x.start, x.end].filter(Boolean).join(' – ');
const at = (path) => (ctx.edit ? ` data-edit="${path}"` : '');
const { email, heading } = site.contact;
const links = site.contact.links.map((l, i) => ({ ...l, at: `contact.links.${i}` })).filter((l) => safeUrl(l.url));
if (!links.some((l) => /threads\.(net|com)/.test(l.url))) links.splice(1, 0, { label: 'Threads', url: 'https://www.threads.net/' });
const of = (kind) => items.filter((x) => x.kind === kind);
// 沒有內容的分區連同目錄一起收起來
const has = { reels: data.reels.length, posts: data.posts.length, threads: data.threads.length, videos: data.videos.length, cv: 1, mail: 1 };
const nav = (list) => j(list.filter(([k]) => has[k]), ([k, n]) => `<li><a href="#${k}">${n}</a></li>`);
const part = (k, body) => (has[k] ? body : '');

const PLAY = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
const PILE = '<svg class="mark" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3h11a2 2 0 0 1 2 2v11h-2V5H8zM5 7h9a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z"/></svg>';
const LEFT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
const RIGHT = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
const CROSS = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

const media = (x) => {
  if (x.images) return `${x.images[0] ? `<img src="${x.images[0]}" alt="" loading="lazy">` : ''}${x.images.length > 1 ? PILE : ''}`;
  if (!x.file) return `${x.poster && `<img src="${x.poster}" alt="" loading="lazy">`}${PLAY}`;
  const [w, h] = x.kind === 'reel' ? [480, 854] : [1280, 720];
  return `<video class="clip" src="${x.file}"${x.poster && ` poster="${x.poster}"`} width="${w}" height="${h}" muted loop playsinline preload="none" loading="lazy" aria-hidden="true"></video>${PLAY}`;
};
const open = (x, props = '') => `<a href="${x.link || `#${x.id}`}" data-id="${x.id}"${at(x.at)}${props}><span class="frame" style="--r:${x.r}">${media(x)}</span>`;
const list = (kind, cls = '') => `<ul class="${cls}">${j(of(kind), (x) => `<li>${open(x)}<span class="t">${x.title}</span></a></li>`)}</ul>`;
const threads = j(site.threads, (t, i) => `<li>${safeUrl(t.link)
  ? `<a class="say" href="${t.link}" target="_blank" rel="noopener"${at(`threads.${i}`)}>${t.text}</a>`
  : `<p class="say"${at(`threads.${i}`)}>${t.text}</p>`}</li>`);
const jobs = j(site.jobs, (x, i) => `<article class="job"${at(`jobs.${i}`)}><p class="y">${when(x)}</p><div><h3>${x.title}</h3><p>${x.company}</p><ul>${j(lines(x.body), (l) => `<li>${l}</li>`)}</ul></div></article>`);
const skills = j(site.fields, (f, i) => `<div${at(`fields.${i}.skills`)}><h3>${f.name}</h3><ul>${j(lines(f.skills), (l) => `<li>${l}</li>`)}</ul></div>`);
const school = j(site.education, (x, i) => `<div${at(`education.${i}`)}><h3>學歷</h3><p>${x.school}</p><p>${x.degree}</p></div>`);
const social = `<ul>${j(links, (l) => `<li><a href="${l.url}"${l.at ? at(l.at) : ''}>${l.label}</a></li>`)}</ul>`;
const viewer = (prev, next, shut) => `<dialog class="viewer" aria-labelledby="vt"><div class="stage"></div><div class="info"><h2 id="vt"></h2><p class="note"></p><a class="go" target="_blank" rel="noopener"></a></div>
<div class="ctl"><button class="prev" type="button" aria-label="上一件">${prev}</button><button class="next" type="button" aria-label="下一件">${next}</button><button class="shut" type="button" aria-label="關閉" autofocus>${shut}</button></div></dialog>`;

const page = (fonts, css, body) => ({
  fonts: `https://fonts.googleapis.com/css2?${fonts}&display=swap`,
  css: `*,*::before,*::after{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}body{margin:0;overflow-wrap:anywhere;font-synthesis:none}h1,h2,h3,p,ul,ol{margin:0;padding:0}ul,ol{list-style:none}[hidden]{display:none!important}img,video,iframe{display:block;width:100%;height:100%;border:0}img,video{object-fit:cover}a{color:inherit;text-decoration:none}button{font:inherit;color:inherit;background:none;border:0;padding:0;cursor:pointer}h1,h2,h3{font-weight:inherit;text-wrap:balance}
.ph{display:inline-block}.say{white-space:pre-line}.frame{position:relative;display:block;aspect-ratio:var(--r);overflow:hidden}.mark{position:absolute;width:1.375rem;right:.75rem;bottom:.75rem;fill:#fff;filter:drop-shadow(0 0 3px #0008)}
.viewer{border:0;padding:0;color:inherit;overscroll-behavior:contain}body:has(.viewer[open]){overflow:hidden}.stage>*{aspect-ratio:var(--r);height:auto}.stage>:is(img,video){object-fit:contain}.note:empty{display:none}.ctl svg,.arrows svg{display:block;width:1.5rem;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
::view-transition-group(shot){animation-duration:.38s;animation-timing-function:cubic-bezier(.2,.8,.2,1)}::view-transition-old(shot),::view-transition-new(shot){height:100%;width:100%;object-fit:cover}
${css}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}*,*::before,*::after{animation:none!important;transition:none!important}}`,
  body: `${body}
<script type="application/json" id="items">${JSON.stringify(raw).replace(/</g, '\\u003c')}</script>`,
});

/* ================= A 留白 ================= */
const a = () => page('family=Albert+Sans:wght@400;600&family=Noto+Sans+TC:wght@400;500', `
body{background:#fff;color:#000;font:400 1rem/1.8 'Albert Sans','Noto Sans TC',sans-serif;display:grid;grid-template-columns:19rem minmax(0,1fr)}
a:hover{text-decoration:underline;text-underline-offset:.35em}:focus-visible{outline:2px solid #000;outline-offset:4px}
.side{position:sticky;top:0;height:100vh;height:100dvh;padding:2.5rem 0 2.5rem 2.5rem;display:flex;flex-direction:column;gap:2.25rem}
h1,h2{font-size:1.625rem;line-height:1.3;font-weight:500}.side p{max-width:14.5rem}
.index a{display:block;padding:.2rem 0;color:#757575}.index a:hover,.index [aria-current]{color:#000}
main{padding:0 2.5rem 0 3rem}section{padding-top:2.5rem;margin-bottom:9rem}section h2{margin-bottom:1.5rem}
.t{display:block;margin-top:.75rem}.frame{background:#f2f2f2}
.reels{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:3.5rem 1.5rem}
.posts{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:5.5rem 1.5rem;align-items:end}
.posts li:nth-child(6n+1){grid-column:1/span 6}.posts li:nth-child(6n+2){grid-column:8/-1}.posts li:nth-child(6n+3){grid-column:2/span 4}.posts li:nth-child(6n+4){grid-column:7/-1}.posts li:nth-child(6n+5){grid-column:1/span 5}.posts li:nth-child(6n){grid-column:7/span 5}
.threads{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:4rem 5rem}.say{display:block;font-size:1.375rem;line-height:1.75;text-wrap:pretty}a.say:hover{text-decoration-thickness:1px}
.videos{display:grid;gap:4rem}
.cv{display:grid;grid-template-columns:repeat(12,minmax(0,1fr));gap:3rem 1.5rem}.cv h2{grid-column:1/-1;margin:0}.jobs{grid-column:1/span 7;display:grid;gap:3rem}.job{display:grid;grid-template-columns:8rem 1fr;gap:0 1rem}.job h3,.sk h3{font-weight:500}.job .y{color:#757575}.job ul{margin-top:.75rem}.sk{grid-column:9/-1;display:grid;gap:2.25rem;align-content:start}
.end{padding-bottom:2.5rem;margin:0;display:grid;gap:2.5rem}.mail{font-size:clamp(1.75rem,4.6vw,4.25rem);line-height:1.2;letter-spacing:-.02em;text-decoration:underline;text-decoration-thickness:2px;text-underline-offset:.16em;justify-self:start}.end ul{display:flex;flex-wrap:wrap;gap:.25rem 2rem}
.viewer{width:100%;height:100dvh;max-width:none;max-height:none;background:#fff;color:#000}.viewer[open]{display:grid;grid-template:minmax(0,1fr) auto/19rem minmax(0,1fr)}.viewer::backdrop{background:#fff}
.info{grid-area:1/1;padding:2.5rem 0 0 2.5rem}.info .note{max-width:14.5rem;margin:2.25rem 0 1rem}.go{text-decoration:underline;text-underline-offset:.35em}.ctl{grid-area:2/1;display:grid;justify-items:start;padding:0 0 2.1rem 2.5rem}.ctl button{padding:.2rem 0;min-height:2.25rem}.ctl button:hover{text-decoration:underline;text-underline-offset:.35em}
.stage{grid-area:1/2/3/3;display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:1rem;place-content:center;width:min(100% - 5.5rem,(100dvh - 5rem)*var(--fit));margin:auto}
@media(max-width:899px){body{display:block}.side{position:static;height:auto;padding:1.5rem 1.25rem 1rem;gap:1.25rem}.side p{max-width:26rem}.index ul{display:flex;flex-wrap:wrap;justify-content:space-between;gap:0 .5rem;max-width:26rem;font-size:.9375rem}.index a,.index [aria-current]{color:#000;padding:.45rem 0}main{padding:0 1.25rem}section{margin-bottom:5rem}.reels{grid-template-columns:repeat(2,minmax(0,1fr));gap:2rem .75rem}
.posts{gap:3rem .75rem}.posts li:nth-child(6n+1){grid-column:1/-1}.posts li:nth-child(6n+2){grid-column:1/span 8}.posts li:nth-child(6n+3){grid-column:4/-1}.posts li:nth-child(6n+4){grid-column:1/-1}.posts li:nth-child(6n+5){grid-column:1/span 9}.posts li:nth-child(6n){grid-column:3/-1}
.threads{grid-template-columns:1fr;gap:2.5rem}.say{font-size:1.25rem}.videos{gap:2.5rem}.jobs,.sk{grid-column:1/-1}.job{grid-template-columns:1fr}
.viewer[open]{display:block;overflow:auto}.stage{width:min(100% - 2.5rem,(100dvh - 15rem)*var(--fit));margin:1.25rem auto;min-width:0}.viewer[data-kind=post] .stage{grid-template-columns:1fr;width:auto;margin:1.25rem}.info{padding:0 1.25rem 6rem}.info .note{max-width:none;margin:.5rem 0}.ctl{position:fixed;inset:auto 0 0;display:flex;justify-content:space-between;background:#fff;padding:.5rem 1.25rem}.ctl button{color:#000;min-height:2.75rem;padding:0 .25rem}}
`, `<header class="side"><h1${at('profile.name')}>${name}</h1><p>${INTRO.join('')}</p><nav class="index" aria-label="分區"><ul>${nav([['reels', 'Reels'], ['posts', 'IG 貼文'], ['threads', 'Threads'], ['videos', '剪輯影片'], ['cv', '履歷'], ['mail', '聯絡']])}</ul></nav></header>
<main>${part('reels', `<section id="reels"><h2>Reels</h2>${list('reel', 'reels')}</section>`)}
${part('posts', `<section id="posts"><h2>IG 貼文</h2>${list('post', 'posts')}</section>`)}
${part('threads', `<section id="threads"><h2>Threads</h2><ul class="threads">${threads}</ul></section>`)}
${part('videos', `<section id="videos"><h2>剪輯影片</h2>${list('video', 'videos')}</section>`)}
<section class="cv" id="cv"><h2>履歷</h2><div class="jobs">${jobs}</div><div class="sk">${skills}${school}</div></section>
<section class="end" id="mail"><a class="mail" href="mailto:${email}"${at('contact.email')}>${email}</a>${social}</section></main>${viewer('上一件', '下一件', '關閉')}`);

/* ================= B 放映 ================= */
const subs = [`嗨，我是 ${name}。`, ...INTRO];
// 開場輪播前三支作品，優先用有影片檔的
const film = (cls, ...kinds) => {
  const pool = kinds.flatMap(of).filter((x) => x.file || x.poster);
  const moving = pool.filter((x) => x.file);
  const from = moving.length ? moving : pool;
  if (!from.length) return '';
  return `<div class="reel ${cls}">${j(subs, (s, i) => {
    const x = from[i % from.length];
    const on = i ? '' : ' class="on"';
    return x.file ? `<video src="${x.file}"${x.poster && ` poster="${x.poster}"`} preload="${i ? 'none' : 'auto'}" muted loop playsinline aria-hidden="true"${on}></video>` : `<img src="${x.poster}" alt=""${on}>`;
  })}</div>`;
};
const arrows = `<div class="arrows"><button type="button" aria-label="往前">${LEFT}</button><button type="button" aria-label="往後">${RIGHT}</button></div>`;
const b = () => page('family=Noto+Sans+TC:wght@400;500;700&family=Noto+Serif+TC:wght@600', `
:root{--bg:#142022;--fg:#eef1ec;--dim:#a3b4b1;--lamp:#f2b25c;--pad:clamp(1.25rem,3.5vw,3.5rem)}
body{background:var(--bg);color:var(--fg);font:400 1.0625rem/1.85 'Noto Sans TC',sans-serif}
a:hover{color:var(--lamp)}:focus-visible{outline:3px solid var(--lamp);outline-offset:4px}
.film{position:relative;height:100svh;min-height:34rem;overflow:hidden}.reel{position:absolute;inset:0}.reel>*{position:absolute;inset:0;opacity:0;transition:opacity .7s}.reel .on{opacity:1}.reel.tall{display:none}
.film::after{content:'';position:absolute;inset:0;background:linear-gradient(#14202280,#14202252 10%,#14202224 20%,#14202200 34%,#14202200 48%,#14202240 62%,#142022a6 78%,#142022eb 92%,#142022)}
.top{position:absolute;z-index:2;inset:0 0 auto;display:flex;justify-content:space-between;align-items:center;gap:1rem;padding:1.5rem var(--pad);font-weight:500}.top h1{flex:none;font:600 1.75rem/1 'Noto Serif TC',serif}.top ul{display:flex;flex-wrap:wrap;gap:0 2rem}.top li a{display:block;padding:.5rem 0}
.sub{position:absolute;z-index:2;inset:auto 0 6.75rem;text-align:center;padding:0 1.25rem;font-weight:500;font-size:clamp(1.375rem,2.7vw,2.5rem);line-height:1.5;text-wrap:balance;text-shadow:0 0 .5em #142022,0 .05em .12em #142022}
.scrub{position:absolute;z-index:2;inset:auto var(--pad) 1.75rem;display:flex;align-items:center;gap:1rem}.scrub button{height:2.75rem}.pp{width:2.75rem;display:grid;place-items:center}.pp svg{width:1.25rem;fill:currentColor}.seg{flex:1;display:grid;align-items:center}.seg i{display:block;height:4px;background:#eef1ec55;overflow:hidden}.seg i::after{content:'';display:block;height:100%;background:var(--lamp);transform:scaleX(var(--p,0));transform-origin:0 0}.seg:hover i{height:8px}
h2{font:600 clamp(2rem,3.6vw,3.25rem)/1.3 'Noto Serif TC',serif}section{padding:clamp(3rem,6vw,5.5rem) 0;scroll-margin-top:0}.film{padding:0}
.head{display:flex;justify-content:space-between;align-items:center;padding:0 var(--pad) 1.75rem}.arrows{display:flex;gap:.5rem}.arrows button{width:2.75rem;height:2.75rem;display:grid;place-items:center}.arrows button:hover{color:var(--lamp)}.arrows button:disabled{color:#51696a;cursor:default}
.rail{display:flex;gap:1.25rem;overflow-x:auto;padding:0 var(--pad) 1rem;scroll-snap-type:x proximity;scroll-padding-inline:var(--pad);scrollbar-width:none}.rail li{flex:none;scroll-snap-align:start}.rail .frame{height:var(--h);width:auto}
.frame img,.frame video{transition:transform .6s}a:hover .frame :is(img,video){transform:scale(1.03)}.t{display:block;margin-top:.75rem;font-weight:500}
#reels{--h:min(66vh,35rem)}#posts{--h:min(54vh,28rem)}
.videos{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1.75rem 1.25rem;padding:0 var(--pad)}.videos li{grid-column:span 2}.videos li:nth-child(3n+1){grid-column:span 4;grid-row:span 2}.videos li:nth-child(3n+1):nth-last-child(2),.videos li:nth-child(3n+1):nth-last-child(2)+li{grid-column:span 3;grid-row:auto}.videos li:nth-child(3n+1):last-child{grid-column:1/-1;grid-row:auto}@media(min-width:800px){.videos li:nth-child(3n+1):nth-last-child(n+3) a{display:flex;flex-direction:column;height:100%}.videos li:nth-child(3n+1):nth-last-child(n+3) .frame{flex:1;aspect-ratio:auto}.videos li:nth-child(3n+1):nth-last-child(n+3) .frame>:is(img,video){position:absolute;inset:0}}
.cards{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;padding:0 calc((100% - min(58rem,82%))/2)}.cards li{flex:none;width:min(58rem,82cqw);scroll-snap-align:center;padding:0 .625rem}#threads{container-type:inline-size;background:#0e1718}
.say{display:grid;place-content:center;text-align:center;height:100%;min-height:clamp(19rem,46vh,27rem);padding:2.5rem clamp(1.5rem,6cqw,6rem);background:#1b2b2d;box-shadow:inset 0 0 0 .75rem #1b2b2d,inset 0 0 0 calc(.75rem + 1px) #5d7575;font:600 clamp(1.25rem,2.3cqw,2rem)/1.75 'Noto Serif TC',serif;text-wrap:balance}
.cv{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2.2fr);gap:3rem clamp(2rem,6vw,6rem);padding-inline:var(--pad)}.jobs{display:grid;gap:3.25rem}.job h3{font-weight:700;font-size:1.375rem;line-height:1.5}.job .y{color:var(--lamp)}.job ul{margin-top:.75rem;color:#cfd8d4}.sk{grid-column:2;display:grid;grid-template-columns:repeat(auto-fit,minmax(10rem,1fr));gap:2rem;padding-top:1rem}.sk h3{font-weight:700;margin-bottom:.35rem}.sk li,.sk p{color:#cfd8d4}
.end{text-align:center;padding:clamp(5rem,11vw,10rem) 1.25rem 3rem;display:grid;gap:1.5rem;justify-items:center}.end .mail{font-weight:500;font-size:clamp(1.375rem,2.6vw,2.25rem);border-bottom:2px solid var(--lamp)}.end ul{display:flex;flex-wrap:wrap;justify-content:center;gap:.25rem 2rem;margin-top:3rem;color:var(--dim)}
.viewer{width:100%;height:100dvh;max-width:none;max-height:none;background:#0c1415;color:var(--fg)}.viewer[open]{display:grid;grid-template-rows:minmax(0,1fr) auto;align-items:center}.viewer::backdrop{background:#0c1415}
.stage{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:.75rem;width:min(100% - 12rem,(100dvh - 13rem)*var(--fit));margin:1.5rem auto 0}.info{text-align:center;padding:1rem 1.25rem 1.75rem}.info h2{font:500 1.5rem/1.5 'Noto Sans TC',sans-serif}.info .note{color:#cfd8d4}.go{color:var(--lamp);text-decoration:underline;text-underline-offset:.3em}
.ctl button{position:fixed;width:3.5rem;height:3.5rem;display:grid;place-items:center}.ctl button:hover{color:var(--lamp)}.ctl svg{width:2rem}.prev{left:1rem;top:calc(50% - 4rem)}.next{right:1rem;top:calc(50% - 4rem)}.shut{right:1rem;top:1rem}
@media(max-width:799px){.top{align-items:flex-start;padding-top:1.1rem}.top h1{padding-top:.45rem}.top ul{gap:0 1rem;justify-content:flex-end}.top li a{padding:.35rem 0}#reels{--h:23rem}#posts{--h:15rem}.videos{grid-template-columns:1fr}#videos .videos li{grid-column:auto;grid-row:auto}.arrows{display:none}.cv{grid-template-columns:1fr}.sk{grid-column:1}.sub{inset-block-end:7rem}
.viewer[open]{display:block;overflow:auto}.stage{width:min(100% - 2.5rem,(100dvh - 18rem)*var(--fit));margin:4rem auto 0}.viewer[data-kind=post] .stage{grid-template-columns:1fr;width:auto;margin-inline:1.25rem}.info{padding-bottom:6rem}.ctl{position:fixed;inset:auto 0 0;height:4rem;background:#0c1415}.ctl .prev,.ctl .next{top:auto;bottom:.25rem}.ctl .shut{top:.5rem;right:.5rem;background:#0c1415}}
@media(orientation:portrait) and (max-width:799px){.reel.wide{display:none}.reel.tall{display:block}}
`, `<section class="film">${film('wide', 'video', 'reel')}${film('tall', 'reel', 'video')}
<header class="top"><h1${at('profile.name')}>${name}</h1><nav aria-label="分區"><ul>${nav([['reels', 'Reels'], ['videos', '影片'], ['posts', '貼文'], ['threads', 'Threads'], ['cv', '履歷'], ['mail', '聯絡']])}</ul></nav></header>
${j(subs, (s, i) => `<p class="sub"${i ? ' hidden' : ''}>${phrase(s)}</p>`)}
<div class="scrub"><button class="pp" type="button" aria-label="暫停"><svg viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg></button>${j(subs, (s, i) => `<button class="seg" type="button" aria-label="第 ${i + 1} 段"><i></i></button>`)}</div></section>
${part('reels', `<section id="reels"><div class="head"><h2>Reels</h2>${arrows}</div>${list('reel', 'rail').replace('<ul', '<ul data-rail tabindex="0" aria-label="Reels，可左右捲動"')}</section>`)}
${part('videos', `<section id="videos"><div class="head"><h2>剪輯影片</h2></div>${list('video', 'videos')}</section>`)}
${part('posts', `<section id="posts"><div class="head"><h2>IG 貼文</h2>${arrows}</div>${list('post', 'rail').replace('<ul', '<ul data-rail tabindex="0" aria-label="IG 貼文，可左右捲動"')}</section>`)}
${part('threads', `<section id="threads"><div class="head"><h2>Threads</h2>${arrows}</div><ul class="cards" data-rail="one" tabindex="0" aria-label="Threads，可左右捲動">${threads}</ul></section>`)}
<section class="cv" id="cv"><h2>履歷</h2><div class="jobs">${jobs}</div><div class="sk">${skills}${school}</div></section>
<section class="end" id="mail"><h2${at('contact.heading')}>${phrase(heading)}</h2><a class="mail" href="mailto:${email}"${at('contact.email')}>${email}</a>${social}</section>${viewer(LEFT, RIGHT, CROSS)}`);

/* ================= D 聊天 ================= */
const asks = [['reels', '看 Reels'], ['posts', '看 IG 貼文'], ['threads', '看 Threads'], ['videos', '看影片'], ['cv', '看履歷'], ['mail', '找你合作']];
const ask = Object.fromEntries(asks);
const [R, P, V] = ['reel', 'post', 'video'].map(of);
const fan = [P[2] || P[0], R[0], P[1], V[0]];
const d = () => page('family=Chiron+GoRound+TC:wght@400;500;700;800', `
:root{--sky:#cfe5fa;--ink:#27304f;--butter:#ffe98f;--mint:#c4ecd6;--peach:#ffd0bd;--pad:clamp(1.25rem,4vw,4rem)}
body{background:var(--sky);color:var(--ink);font:500 1.0625rem/1.75 'Chiron GoRound TC','Noto Sans TC',sans-serif}:focus-visible{outline:3px solid var(--ink);outline-offset:3px}
.hi:not(:has(.fan a)){grid-template-columns:minmax(0,1fr)}.hi{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.1fr);gap:2rem clamp(1rem,4vw,4rem);align-items:center;min-height:100svh;padding:2.5rem var(--pad)}
.chat{display:grid;gap:.625rem;justify-items:start}.msg{background:#fff;padding:.875rem 1.5rem;border-radius:1.75rem 1.75rem 1.75rem .5rem;font-size:1.1875rem;animation:pop .45s cubic-bezier(.2,1.5,.4,1) backwards;transform-origin:0 100%}h1.msg{font-weight:800;font-size:clamp(2rem,4vw,3.75rem);line-height:1.25;padding:1.125rem 2rem 1.375rem;border-radius:2.75rem 2.75rem 2.75rem .5rem}
@keyframes pop{from{transform:scale(.6);opacity:0}}.msg:nth-child(2){animation-delay:.45s}.msg:nth-child(3){animation-delay:.9s}
.reply{justify-self:end;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:.5rem;margin-top:1rem;max-width:32rem}.reply a,.ask{padding:.7rem 1.375rem;border-radius:1.75rem 1.75rem .5rem 1.75rem;background:var(--ink);color:#fff;font-weight:700}.reply a{transition:transform .2s}.reply a:hover{transform:translateY(-3px)}
.fan{position:relative;aspect-ratio:1.12}.fan:empty{display:none}.fan a{position:absolute;border:.5rem solid #fff;border-radius:2rem;overflow:hidden;box-shadow:0 1.25rem 2.5rem -1.25rem #27304f80;transition:transform .35s cubic-bezier(.2,1.4,.4,1);transform:rotate(var(--a))}.fan a:hover{transform:rotate(0) scale(1.04);z-index:5}.f0{width:39%;left:0;top:16%;--a:-7deg}.f1{width:31%;left:34%;top:0;--a:2deg;z-index:2}.f2{width:36%;right:0;top:9%;--a:8deg}.f3{width:62%;right:3%;bottom:0;--a:-3deg;z-index:3}
section{padding:2.5rem var(--pad) 3.5rem}.ask{width:fit-content;margin:0 0 1.75rem auto;font-weight:800;font-size:clamp(1.5rem,2.6vw,2.25rem);line-height:1.3;padding:.8rem 1.875rem .95rem;border-radius:2.25rem 2.25rem .625rem 2.25rem;transform-origin:100% 100%}section:target .ask{animation:pop .5s cubic-bezier(.2,1.5,.4,1)}
.card a{display:block;padding:.5rem .5rem .875rem;border-radius:1.75rem;background:var(--c);transition:transform .35s cubic-bezier(.2,1.4,.4,1)}.card a:hover{transform:translateY(-6px)}.card .frame{border-radius:1.3rem}.card .t{display:block;padding:.625rem .75rem 0;font-weight:700;line-height:1.5}
.reels{--c:var(--peach);display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:1rem;padding-bottom:2.5rem}.reels li:nth-child(even){translate:0 2.5rem}
.posts{--c:var(--butter);columns:3;column-gap:1.25rem}.posts li{break-inside:avoid;margin-bottom:1.25rem}
.videos{--c:var(--mint);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.25rem}.videos li:first-child,.videos li:last-child:nth-child(even){grid-column:1/-1}.videos li:first-child a{padding:.75rem .75rem 1.125rem;border-radius:2.5rem}.videos li:first-child .frame{border-radius:1.9rem}
.talk{display:grid;grid-template-columns:3.5rem minmax(0,1fr);gap:.875rem;align-items:end}.talk img{width:3.5rem;height:3.5rem;border-radius:50%;border:3px solid #fff}.talk ul{columns:2;column-gap:1.25rem;margin-bottom:-.625rem}.talk li{break-inside:avoid;padding-bottom:.625rem}.say{display:block;background:#fff;padding:1rem 1.625rem;border-radius:1.75rem 1.75rem 1.75rem .5rem;font-size:1.25rem;width:fit-content;text-wrap:pretty;transition:background .2s}a.say:hover{background:#eaf4fe}
.sheet{background:#fff;border-radius:3rem;padding:clamp(1.75rem,5vw,4rem);display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:2.5rem clamp(2rem,5vw,5rem)}.jobs{display:grid;gap:2.5rem;align-content:start}.job h3{font-weight:800;font-size:1.375rem}.job .y{color:#5d6787}.job ul{margin-top:.625rem}.sk{display:grid;gap:1rem;align-content:start}.sk div{padding:1.25rem 1.5rem;border-radius:1.75rem;background:#e6f1fc}.sk h3{font-weight:800;font-size:1.1875rem}
.end{display:grid;gap:1.5rem;padding-bottom:3rem}.end .ask{margin-bottom:0}.end .msg{animation:none;justify-self:start}.send{justify-self:start;display:flex;align-items:center;gap:1rem;background:#fff;border-radius:3rem;padding:.625rem .625rem .625rem 2rem;font-size:clamp(1.0625rem,2.2vw,1.5rem);font-weight:700}.send b{display:grid;place-items:center;width:3.5rem;height:3.5rem;border-radius:50%;background:var(--ink);transition:transform .25s}.send:hover b{transform:rotate(-12deg) scale(1.08)}.send svg{width:1.5rem;fill:none;stroke:#fff;stroke-width:2.4;stroke-linejoin:round;stroke-linecap:round}.end ul{display:flex;flex-wrap:wrap;gap:.25rem;margin-top:2rem}.end li a{display:block;padding:.5rem 1.125rem;border-radius:2rem}.end li a:hover{background:#fff}
.viewer{width:fit-content;max-width:calc(100% - 2rem);max-height:calc(100dvh - 2rem);margin:auto;border-radius:2.5rem;background:#fff;color:var(--ink);overflow:auto}.viewer[open]{display:grid;grid-template:minmax(0,1fr) auto/auto 19rem;animation:pop .35s cubic-bezier(.2,1.3,.4,1)}.viewer::backdrop{background:#9fc3e6cc;backdrop-filter:blur(10px)}
.stage{grid-area:1/1/3/2;display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:.75rem;padding:.75rem;align-content:center;width:min(100vw - 24rem,(100dvh - 5rem)*var(--fit))}.stage>*{border-radius:1.75rem}.info{grid-area:1/2;display:grid;gap:.625rem;align-content:start;justify-items:start;padding:2rem 1.75rem 1rem .75rem}.info>*{background:#e6f1fc;padding:.75rem 1.25rem;border-radius:1.5rem 1.5rem 1.5rem .5rem}.info h2{font-weight:800;font-size:1.375rem;line-height:1.4}.go{font-weight:700;background:none;text-decoration:underline;text-underline-offset:.3em}
.ctl{grid-area:2/2;display:flex;gap:.5rem;justify-content:flex-end;padding:0 1.25rem 1.25rem 0}.ctl button{width:3.25rem;height:3.25rem;border-radius:50%;display:grid;place-items:center;background:var(--ink);color:#fff;transition:transform .2s}.ctl button:hover{transform:scale(1.08)}
@media(max-width:899px){.hi{grid-template-columns:1fr;align-content:center;min-height:0;padding-top:2rem}.fan{max-width:34rem;width:100%;margin-inline:auto}.reels{grid-template-columns:repeat(3,minmax(0,1fr))}.posts{columns:2}.talk ul{columns:1}.sheet{grid-template-columns:1fr;border-radius:2.25rem}
.viewer[open]{display:block}.viewer{width:calc(100% - 1.5rem);max-width:34rem}.stage{width:auto;max-width:calc((100dvh - 23rem)*var(--fit));margin:auto}.viewer[data-kind=post] .stage{grid-template-columns:1fr;max-width:none}.info{padding:.75rem 1.25rem 1rem}.ctl{position:sticky;bottom:0;padding:.75rem;justify-content:space-between;background:#fff}}
@media(max-width:519px){.reels{grid-template-columns:repeat(2,minmax(0,1fr));gap:.75rem}.posts{column-gap:.75rem}.posts li{margin-bottom:.75rem}.videos{grid-template-columns:1fr;gap:.75rem}.videos li:first-child a{padding:.5rem .5rem .875rem;border-radius:1.75rem}.videos li:first-child .frame{border-radius:1.3rem}.card .t{font-size:.9375rem;padding:.5rem .5rem 0}.msg{font-size:1.0625rem}.talk{grid-template-columns:2.5rem minmax(0,1fr);gap:.5rem}.talk img{width:2.5rem;height:2.5rem}.say{font-size:1.0625rem;padding:.875rem 1.25rem}.reply a{padding:.6rem 1.1rem}}
`, `<header class="hi"><div class="chat"><h1 class="msg"${at('profile.name')}>嗨，我是 ${name}</h1>${j(INTRO, (l) => `<p class="msg">${phrase(l)}</p>`)}<nav class="reply" aria-label="分區">${j(asks.filter(([k]) => has[k]), ([k, n]) => `<a href="#${k}">${n}</a>`)}</nav></div>
<div class="fan">${j(fan, (x, i) => (x ? `${open(x, ` class="f${i}" aria-label="${x.title}"`)}</a>` : ''))}</div></header>
<main>${part('reels', `<section id="reels"><h2 class="ask">${ask.reels}</h2>${list('reel', 'reels card')}</section>`)}
${part('posts', `<section id="posts"><h2 class="ask">${ask.posts}</h2>${list('post', 'posts card')}</section>`)}
${part('threads', `<section id="threads"><h2 class="ask">${ask.threads}</h2><div class="talk"><img src="${assets}avatar.webp" alt=""><ul>${threads}</ul></div></section>`)}
${part('videos', `<section id="videos"><h2 class="ask">${ask.videos}</h2>${list('video', 'videos card')}</section>`)}
<section id="cv"><h2 class="ask">${ask.cv}</h2><div class="sheet"><div class="jobs">${jobs}</div><div class="sk">${skills}${school}</div></div></section>
<section class="end" id="mail"><h2 class="ask">${ask.mail}</h2><p class="msg"${at('contact.heading')}>${phrase(heading)}</p><a class="send" href="mailto:${email}"${at('contact.email')}>${email}<b><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/></svg></b></a>${social}</section></main>${viewer(LEFT, RIGHT, CROSS)}`);

return { a, b, d }[id]();
}

export function renderLookDocument(id, rawData, ctx) {
  const { fonts, css, body } = renderLook(id, rawData, ctx);
  return `<!doctype html>
<html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(normalize(rawData).profile.name)}</title><meta name="description" content="${INTRO.join('')}"><meta name="robots" content="noindex"><link rel="icon" href="${ctx.assets}avatar.webp">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="${esc(fonts)}">
<style>${css}</style><script type="module" src="${ctx.assets}viewer.js"></script></head><body>
${body}</body></html>`;
}

/* ================= 比較頁 ================= */
export function renderCompare(rawData, { assets }) {
  const name = esc(normalize(rawData).profile.name);
  return `<!doctype html><html lang="zh-Hant-TW"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${name} 網站風格比較</title><meta name="robots" content="noindex"><link rel="icon" href="${assets}avatar.webp"><style>
*{box-sizing:border-box}body{margin:0;height:100dvh;display:grid;grid-template-rows:auto minmax(0,1fr);background:#d9dbde;color:#1d1f23;font:500 1rem/1 'Noto Sans TC','Microsoft JhengHei',sans-serif}
nav{display:flex;justify-content:space-between;gap:1rem;background:#fff;padding:.5rem .75rem}nav div{display:flex;gap:.25rem}button{font:inherit;color:inherit;border:0;background:none;height:2.75rem;padding:0 1.125rem;border-radius:.5rem;cursor:pointer}button:hover{background:#eef0f2}button[aria-pressed=true]{background:#1d1f23;color:#fff}:focus-visible{outline:3px solid #2f6fed;outline-offset:2px}
main{position:relative;overflow:hidden}iframe{position:absolute;top:0;left:0;border:0;background:#fff;transform-origin:0 0}@media(max-width:560px){button{padding:0 .6rem}}</style></head><body>
<nav><div role="group" aria-label="風格">${LOOKS.map((l) => `<button type="button" data-k="${l.id}">${l.name}</button>`).join('')}</div><div role="group" aria-label="畫面"><button type="button" data-m="d">電腦</button><button type="button" data-m="m">手機</button></div></nav><main></main>
<script>const M=document.querySelector('main'),K=[...document.querySelectorAll('[data-k]')],V=[...document.querySelectorAll('[data-m]')];let k=K.some(b=>b.dataset.k===location.hash.slice(1))?location.hash.slice(1):'a',m='d',f;
const fit=()=>{const w=M.clientWidth,h=M.clientHeight,W=m==='m'?390:w<1200?1440:w,s=m==='m'?Math.min(1,w/390):w/W,x=m==='m'?Math.max(0,(w-390*s)/2):0;Object.assign(f.style,{width:W+'px',height:(m==='d'&&w<1200?Math.min(h/s,900):h/s)+'px',transform:'translateX('+x+'px) scale('+s+')'})};
const go=()=>{if(f?.dataset.k!==k){f?.remove();f=document.createElement('iframe');f.dataset.k=k;f.src='../'+k+'/';f.title=K.find(b=>b.dataset.k===k).textContent;M.append(f)}K.forEach(b=>b.setAttribute('aria-pressed',b.dataset.k===k));V.forEach(b=>b.setAttribute('aria-pressed',b.dataset.m===m));fit()};
K.forEach(b=>b.onclick=()=>{k=b.dataset.k;history.replaceState(null,'','#'+k);go()});V.forEach(b=>b.onclick=()=>{m=b.dataset.m;go()});addEventListener('resize',fit);go();</script></body></html>`;
}
