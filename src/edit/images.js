import { MEDIA_DIR } from './github.js';

const MAX_EDGE = 2000;
const MAX_GIF = 8 * 1024 * 1024;

const toBlob = (canvas, type, quality) => new Promise((ok) => { canvas.toBlob(ok, type, quality); });

export async function encode(canvas) {
  const blob = await toBlob(canvas, 'image/webp', 0.86);
  if (blob?.type === 'image/webp') return blob;
  // 不支援 WebP 編碼的瀏覽器會退回 PNG，改用 JPEG 避免檔案過大
  const pen = canvas.getContext('2d');
  pen.globalCompositeOperation = 'destination-over';
  pen.fillStyle = '#fff'; // JPEG 沒有透明度，先墊白底
  pen.fillRect(0, 0, canvas.width, canvas.height);
  return toBlob(canvas, 'image/jpeg', 0.88);
}

export function mediaPath(type) {
  const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'video/mp4': 'mp4' }[type];
  const month = new Date().toISOString().slice(0, 7).replace('-', '');
  return `${MEDIA_DIR}/${month}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
}

// 縮到長邊 2000px 並轉成 WebP；重新編碼同時會去掉照片裡的拍攝地點等資訊。GIF 保留原檔以免失去動畫。
export async function prepareImage(file) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') {
    throw new Error(`「${file.name}」不是可用的圖片，請選 JPG、PNG、WebP 或 GIF。`);
  }
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw new Error(`瀏覽器讀不出「${file.name}」，請先轉成 JPG 或 PNG。`); }
  const { width, height } = bitmap;
  let blob = file;
  let w = width;
  let h = height;
  if (file.type === 'image/gif') {
    bitmap.close();
    if (file.size > MAX_GIF) throw new Error(`「${file.name}」超過 8 MB，請壓小一點，或改放影片網址。`);
  } else {
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height));
    w = Math.round(width * scale);
    h = Math.round(height * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const pen = canvas.getContext('2d');
    pen.imageSmoothingQuality = 'high';
    pen.drawImage(bitmap, 0, 0, w, h);
    bitmap.close();
    blob = await encode(canvas);
    if (!blob) throw new Error(`「${file.name}」處理失敗，請換一張試試。`);
  }
  return { path: mediaPath(blob.type), blob, w, h };
}
