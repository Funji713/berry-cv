import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createClient } from '../src/edit/github.js';
import { fakeGitHub } from './fake-github.mjs';

const SITE = 'content/site.json';
const setup = (options = {}) => {
  const gh = fakeGitHub({ files: { [SITE]: '{"name":"舊"}', 'content/media/old.webp': 'old', 'src/site.css': 'css' }, ...options });
  const client = createClient({ api: 'https://api.test', owner: 'o', repo: 'r', branch: 'main', token: options.use || 'test-token', fetch: gh.fetch });
  return { gh, client };
};

test('文字、圖片與刪除合成一個 commit，其他檔案不受影響', async () => {
  const { gh, client } = setup();
  const before = gh.head;
  const bytes = Uint8Array.from({ length: 70000 }, (_, i) => i % 256);
  const commit = await client.publish({
    text: '{"name":"新 🍓"}', baseText: '{ "name": "舊" }', message: 'm',
    media: new Map([['content/media/new.webp', new Blob([bytes])]]),
    remove: ['content/media/old.webp', 'content/media/never-existed.webp'],
  });
  assert.equal(gh.head, commit);
  assert.deepEqual(gh.commit().parents, [before]);
  assert.equal(gh.read(SITE).toString(), '{"name":"新 🍓"}');
  assert.deepEqual(new Uint8Array(gh.read('content/media/new.webp')), bytes);
  assert.deepEqual([...gh.files().keys()].sort(), ['content/media/new.webp', SITE, 'src/site.css']);
});

test('別處先發布過就停下來，確認後才覆蓋', async () => {
  const { gh, client } = setup();
  gh.push(SITE, '{"name":"別人"}');
  const args = { text: '{"name":"我"}', baseText: '{"name":"舊"}', message: 'm' };
  await assert.rejects(client.publish(args), { kind: 'conflict' });
  assert.equal(gh.read(SITE).toString(), '{"name":"別人"}');
  await client.publish({ ...args, force: true });
  assert.equal(gh.read(SITE).toString(), '{"name":"我"}');
});

test('只刪除媒體資料夾內的檔案', async () => {
  const { gh, client } = setup();
  await client.publish({ text: '{}', baseText: '{"name":"舊"}', message: 'm', remove: ['src/site.css'] });
  assert.ok(gh.files().has('src/site.css'));
});

test('錯誤分類', async () => {
  await assert.rejects(setup({ use: 'wrong' }).client.check(), { kind: 'auth' });
  await assert.rejects(setup({ push: false }).client.check(), { kind: 'access' });
  const offline = createClient({ api: 'https://api.test', owner: 'o', repo: 'r', branch: 'main', token: 't', fetch: async () => { throw new TypeError('fetch failed'); } });
  await assert.rejects(offline.check(), { kind: 'network' });
});

test('多個檔案同時上傳，結果與進度都正確', async () => {
  const { gh, client } = setup();
  const media = new Map(Array.from({ length: 7 }, (_, i) => [`content/media/${i}.webp`, new Blob([`檔案 ${i}`])]));
  const steps = [];
  await client.publish({ text: '{}', baseText: '{"name":"舊"}', message: 'm', media, onStep: (s) => steps.push(s.done) });
  for (let i = 0; i < 7; i += 1) assert.equal(gh.read(`content/media/${i}.webp`).toString(), `檔案 ${i}`);
  assert.deepEqual(steps, [0, 1, 2, 3, 4, 5, 6, 7, undefined]);
});

test('分得出部署失敗與還在進行', async () => {
  const { gh, client } = setup();
  assert.equal(await client.deployFailed(gh.head), false);
  gh.conclusion = 'cancelled';
  assert.equal(await client.deployFailed(gh.head), false);
  gh.conclusion = 'failure';
  assert.equal(await client.deployFailed(gh.head), true);
});

test('讀回中文內容', async () => {
  assert.equal(await setup().client.load(), '{"name":"舊"}');
});
