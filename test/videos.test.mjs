import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanMp4, playsEverywhere, prepareVideo, MAX_VIDEO } from '../src/edit/videos.js';

// 用最少的區塊拼出一支 MP4
const box = (type, ...parts) => {
  const body = Buffer.concat(parts.map((p) => Buffer.from(p)));
  const head = Buffer.alloc(8);
  head.writeUInt32BE(body.length + 8);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const track = (kind, codec, ...extra) => box('trak', box('tkhd', Buffer.alloc(84)), ...extra, box('mdia',
  box('hdlr', Buffer.alloc(8), kind, Buffer.alloc(12)),
  box('minf', box('stbl', box('stsd', [0, 0, 0, 0, 0, 0, 0, 1], box(codec, Buffer.alloc(8)))))));
const movie = (...inside) => new Uint8Array(Buffer.concat([
  box('ftyp', 'isom'), box('mdat', '影音資料'), box('moov', box('mvhd', Buffer.alloc(100)), ...inside), box('free', 'x'),
]));

test('讀出影音編碼', () => {
  assert.deepEqual(cleanMp4(movie(track('vide', 'avc1'), track('soun', 'mp4a'))), ['avc1', 'mp4a']);
  assert.deepEqual(cleanMp4(new Uint8Array(Buffer.from('這不是影片，只是一段文字'))), []);
  assert.deepEqual(cleanMp4(new Uint8Array(3)), []);
});

test('清掉拍攝地點與機型，檔案長度與影音資料不變', () => {
  const place = box('udta', box('\xa9xyz', '+25.0330+121.5654/'));
  const bytes = movie(place, box('meta', 'Apple iPhone'), track('vide', 'avc1', box('udta', '+25.0330 track')));
  const before = Buffer.from(bytes);
  assert.deepEqual(cleanMp4(bytes), ['avc1']);
  const after = Buffer.from(bytes);
  assert.equal(after.length, before.length);
  for (const word of ['25.0330', 'iPhone', 'udta', 'meta']) assert.equal(after.includes(word), false, word);
  assert.equal(after.indexOf('影音資料'), before.indexOf('影音資料'));
  assert.deepEqual(cleanMp4(bytes), ['avc1']);
});

test('只收各瀏覽器都能播的編碼', () => {
  assert.equal(playsEverywhere(['avc1', 'mp4a']), true);
  assert.equal(playsEverywhere(['avc1']), true);
  assert.equal(playsEverywhere(['hvc1', 'mp4a']), false);
  assert.equal(playsEverywhere(['avc1', 'sowt']), false);
  assert.equal(playsEverywhere(['mp4a']), false);
  assert.equal(playsEverywhere([]), false);
});

test('太大或格式不對時說明原因', async () => {
  await assert.rejects(prepareVideo({ name: 'a.mp4', size: MAX_VIDEO + 1 }), /27 MB|26 MB/);
  const hevc = movie(track('vide', 'hvc1'));
  await assert.rejects(prepareVideo({ name: 'a.mov', size: hevc.length, arrayBuffer: async () => hevc.buffer }), /H\.264/);
});
