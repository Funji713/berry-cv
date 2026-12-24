import { renderBody } from '../assets/render.js';
import { init } from '../assets/site.js';

let stop;
let current = '';
document.body.dataset.preview = 'again';

const send = (message) => parent.postMessage(message, location.origin);

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent || event.data?.type !== 'render') return;
  const { data, media, page, slug, section } = event.data;
  const key = page === 'work' ? `work/${slug}` : 'home';
  const y = key === current ? scrollY : 0;
  current = key;
  stop?.();
  document.body.innerHTML = renderBody(data, {
    page, slug, root: '../', edit: true, media: (path) => media[path] || `../${path}`,
  });
  stop = init(document.body);
  const target = section && document.getElementById(section);
  if (target) target.scrollIntoView();
  else scrollTo(0, y);
});

// 點預覽裡的內容，左邊就打開對應的欄位
document.addEventListener('click', (event) => {
  const spot = event.target.closest('[data-edit]');
  const link = event.target.closest('a');
  if (spot) {
    event.preventDefault();
    event.stopImmediatePropagation();
    send({ type: 'edit', path: spot.dataset.edit });
    return;
  }
  if (event.target.closest('[data-print]')) event.stopImmediatePropagation();
  if (!link) return;
  event.preventDefault();
  const hash = new URL(link.href, location.href).hash.slice(1);
  const slug = link.getAttribute('href').match(/works\/([\w-]+)\/$/)?.[1];
  if (slug) send({ type: 'open-work', slug });
  else if (document.getElementById(hash)) document.getElementById(hash).scrollIntoView();
  else send({ type: 'open-home', section: hash });
}, true);

send({ type: 'ready' });
