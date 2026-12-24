import { encode, mediaPath } from './images.js';

export const MAX_VIDEO = 25 * 1024 * 1024;
const MAX_POSTER = 1280;

/* ---------- MP4 內容 ---------- */

function* boxes(view, from, to) {
  for (let at = from; at + 8 <= to;) {
    let size = view.getUint32(at);
    let head = 8;
    if (size === 1 && at + 16 <= to) { size = Number(view.getBigUint64(at + 8)); head = 16; }
    if (size === 0) size = to - at;
    if (size < head || at + size > to) return;
    const type = String.fromCharCode(...new Uint8Array(view.buffer, view.byteOffset + at + 4, 4));
    yield { type, at, body: at + head, end: at + size };
    at += size;
  }
}
const child = (view, parent, ...path) => path.reduce((box, type) =>
  box && [...boxes(view, box.body, box.end)].find((b) => b.type === type), parent);

// 手機直出的影片會帶拍攝地點與機型。原地清成空白區塊，影音資料的位置不變，不必重新編碼。
// 回傳影音編碼名稱，例如 ['avc1', 'mp4a']；不是 MP4 或 MOV 則回傳空陣列。
export function cleanMp4(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const blank = (box) => {
    bytes.set([0x66, 0x72, 0x65, 0x65], box.at + 4); // 'free'
    bytes.fill(0, box.body, box.end);
  };
  const codecs = [];
  for (const box of [...boxes(view, 0, bytes.length)]) {
    if (['uuid', 'udta', 'meta'].includes(box.type)) blank(box);
    if (box.type !== 'moov') continue;
    for (const inner of [...boxes(view, box.body, box.end)]) {
      if (['uuid', 'udta', 'meta'].includes(inner.type)) blank(inner);
      if (inner.type !== 'trak') continue;
      for (const part of [...boxes(view, inner.body, inner.end)]) if (['udta', 'meta'].includes(part.type)) blank(part);
      const handler = child(view, inner, 'mdia', 'hdlr');
      const table = child(view, inner, 'mdia', 'minf', 'stbl', 'stsd');
      if (!handler || !table) continue;
      const kind = String.fromCharCode(...bytes.subarray(handler.body + 8, handler.body + 12));
      const [first] = boxes(view, table.body + 8, table.end);
      if (first && (kind === 'vide' || kind === 'soun')) codecs.push(first.type);
    }
  }
  return codecs;
}

const PLAYABLE = ['avc1', 'avc3', 'mp4a', '.mp3'];
export const playsEverywhere = (codecs) => codecs.some((c) => c.startsWith('avc')) && codecs.every((c) => PLAYABLE.includes(c));

/* ---------- 封面 ---------- */

const until = (video, type, act) => new Promise((ok, no) => {
  const timer = setTimeout(() => no(new Error('timeout')), 15000);
  const done = (fn) => (event) => { clearTimeout(timer); fn(event); };
  video.addEventListener(type, done(ok), { once: true });
  video.addEventListener('error', done(() => no(new Error('decode'))), { once: true });
  act();
});

async function capture(url) {
  const video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' });
  try {
    // iOS 要播放過才會提供畫面
    await until(video, 'loadeddata', () => { video.src = url; video.play().catch(() => {}); });
    video.pause();
    // 開頭常是黑畫面，取第一秒附近
    await until(video, 'seeked', () => { video.currentTime = Math.min(1, video.duration / 4 || 0) + 0.01; });
    const { videoWidth: w, videoHeight: h } = video;
    if (!w || !h) throw new Error('size');
    const scale = Math.min(1, MAX_POSTER / Math.max(w, h));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.round(w * scale), height: Math.round(h * scale) });
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    return { w, h, poster: await encode(canvas) };
  } finally {
    video.removeAttribute('src');
    video.load();
  }
}

export async function prepareVideo(file) {
  if (file.size > MAX_VIDEO) {
    throw new Error(`「${file.name}」有 ${Math.ceil(file.size / 1024 / 1024)} MB，上限是 25 MB。請降低解析度或位元率再匯出。`);
  }
  const wrong = new Error(`「${file.name}」在部分瀏覽器無法播放，請匯出成 MP4（H.264）再上傳。`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!playsEverywhere(cleanMp4(bytes))) throw wrong;
  const blob = new Blob([bytes], { type: 'video/mp4' });
  const url = URL.createObjectURL(blob);
  try {
    const { w, h, poster } = await capture(url);
    if (!poster) throw wrong;
    return { path: mediaPath('video/mp4'), blob, w, h, poster: { path: mediaPath(poster.type), blob: poster } };
  } catch { throw wrong; } finally { URL.revokeObjectURL(url); }
}
