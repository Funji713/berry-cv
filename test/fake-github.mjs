// 記憶體內的 GitHub：只實作編輯頁會用到的端點，並模仿真實的錯誤情況
import { createHash, randomUUID } from 'node:crypto';

const sha = (value) => createHash('sha1').update(value).digest('hex');

export function fakeGitHub({ token = 'test-token', files = {}, push = true } = {}) {
  const blobs = new Map();
  const trees = new Map();
  const commits = new Map();
  const addBlob = (bytes) => { const id = sha(bytes); blobs.set(id, Buffer.from(bytes)); return id; };
  const addTree = (map) => { const id = sha(JSON.stringify([...map])); trees.set(id, map); return id; };
  const addCommit = (data) => { const id = sha(randomUUID()); commits.set(id, data); return id; };
  let head = addCommit({ tree: addTree(new Map(Object.entries(files).map(([p, t]) => [p, addBlob(t)]))), parents: [] });

  const gh = {
    get head() { return head; },
    commit: () => commits.get(head),
    files: () => trees.get(commits.get(head).tree),
    read: (path) => blobs.get(gh.files().get(path)),
    // 模擬另一台電腦先發布
    push(path, text) {
      const map = new Map(gh.files()).set(path, addBlob(text));
      head = addCommit({ tree: addTree(map), parents: [head], message: 'other' });
    },
    requests: [],
    conclusion: null, // 部署流程的結果
    handle(method, path, body, auth) {
      gh.requests.push(`${method} ${path}`);
      if (auth !== `Bearer ${token}`) return [401, { message: 'Bad credentials' }];
      const [route, query = ''] = path.split('?');
      if (route === '/user') return [200, { login: 'tester', id: 7 }];
      const at = route.replace('/repos/o/r', '');
      if (at === route) return [404, {}];
      if (at === '') return [200, { permissions: { push } }];
      if (method === 'GET' && at === '/git/ref/heads/main') return [200, { object: { sha: head } }];
      if (method === 'GET' && at.startsWith('/git/commits/')) return [200, { tree: { sha: commits.get(at.slice(13)).tree } }];
      if (method === 'GET' && at.startsWith('/git/trees/')) return [200, { tree: [...trees.get(at.slice(11)).keys()].map((p) => ({ path: p })) }];
      if (method === 'GET' && at.startsWith('/contents/')) {
        const ref = new URLSearchParams(query).get('ref');
        const id = trees.get(commits.get(ref === 'main' ? head : ref).tree).get(at.slice(10));
        return id ? [200, { sha: id, content: blobs.get(id).toString('base64').replace(/.{60}/g, '$&\n') }] : [404, {}];
      }
      if (method === 'GET' && at === '/actions/runs') return [200, { workflow_runs: [{ conclusion: gh.conclusion }] }];
      if (!push) return [403, { message: 'Resource not accessible by personal access token' }];
      if (method === 'POST' && at === '/git/blobs') return [201, { sha: addBlob(Buffer.from(body.content, body.encoding)) }];
      if (method === 'POST' && at === '/git/trees') {
        const map = new Map(trees.get(body.base_tree));
        for (const e of body.tree) {
          if (e.sha === null) { if (!map.delete(e.path)) return [422, { message: 'tree.sha invalid' }]; }
          else map.set(e.path, e.content === undefined ? e.sha : addBlob(e.content));
        }
        return [201, { sha: addTree(map) }];
      }
      if (method === 'POST' && at === '/git/commits') return [201, { sha: addCommit(body) }];
      if (method === 'PATCH' && at === '/git/refs/heads/main') {
        if (commits.get(body.sha).parents[0] !== head) return [422, { message: 'Update is not a fast forward' }];
        head = body.sha;
        return [200, {}];
      }
      return [404, {}];
    },
    fetch: async (url, { method, headers, body }) => {
      const [status, json] = gh.handle(method, url.replace('https://api.test', ''), body && JSON.parse(body), headers.authorization);
      return new Response(JSON.stringify(json), { status });
    },
  };
  return gh;
}
