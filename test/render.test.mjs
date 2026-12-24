import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseVideo, renderBody, renderDocument } from '../src/render.js';

const ctx = (extra) => ({ root: './', siteUrl: 'https://x.test/', media: (p) => p, ...extra });
const home = (data) => renderBody(data, ctx({ page: 'home' }));

test('空白資料也能渲染', () => {
  assert.match(home({}), /作品整理中/);
  assert.match(home(null), /<main/);
});

test('內容一律跳脫，不接受 http(s) 以外的網址', () => {
  const evil = '"><img src=x onerror=alert(1)>';
  const data = {
    profile: { name: evil, intro: evil, reel: 'javascript:alert(1)' },
    works: [{ slug: 'a', title: evil, summary: evil, link: 'javascript:alert(1)', video: 'data:text/html,x', images: [{ src: evil, alt: evil }] }],
    contact: { email: evil, links: [{ label: evil, url: 'javascript:alert(1)' }] },
  };
  for (const out of [home(data), renderDocument(data, ctx({ page: 'work', slug: 'a' }))]) {
    assert.doesNotMatch(out, /<img src=x/);
    assert.doesNotMatch(out, /javascript:|data:text/);
  }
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

test('隱藏的作品不出現在首頁，也不會成為「下一件」', () => {
  const data = { works: [{ slug: 'a', title: '甲' }, { slug: 'b', title: '乙', hidden: true }, { slug: 'c', title: '丙' }] };
  assert.doesNotMatch(home(data), /乙/);
  assert.match(renderBody(data, ctx({ page: 'work', slug: 'a' })), /下一件作品<\/span><strong>丙/);
});

test('預設不讓搜尋引擎收錄，開啟後才移除', () => {
  assert.match(renderDocument({}, ctx({ page: 'home' })), /noindex/);
  assert.doesNotMatch(renderDocument({ settings: { searchable: true } }, ctx({ page: 'home' })), /noindex/);
});
