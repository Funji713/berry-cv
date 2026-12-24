import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { renderStyles } from '../design-options/make.mjs';

const read = async (f) => JSON.parse(await readFile(new URL(`../${f}`, import.meta.url), 'utf8'));
const [content, site] = await Promise.all([read('design-options/content.json'), read('content/site.json')]);

test('三款都有四個分區、履歷與聯絡，且不被搜尋引擎收錄', () => {
  const { index, ...styles } = renderStyles(content, site);
  assert.deepEqual(Object.keys(styles), ['a', 'b', 'd']);
  for (const [name, page] of Object.entries(styles)) {
    for (const id of ['reels', 'posts', 'threads', 'videos', 'cv', 'mail']) assert.match(page, new RegExp(`id="${id}"`), `${name} 缺少 ${id}`);
  }
  for (const page of [index, ...Object.values(styles)]) assert.match(page, /name="robots" content="noindex"/);
});

test('用到的圖片與影片都存在', () => {
  const { index, ...styles } = renderStyles(content, site, { assets: '../styles/' });
  const used = new Set(Object.values(styles).flatMap((page) => [...page.matchAll(/(?:src|poster)="\.\.\/styles\/([^"]+)"/g)].map((m) => m[1])));
  for (const post of content.posts) for (const image of post.images) used.add(`media/${image}.webp`);
  assert.ok(used.size > 20);
  for (const file of used) assert.ok(existsSync(new URL(`../design-options/${file}`, import.meta.url)), `找不到 ${file}`);
});

test('編輯頁寫入的內容會更新到三款，並且一律跳脫', () => {
  const evil = '</script><img src=x onerror=alert(1)>';
  const { index, ...styles } = renderStyles(
    { ...content, intro: [evil, evil], threads: [evil], reels: [{ id: 'r1', title: evil }] },
    { profile: { name: '測試名字' }, contact: { heading: evil, email: 'me@x.test', links: [{ label: evil, url: 'javascript:alert(1)' }, { label: '我的網站', url: 'https://x.test/' }] }, jobs: [{ title: evil, body: evil }] },
  );
  for (const page of Object.values(styles)) {
    assert.match(page, /測試名字/);
    assert.match(page, /mailto:me@x\.test/);
    assert.match(page, /我的網站/);
    assert.doesNotMatch(page, /<img src=x|javascript:/);
  }
  assert.match(index, /測試名字/);
});
