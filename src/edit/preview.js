import { renderBody } from '../../assets/render.js';
import { init } from '../../assets/site.js';

const send = (message) => parent.postMessage(message, location.origin);
const all = (selector) => [...document.querySelectorAll(selector)];
let stop;

function draw({ data, media, section, spot, slide }) {
  const top = scrollY;
  const rails = new Map(all('[data-rail]').map((r) => [r.closest('section').id, r.scrollLeft]));
  const films = all('.reel');
  const shown = slide ?? (Number(document.querySelector('.film')?.dataset.slide) || 0);
  stop?.();
  document.body.innerHTML = renderBody(data, { root: '../../', edit: true, media: (path) => media[path] || `../../${path}` });
  // 開場的影片沒變就沿用原本的元素，打字時畫面才不會閃
  for (const reel of all('.reel')) {
    reel.source = reel.outerHTML;
    const same = films.find((f) => f.source === reel.source);
    if (same) reel.replaceWith(same);
  }
  stop = init({ slide: shown });

  for (const rail of all('[data-rail]')) rail.scrollTo({ left: rails.get(rail.closest('section').id) || 0, behavior: 'instant' });
  scrollTo({ top, behavior: 'instant' });
  if (section) document.getElementById(section)?.scrollIntoView({ behavior: 'instant' });
  // 正在編輯的那一項不在畫面內時，捲過去
  const target = spot && document.querySelector(`[data-edit="${spot}"]`);
  if (!target) return;
  const r = target.getBoundingClientRect();
  const inside = r.top >= 0 && r.left >= 0 && r.right <= innerWidth && Math.min(r.bottom, r.top + innerHeight * 0.8) <= innerHeight;
  if (!inside) target.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
}

addEventListener('message', (event) => {
  if (event.origin !== location.origin || event.source !== parent) return;
  if (event.data?.type === 'render') draw(event.data);
  if (event.data?.type === 'hello') send({ type: 'ready' });
});

// 點預覽裡的內容，左邊就打開對應的欄位
document.addEventListener('click', (event) => {
  const spot = event.target.closest('[data-edit]');
  const link = event.target.closest('a');
  if (spot) {
    event.preventDefault();
    event.stopImmediatePropagation();
    send({ type: 'edit', path: spot.dataset.edit });
  } else if (link) {
    event.preventDefault();
    document.getElementById(link.getAttribute('href').slice(1))?.scrollIntoView();
  }
}, true);

send({ type: 'ready' });
