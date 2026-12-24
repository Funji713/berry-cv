// 草稿存在瀏覽器的 IndexedDB，圖片以 Blob 原樣保存，關掉分頁也不會遺失。
const open = () => new Promise((ok, no) => {
  const request = indexedDB.open('cv-editor', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('drafts');
  request.onsuccess = () => ok(request.result);
  request.onerror = () => no(request.error);
});

async function run(mode, action) {
  const db = await open();
  try {
    return await new Promise((ok, no) => {
      const tx = db.transaction('drafts', mode);
      const request = action(tx.objectStore('drafts'));
      tx.oncomplete = () => ok(request.result);
      tx.onerror = () => no(tx.error);
      tx.onabort = () => no(tx.error);
    });
  } finally { db.close(); }
}

export const loadDraft = (key) => run('readonly', (s) => s.get(key));
export const saveDraft = (key, draft) => run('readwrite', (s) => s.put(draft, key));
export const clearDraft = (key) => run('readwrite', (s) => s.delete(key));
