// 用法：
//   node build.mjs           產生 dist/
//   node build.mjs --serve   產生後在 http://localhost:4173 預覽，存檔自動重建
import { cp, mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { watch } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('.', import.meta.url));
const dist = join(root, 'dist');
const env = process.env;

const git = (...args) => {
  try { return execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); }
  catch { return ''; }
};

function repoInfo() {
  const slug = env.GITHUB_REPOSITORY || git('remote', 'get-url', 'origin').match(/github\.com[:/](.+?)(?:\.git)?$/)?.[1] || '';
  const [owner = '', repo = ''] = slug.split('/');
  return {
    owner,
    repo,
    branch: env.GITHUB_REF_NAME || git('branch', '--show-current') || 'main',
    commit: env.GITHUB_SHA || git('rev-parse', 'HEAD'),
    api: env.GITHUB_API_URL || 'https://api.github.com',
  };
}

// 編輯頁的位置不寫在公開的檔案裡：部署時來自 Actions secret，在自己電腦上固定用 local
function editPath() {
  if (env.EDIT_DIR && !/^[\w-]+$/.test(env.EDIT_DIR)) throw new Error('EDIT_DIR 只能用英文、數字、- 和 _');
  if (!env.EDIT_DIR && env.GITHUB_ACTIONS) throw new Error('缺少 Actions secret：EDIT_DIR');
  return `${env.EDIT_DIR || 'local'}/edit`;
}

function siteUrl({ owner, repo }) {
  if (env.SITE_URL) return env.SITE_URL.replace(/\/*$/, '/');
  if (!owner) return '/';
  const host = `${owner.toLowerCase()}.github.io`;
  return repo.toLowerCase() === host ? `https://${host}/` : `https://${host}/${repo}/`;
}

export async function build() {
  // 每次重新載入，預覽伺服器才會吃到 render.js 的修改
  const { FONT_URL, normalize, renderDocument } = await import(`./src/render.js?t=${Date.now()}`);
  const data = normalize(JSON.parse(await readFile(join(root, 'content/site.json'), 'utf8')));
  const info = repoInfo();
  const url = siteUrl(info);
  const editor = join(dist, editPath());

  await rm(dist, { recursive: true, force: true });
  await mkdir(join(dist, 'assets'), { recursive: true });
  await writeFile(join(dist, 'index.html'), renderDocument(data, { root: './', siteUrl: url, version: info.commit, media: (p) => p }));
  for (const file of ['site.css', 'site.js', 'render.js', 'icon.png']) await cp(join(root, 'src', file), join(dist, 'assets', file));
  await cp(join(root, 'content'), join(dist, 'content'), { recursive: true, filter: (p) => !p.endsWith('.gitkeep') });
  await cp(join(root, 'src/edit'), editor, { recursive: true });
  for (const file of ['index.html', 'preview.html']) {
    const path = join(editor, file);
    const page = await readFile(path, 'utf8');
    await writeFile(path, page.replaceAll('{{API}}', info.api).replaceAll('{{FONTS}}', FONT_URL.replaceAll('&', '&amp;')));
  }

  await writeFile(join(dist, 'build.json'), JSON.stringify({ ...info, siteUrl: url }, null, 2));
  await writeFile(join(dist, '.nojekyll'), '');
  await writeFile(join(dist, '404.html'), `<!doctype html><html lang="zh-Hant-TW"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>找不到這一頁</title><link rel="icon" href="${url}assets/icon.png"><link rel="stylesheet" href="${url}assets/site.css"><main class="end" style="min-height:100svh;align-content:center"><h1 style="font:600 2.25rem/1.4 var(--serif)">這一頁已經移走了</h1><a class="mail" href="${url}">回到首頁</a></main></html>`);
  if (data.settings.searchable) {
    await writeFile(join(dist, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${url}</loc></url></urlset>`);
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg', '.png': 'image/png', '.gif': 'image/gif', '.mp4': 'video/mp4', '.xml': 'application/xml',
};

function serve(port) {
  createServer(async (req, res) => {
    try {
      let path = resolve(dist, `.${decodeURIComponent(new URL(req.url, 'http://x').pathname)}`);
      if (path !== dist && !path.startsWith(dist + sep)) throw new Error('outside');
      if ((await stat(path)).isDirectory()) {
        if (!req.url.split('?')[0].endsWith('/')) { res.writeHead(301, { location: `${req.url}/` }).end(); return; }
        path = join(path, 'index.html');
      }
      const body = await readFile(path);
      const head = { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-store', 'accept-ranges': 'bytes' };
      // 影片需要分段讀取才能循環與拖曳
      const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '') || [];
      if (from !== undefined && Number(from) < body.length) {
        const part = body.subarray(Number(from), to ? Number(to) + 1 : undefined);
        res.writeHead(206, { ...head, 'content-range': `bytes ${from}-${Number(from) + part.length - 1}/${body.length}` }).end(part);
      } else res.writeHead(200, head).end(body);
    } catch {
      res.writeHead(404, { 'content-type': TYPES['.html'] }).end(await readFile(join(dist, '404.html')).catch(() => 'Not found'));
    }
  }).listen(port, '127.0.0.1', () => console.log(`預覽：http://localhost:${port}/　編輯：http://localhost:${port}/${editPath()}/`));

  let timer;
  const again = () => {
    clearTimeout(timer);
    timer = setTimeout(() => build().then(() => console.log('已重建'), (e) => console.error(`重建失敗：${e.message}`)), 150);
  };
  for (const dir of ['content', 'src']) watch(join(root, dir), { recursive: true }, again);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await build();
  console.log('已產生網站到 dist/');
  if (process.argv.includes('--serve')) serve(Number(env.PORT) || 4173);
}
