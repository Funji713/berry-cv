import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalize } from '../src/render.js';
import { LOOKS, renderCompare, renderLook, renderLookDocument } from '../src/styles.js';

const ctx = { assets: '../assets/', media: (p) => `../${p}` };
const M = 'content/media/';
const full = {
  profile: { name: '測試名字' },
  reels: [{ id: 'r1', title: '短片', file: `${M}a.mp4`, w: 1080, h: 1920, poster: `${M}a.webp`, link: 'https://www.instagram.com/reel/x/' }],
  posts: [{ id: 'p1', title: '輪播', images: [{ src: `${M}1.webp`, w: 1080, h: 1350 }, { src: `${M}2.webp`, w: 1080, h: 1350 }] }],
  threads: [{ text: '第一行\n第二行', link: '' }, { text: '有連結', link: 'https://www.threads.net/@x/post/1' }],
  videos: [{ id: 'v1', title: '長片', link: 'https://youtu.be/abcdefghijk' }],
  jobs: [{ title: '職稱' }],
  contact: { heading: '寫信給我', email: 'me@x.test', links: [{ label: '我的網站', url: 'https://x.test/' }] },
};
const each = (data, check) => { for (const { id } of LOOKS) check(renderLookDocument(id, data, ctx), id); };
const itemsOf = (page) => JSON.parse(page.match(/id="items">(.*?)<\/script>/s)[1]);

test('三款都有四個分區、履歷與聯絡，且不被搜尋引擎收錄', () => {
  assert.deepEqual(LOOKS.map((l) => l.id), ['a', 'b', 'd']);
  each(full, (page, id) => {
    for (const part of ['reels', 'posts', 'threads', 'videos', 'cv', 'mail']) assert.match(page, new RegExp(`id="${part}"`), `${id} 缺少 ${part}`);
    assert.match(page, /name="robots" content="noindex"/);
    assert.match(page, /測試名字/);
    assert.match(page, /mailto:me@x\.test/);
    assert.match(page, /我的網站/);
    assert.match(page, /\.\.\/content\/media\/a\.mp4/);
  });
  assert.match(renderCompare(full, ctx), /noindex/);
});

test('沒有內容的分區連同目錄一起收起來，空白資料也能產生', () => {
  each({ ...full, reels: [], threads: [] }, (page) => {
    assert.doesNotMatch(page, /id="reels"|href="#reels"|id="threads"|href="#threads"/);
    assert.match(page, /href="#posts"/);
  });
  each({}, (page) => assert.match(page, /id="mail"/));
  each({ reels: [{}], posts: [{}], videos: [{}], threads: [{}] }, (page) => assert.doesNotMatch(page, /src=""|undefined|NaN/));
});

test('影片可以是上傳的檔案，也可以是 YouTube 網址', () => {
  each(full, (page) => {
    const [reel, post, video] = itemsOf(page);
    assert.equal(reel.file, '../content/media/a.mp4');
    assert.equal(reel.full, 1080 / 1920);
    assert.equal(post.images.length, 2);
    assert.equal(post.r, 0.8);
    assert.match(video.embed, /youtube-nocookie\.com\/embed\/abcdefghijk/);
    assert.match(video.poster, /abcdefghijk/);
  });
  each({ videos: [{ title: 'x', link: 'https://youtu.be/abcdefghijk', cover: `${M}own.webp` }] }, (page) => assert.match(itemsOf(page)[0].poster, /own\.webp/));
});

test('內容一律跳脫，不接受 http(s) 以外的網址', () => {
  const evil = '</script><img src=x onerror=alert(1)>';
  const bad = 'javascript:alert(1)';
  each({
    profile: { name: evil },
    reels: [{ id: evil, title: evil, note: evil, link: bad, file: `"${evil}`, poster: evil }],
    posts: [{ title: evil, link: bad, images: [{ src: evil }] }],
    threads: [{ text: evil, link: bad }],
    videos: [{ title: evil, link: bad }],
    contact: { heading: evil, email: evil, links: [{ label: evil, url: bad }] },
    jobs: [{ title: evil, body: evil }],
  }, (page) => assert.doesNotMatch(page, /<img src=x|javascript:/));
});

test('只有預覽會加上編輯標記', () => {
  each(full, (page) => assert.doesNotMatch(page, /data-edit/));
  for (const { id } of LOOKS) {
    const { body } = renderLook(id, full, { ...ctx, edit: true });
    for (const path of ['profile.name', 'reels.0', 'posts.0', 'threads.0', 'threads.1', 'videos.0', 'jobs.0', 'contact.email']) assert.match(body, new RegExp(`data-edit="${path}"`), `${id} ${path}`);
  }
});

test('作品代號固定且不重複', () => {
  const { reels } = normalize({ reels: [{ id: 'r2' }, { id: 'r2' }, {}, { id: '"壞"' }] });
  assert.equal(reels[0].id, 'r2');
  assert.equal(new Set(reels.map((r) => r.id)).size, 4);
  assert.deepEqual(normalize({ reels }).reels, reels);
});
