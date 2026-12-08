const root = document.documentElement;
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
const studio = document.querySelector('#studio');
const layer = document.querySelector('#builder-layer');
const motionButton = document.querySelector('#motion');
const activity = document.querySelector('#activity');
const hero = document.querySelector('.hero-canvas');
const progress = document.querySelector('#progress');
const navLinks = [...document.querySelectorAll('nav a')];
const work = document.querySelector('#work');
const targets = [...document.querySelectorAll('[data-build]')];
const waiting = new Set();
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const ease = t => t * t * (3 - 2 * t);
const interpolate = (a, b, t) => a + (b - a) * t;
const labels = [
  ['Layout', '#a4d9fc'], ['Type', '#fbd38a'], ['Raster', '#c9acf7'],
  ['Grid', '#a8dab3'], ['Copy', '#f7a8bb'], ['Signal', '#8de1d7'],
  ['Align', '#f7b38c'], ['Trace', '#c2d0ff'], ['Logic', '#cecf88'],
  ['Style', '#dfa7ed'], ['Route', '#99cadd'], ['Check', '#e9c9a1']
];
let motion = !motionPreference.matches;
try { motion = motion && localStorage.getItem('krc-motion') !== 'off'; } catch {}
let frame = 0;
let epoch = 0;
let nextAssignment = 0;

function makeWorker([name, color], index) {
  const pen = document.createElement('div');
  pen.className = 'builder-cursor';
  pen.style.setProperty('--tool', color);
  const badge = document.createElement('span');
  badge.className = 'worker-name';
  badge.textContent = name;
  pen.append(badge);
  const box = document.createElement('div');
  box.className = 'selection';
  const caption = document.createElement('span');
  box.append(caption, document.createElement('i'));
  layer.append(box, pen);
  return {index, pen, box, caption, x: 0, y: 0, task: null, idle: 0};
}
const workers = labels.map(makeWorker);

function wake() {
  if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
}
function position(worker, x, y) {
  worker.x = x;
  worker.y = y;
  worker.pen.style.transform = 'translate3d(' + x + 'px,' + y + 'px,0)';
  worker.pen.classList.toggle('flip', x > innerWidth - 75);
}
function release(worker, complete) {
  const el = worker.task?.el;
  if (el) {
    el.style.removeProperty('clip-path');
    el.dataset.state = complete ? 'built' : 'waiting';
    if (!complete) waiting.add(el);
  }
  worker.task = null;
  worker.box.hidden = true;
  worker.pen.dataset.active = 'false';
  worker.idle = performance.now();
  worker.restX = worker.x;
  worker.restY = worker.y;
}
// Use actual wrapped glyph runs so the writing cursor follows each line on resize.
function textLines(el, rect) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const lines = [];
  const range = document.createRange();
  while (walker.nextNode()) {
    range.selectNodeContents(walker.currentNode);
    for (const part of range.getClientRects()) {
      if (!part.width || !part.height) continue;
      const row = {x: part.left - rect.left, y: part.top - rect.top,
        right: part.right - rect.left, bottom: part.bottom - rect.top};
      const last = lines.at(-1);
      if (last && Math.abs(last.bottom - row.bottom) < 4) {
        last.right = Math.max(last.right, row.right);
        last.y = Math.min(last.y, row.y);
      } else lines.push(row);
    }
  }
  return lines;
}
function bounds(el) {
  const rect = el.getBoundingClientRect();
  let left = rect.left, top = rect.top, right = rect.right, bottom = rect.bottom;
  if (el.dataset.build === 'image') {
    const photo = el.firstElementChild.getBoundingClientRect();
    left = photo.left + photo.width * .316;
    top = photo.top + photo.height * .031;
    right = Math.min(rect.right, photo.left + photo.width * .666);
    bottom = Math.min(rect.bottom, photo.bottom, hero.getBoundingClientRect().bottom);
  }
  return {left, top, width: right - left, height: bottom - top, rect};
}
function visible(b) {
  const topEdge = b.rect.top < 72 && b.rect.bottom <= 73 ? 0 : Math.min(72, b.height * .3);
  return b.width > 0 && b.height > 0 && b.left < innerWidth && b.left + b.width > 0 &&
    b.top < innerHeight - 8 && b.top + b.height > topEdge + 2;
}
function startTask(worker, el, b, now) {
  waiting.delete(el);
  el.dataset.state = 'building';
  el.style.clipPath = 'inset(0 100% 100% 0)';
  const kind = el.dataset.build;
  const drawDuration = {image: 1350, stretch: 660};
  const lines = kind === 'type' ? textLines(el, b.rect) : [];
  const length = lines.reduce((sum, line) => sum + line.right - line.x, 0);
  const distance = Math.hypot(worker.x - b.left, worker.y - b.top);
  worker.task = {el, kind, lines, length, start: now, fromX: worker.x, fromY: worker.y,
    travel: clamp(240 + distance * .25, 300, 610),
    draw: drawDuration[kind] ?? 360,
    fill: kind === 'type' ? clamp(430 + length * .65, 530, 1450) : 440};
  worker.pen.dataset.active = 'true';
  worker.pen.style.opacity = '1';
  worker.caption.textContent = el.dataset.label + '  ' + Math.round(b.width) + ' × ' + Math.round(b.height);
  worker.worked = true;
  worker.box.style.opacity = '';
}
function assign(now, crew) {
  const free = crew.filter(worker => !worker.task);
  if (!free.length) return;
  const ready = [];
  for (const el of waiting) {
    if (el.matches('details:not([open]) p')) continue;
    const b = bounds(el);
    if (!visible(b)) continue;
    const firstPass = el.closest('header') || ['Name', 'Display type', 'Portrait'].includes(el.dataset.label);
    if (!firstPass && now - epoch < 1330 && !location.hash.replace('#home','')) continue;
    ready.push({el, b, order: firstPass ? -2000 : b.top});
  }
  ready.sort((a,b) => a.order - b.order);
  free.forEach((worker, i) => { if (ready[i]) startTask(worker, ready[i].el, ready[i].b, now); });
}
function selection(worker, b, amount) {
  worker.box.hidden = false;
  worker.box.style.transform = 'translate3d(' + b.left + 'px,' + b.top + 'px,0)';
  worker.box.style.width = Math.max(1, b.width * amount) + 'px';
  worker.box.style.height = Math.max(1, b.height * amount) + 'px';
}
function rectReveal(el, b, width, height) {
  const r = b.rect;
  el.style.clipPath = 'inset(' + (b.top-r.top-2) + 'px ' +
    (r.right-b.left-b.width*width-2) + 'px ' +
    (r.bottom-b.top-b.height*height-2) + 'px ' + (b.left-r.left-2) + 'px)';
}
function writeLine(worker, b, fraction) {
  const {lines, length, el} = worker.task;
  let distance = length * fraction;
  let row = lines[0];
  for (const candidate of lines) {
    row = candidate;
    if (distance <= row.right - row.x || row === lines.at(-1)) break;
    distance -= row.right - row.x;
  }
  const x = Math.min(row.right, row.x + distance);
  // The step in the clip follows the typesetter, including wrapped paragraphs.
  const y = Math.max(0, row.y);
  el.style.clipPath = 'polygon(-2% -10%,102% -10%,102% ' + y + 'px,' +
    x + 'px ' + y + 'px,' + x + 'px ' + row.bottom + 'px,-2% ' + row.bottom + 'px)';
  position(worker, b.rect.left+x, b.rect.top+(row.bottom+row.y)/2);
}
function advance(worker, now, b) {
  const job = worker.task;
  if (!visible(b)) { release(worker, false); return; }
  const elapsed = now - job.start;
  if (elapsed < job.travel) {
    const p = ease(elapsed/job.travel);
    const lift = Math.sin(p*Math.PI)*Math.min(55, Math.abs(job.fromX-b.left)*.13);
    position(worker, interpolate(job.fromX,b.left,p), interpolate(job.fromY,b.top,p)-lift);
    return;
  }
  const local = elapsed-job.travel;
  const draw = ease(clamp(local/job.draw));
  selection(worker, b, draw);
  if (local < job.draw) {
    position(worker, b.left + b.width*draw, b.top + b.height*draw);
    if (job.kind !== 'type') rectReveal(job.el,b,draw,draw);
    return;
  }
  const fill = clamp((local-job.draw)/job.fill);
  if (job.lines.length) {
    // Move back to the insertion point before advancing through real text.
    if (fill < .17) {
      const line = job.lines[0];
      const t = ease(fill/.17);
      position(worker, interpolate(b.left+b.width,b.rect.left+line.x,t),
        interpolate(b.top+b.height,b.rect.top+(line.y+line.bottom)/2,t));
    } else writeLine(worker,b,(fill-.17)/.83);
  } else {
    rectReveal(job.el,b,1,1);
    position(worker,b.left+b.width,b.top+b.height);
  }
  worker.box.style.opacity = String(1-clamp((fill-.8)/.2));
  if (fill >= 1) { release(worker,true); worker.box.style.opacity = ''; }
}
function updatePage() {
  const distance = Math.max(root.scrollHeight-innerHeight,1);
  progress.style.transform = 'scaleX('+clamp(scrollY/distance)+')';
  const depth = motion ? Math.min(scrollY,hero.offsetHeight) : 0;
  hero.style.setProperty('--back',depth*.24+'px');
  hero.style.setProperty('--front',depth*.08+'px');
  let current = navLinks[0];
  for (const link of navLinks) {
    if (document.querySelector(link.hash).getBoundingClientRect().top < innerHeight*.42) current = link;
  }
  if (scrollY >= distance-3) current = navLinks.at(-1);
  navLinks.forEach(link => {
    if (link === current) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  });
}
let scrollChanged = true;
function paint(now) {
  frame = 0;
  if (scrollChanged) { updatePage(); scrollChanged = false; }
  if (!motion) return;
  const crew = workers.slice(0,innerWidth < 650 ? 5 : workers.length);
  if (now >= nextAssignment) {
    assign(now,crew);
    nextAssignment = now+80;
  }
  let animating = false;
  const measurements = crew.map(worker => worker.task && bounds(worker.task.el));
  for (const worker of crew) {
    if (worker.task) { advance(worker,now,measurements[worker.index]); animating=true; continue; }
    const idle = now-worker.idle;
    const resting = worker.worked && worker.index < (innerWidth < 650 ? 1 : 3);
    if (resting) {
      const t = ease(clamp((idle-260)/730));
      const slots = innerWidth < 650 ? [[.81,.18]] : [[.43,.46],[.82,.38],[.72,.83]];
      const [x,y] = slots[worker.index];
      position(worker,interpolate(worker.restX,innerWidth*x,t),interpolate(worker.restY,innerHeight*y,t));
    }
    worker.pen.style.opacity = resting ? '.84' : idle < 250 ? '.8' : '0';
    if (idle < 1050) animating=true;
  }
  const active = crew.filter(w=>w.task).length;
  const status = active ? active+' building' : 'Build studio';
  if (activity.textContent !== status) activity.textContent = status;
  if (animating || now-epoch<1750) wake();
}
function buildAgain(goHome) {
  epoch = performance.now();
  nextAssignment = epoch + 190;
  if (goHome) {
    history.replaceState(null,'',location.pathname+location.search+'#home');
    window.scrollTo({top:0,behavior:'instant'});
  }
  waiting.clear();
  workers.forEach(worker=>{
    release(worker,true);
    worker.box.style.opacity='';
    worker.worked=false;
    worker.pen.style.opacity='0';
    position(worker,innerWidth*(.15 + ((worker.index*37)%73)/100),innerHeight*(.24+((worker.index*23)%52)/100));
  });
  targets.forEach(el=>{
    el.style.removeProperty('clip-path');
    el.dataset.state = motion ? 'waiting' : 'built';
    if (motion) waiting.add(el);
  });
  root.classList.toggle('assembling',motion);
  root.classList.toggle('quiet',!motion);
  motionButton.textContent = motion ? 'Motion on' : 'Motion off';
  motionButton.setAttribute('aria-pressed',String(motion));
  if (!motion) activity.textContent='Build studio';
  scrollChanged=true;
  wake();
}
function rememberMotion() {
  try { localStorage.setItem('krc-motion', motion ? 'on' : 'off'); } catch {}
}
motionButton.addEventListener('click',()=>{
  motion=!motion; rememberMotion(); buildAgain(false);
});
document.querySelector('#replay').addEventListener('click',()=>{
  motion=true; rememberMotion(); buildAgain(true);
});
motionPreference.addEventListener('change',()=>{motion=!motionPreference.matches;buildAgain(false);});
const portfolioUrl = location.pathname + location.search;
for (const link of document.querySelectorAll('a[href="#work"]')) {
  link.addEventListener('click', event => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash) history.pushState(history.state, '', portfolioUrl);
    work.focus({preventScroll: true});
    work.scrollIntoView();
  });
}
window.addEventListener('pageshow', () => {
  if (location.hash !== '#work') return;
  history.replaceState(history.state, '', portfolioUrl);
  work.scrollIntoView({behavior: 'instant'});
}, {once: true});
document.addEventListener('focusin',event=>{
  const el=event.target.closest('[data-build]');
  if (!el || el.dataset.state==='built') return;
  const worker=workers.find(w=>w.task?.el===el);
  if (worker) release(worker,true);
  waiting.delete(el);
  el.dataset.state='built';
});
function refresh(){scrollChanged=true;nextAssignment=0;wake();}
addEventListener('scroll',refresh,{passive:true});
addEventListener('resize',()=>{
  workers.forEach(w=>{if(w.task)release(w,false);w.pen.style.opacity='0';});
  refresh();
});
document.addEventListener('toggle',refresh,true);
document.addEventListener('visibilitychange',refresh);
document.fonts.ready.then(refresh);
studio.hidden=false;
buildAgain(false);
clearTimeout(window.assemblyFallback);
