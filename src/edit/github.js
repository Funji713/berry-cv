// 把一次編輯寫成單一 commit。只用到 repo 的 Contents 讀寫權限。
export const CONTENT_PATH = 'content/site.json';
export const MEDIA_DIR = 'content/media';

export class PublishError extends Error {
  constructor(kind, message) { super(message); this.kind = kind; }
}

const toBase64 = (bytes) => {
  let out = '';
  for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(out);
};
const fromBase64 = (text) =>
  new TextDecoder().decode(Uint8Array.from(atob(text.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

// 只比內容，不受換行或縮排影響
export const sameContent = (a, b) => {
  try { return JSON.stringify(JSON.parse(a)) === JSON.stringify(JSON.parse(b)); } catch { return a === b; }
};

export function createClient({ api, owner, repo, branch, token, fetch = (...args) => globalThis.fetch(...args) }) {
  const base = `${api}/repos/${owner}/${repo}`;

  async function call(method, url, body) {
    let response;
    try {
      response = await fetch(url, {
        method,
        cache: 'no-store',
        headers: {
          accept: 'application/vnd.github+json',
          'x-github-api-version': '2022-11-28',
          authorization: `Bearer ${token}`,
          ...(body && { 'content-type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
      });
    } catch {
      throw new PublishError('network', '連不上 GitHub，請檢查網路後再試一次。草稿還在。');
    }
    if (response.ok) return response.json();
    const { status } = response;
    if (status === 401) throw new PublishError('auth', '權杖無效或已過期，請重新產生一組。');
    if (status === 429 || (status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
      throw new PublishError('limit', 'GitHub 暫時限制了請求次數，請過幾分鐘再試。草稿還在。');
    }
    if (status === 403) throw new PublishError('access', `權杖沒有寫入 ${repo} 的權限，請確認 Contents 設為 Read and write。`);
    if (status === 404) throw new PublishError('access', `權杖看不到 ${owner}/${repo}，請確認建立時有勾選這個 repository。`);
    if (status === 409 || status === 422) throw new PublishError('conflict', '發布期間 GitHub 上的內容被更新了。');
    throw new PublishError('server', `GitHub 回應錯誤（${status}），請稍後再試。草稿還在。`);
  }

  const readContent = async (ref) => {
    const file = await call('GET', `${base}/contents/${CONTENT_PATH}?ref=${encodeURIComponent(ref)}`);
    return fromBase64(file.content);
  };

  return {
    async check() {
      const user = await call('GET', `${api}/user`);
      const info = await call('GET', base);
      if (info.permissions && !info.permissions.push) {
        throw new PublishError('access', `這個帳號沒有 ${owner}/${repo} 的寫入權限。`);
      }
      return { login: user.login, id: user.id };
    },

    load: () => readContent(branch),

    // media: Map<path, Blob>；remove: 這次不再使用的圖片路徑
    async publish({ text, baseText, media = new Map(), remove = [], message, author, force = false, onStep = () => {} }) {
      const ref = await call('GET', `${base}/git/ref/heads/${branch}`);
      const parent = ref.object.sha;
      const commit = await call('GET', `${base}/git/commits/${parent}`);
      if (!force && !sameContent(await readContent(parent), baseText)) {
        throw new PublishError('conflict', 'GitHub 上有比你的草稿更新的版本。');
      }

      const blob = async (bytes) => (await call('POST', `${base}/git/blobs`, { content: toBase64(bytes), encoding: 'base64' })).sha;
      const entry = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });
      const tree = [];
      let done = 0;
      for (const [path, file] of media) {
        onStep({ step: 'images', done, total: media.size });
        tree.push(entry(path, await blob(new Uint8Array(await file.arrayBuffer()))));
        done += 1;
      }
      onStep({ step: 'commit' });
      tree.push(entry(CONTENT_PATH, await blob(new TextEncoder().encode(text))));
      if (remove.length) {
        // 對不存在的檔案送出刪除會讓整個 tree 失敗，先確認它們還在
        const listing = await call('GET', `${base}/git/trees/${commit.tree.sha}?recursive=1`);
        const present = new Set(listing.tree.map((t) => t.path));
        for (const path of remove) if (present.has(path) && path.startsWith(`${MEDIA_DIR}/`)) tree.push(entry(path, null));
      }

      const nextTree = await call('POST', `${base}/git/trees`, { base_tree: commit.tree.sha, tree });
      const next = await call('POST', `${base}/git/commits`, {
        message, tree: nextTree.sha, parents: [parent], ...(author && { author }),
      });
      await call('PATCH', `${base}/git/refs/heads/${branch}`, { sha: next.sha, force: false });
      return next.sha;
    },
  };
}
