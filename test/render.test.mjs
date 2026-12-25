import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize, parseVideo, renderBody, renderDocument } from '../src/render.js';

const M = 'content/media/';
const full = {
  profile: { name: '測試名字', intro: '第一句，\n\n第二句', role: '職稱', location: '台灣' },
  reels: [{ id: 'r1', title: '短片', file: `${M}a.mp4`, w: 1080, h: 1920, poster: `${M}a.webp`, link: 'https://www.instagram.com/reel/x/' }],
  posts: [{ id: 'p1', title: '輪播', images: [{ src: `${M}1.webp`, w: 1080, h: 1350 }, { src: `${M}2.webp`, w: 1080, h: 1350 }] }],
  threads: [{ text: '第一行\n第二行', link: '' }, { text: '有連結', link: 'https://www.threads.net/@x/post/1' }],
  videos: [{ id: 'v1', title: '長片', link: 'https://youtu.be/abcdefghijk' }],
  jobs: [{ title: '職稱' }],
  fields: [{ name: '剪輯', skills: '調色\n混音' }],
  education: [{ school: '學校', degree: '科系', period: '2016 – 2020' }],
  contact: { heading: '寫信給我', email: 'me@x.test', links: [{ label: '我的網站', url: 'https://x.test/' }] },
};
const page = (data, extra) => renderDocument(data, { root: './', siteUrl: 'https://x.test/', media: (p) => p, ...extra });
const itemsOf = (out) => JSON.parse(out.match(/id="items">(.*?)<\/script>/s)[1]);

test('首頁有開場、四個作品分區、履歷與聯絡，不透露編輯頁', () => {
  const out = page(full);
  for (const id of ['top', 'reels', 'videos', 'posts', 'threads', 'cv', 'mail']) assert.match(out, new RegExp(`id="${id}"`), id);
  assert.match(out, /嗨，<\/span><span class="ph">我是 測試名字。/);
  assert.equal(out.match(/class="sub"/g).length, 3); // 招呼加兩句，空行不算
  assert.match(out, /mailto:me@x\.test/);
  assert.match(out, /我的網站/);
  assert.match(out, /2016 – 2020/);
  assert.doesNotMatch(out, /edit/i);
  assert.match(page(full, { version: 'abc123' }), /data-version="abc123"/);
});

test('沒有內容的分區連同目錄一起收起來，空白資料也能產生', () => {
  const out = page({ ...full, reels: [], threads: [], jobs: [], fields: [], education: [] });
  assert.doesNotMatch(out, /id="(reels|threads|cv)"|href="#(reels|threads|cv)"/);
  assert.match(out, /href="#posts"/);
  for (const data of [{}, null, { reels: [{}], posts: [{}], videos: [{}], threads: [{}], jobs: [{}], fields: [{}], education: [{}] }]) {
    const blank = page(data);
    assert.match(blank, /id="mail"/);
    assert.doesNotMatch(blank, /src=""|undefined|NaN|mailto:"/);
  }
});

test('影片可以是上傳的檔案，也可以是 YouTube 網址', () => {
  const [reel, video, post] = itemsOf(page(full));
  assert.equal(reel.file, `${M}a.mp4`);
  assert.equal(reel.full, 1080 / 1920);
  assert.match(video.embed, /youtube-nocookie\.com\/embed\/abcdefghijk/);
  assert.match(video.poster, /abcdefghijk/);
  assert.equal(post.images.length, 2);
  assert.equal(post.r, 0.8);
  assert.match(page({ videos: [{ title: 'x', link: 'https://youtu.be/abcdefghijk' }] }), /hqdefault\.jpg" alt="" class="on bars"/);
  assert.match(itemsOf(page({ videos: [{ title: 'x', link: 'https://youtu.be/abcdefghijk', cover: `${M}own.webp` }] }))[0].poster, /own\.webp/);
});

test('影片網址', () => {
  const id = 'abcdefghijk';
  for (const url of [`https://www.youtube.com/watch?v=${id}`, `https://www.youtube.com/watch?list=x&v=${id}&t=3`, `https://youtu.be/${id}?si=1`, `https://youtube.com/shorts/${id}`]) {
    assert.match(parseVideo(url).src, new RegExp(`youtube-nocookie\\.com/embed/${id}`), url);
  }
  assert.match(parseVideo('https://vimeo.com/123456/abc123').src, /video\/123456\?autoplay=1&h=abc123/);
  assert.equal(parseVideo('https://cdn.test/a.mp4').kind, 'file');
  assert.equal(parseVideo('https://www.instagram.com/reel/x/').kind, 'link');
  assert.equal(parseVideo('not a url'), null);
});

test('內容一律跳脫，不接受 http(s) 以外的網址', () => {
  const evil = '"></script><img src=x onerror=alert(1)>';
  const bad = 'javascript:alert(1)';
  const out = page({
    settings: { title: evil, description: evil, shareImage: evil },
    profile: { name: evil, intro: evil, role: evil, location: evil },
    reels: [{ id: evil, title: evil, note: evil, link: bad, file: evil, poster: evil }],
    posts: [{ title: evil, link: bad, images: [{ src: evil }] }],
    threads: [{ text: evil, link: bad }],
    videos: [{ title: evil, link: bad }],
    jobs: [{ title: evil, company: evil, start: evil, body: evil }],
    fields: [{ name: evil, skills: evil }],
    education: [{ school: evil, degree: evil, period: evil }],
    contact: { heading: evil, email: evil, links: [{ label: evil, url: bad }, { label: evil, url: `https://x.test/${evil}` }] },
  });
  assert.doesNotMatch(out, /<img src=x|javascript:/);
});

test('只有預覽會加上編輯標記，每一段內容都點得到', () => {
  assert.doesNotMatch(page(full), /data-edit/);
  const body = renderBody(full, { root: '../', media: (p) => p, edit: true });
  for (const path of ['profile.name', 'profile.intro', 'reels.0', 'videos.0', 'posts.0', 'threads.0', 'threads.1', 'jobs.0', 'fields.0', 'education.0', 'contact.heading', 'contact.email', 'contact.links.0']) {
    assert.match(body, new RegExp(`data-edit="${path}"`), path);
  }
});

test('作品代號固定且不重複', () => {
  const { reels } = normalize({ reels: [{ id: 'r2' }, { id: 'r2' }, {}, { id: '"壞"' }] });
  assert.equal(reels[0].id, 'r2');
  assert.equal(new Set(reels.map((r) => r.id)).size, 4);
  assert.deepEqual(normalize({ reels }).reels, reels);
});

test('預設不讓搜尋引擎收錄，開啟後才移除', () => {
  assert.match(page({}), /noindex/);
  assert.doesNotMatch(page({ settings: { searchable: true } }), /noindex/);
});
