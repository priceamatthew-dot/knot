/* knot boards: bright, Pinterest-style places to keep the Shorts you love. */
(() => {
const K = window.K;
if (!K) return;
const {S, $, esc, api, toast} = K;
const COLORS = () => S.boardColors || ['#ff4d5e', '#ff8a3d', '#ffc94a', '#d8bfd8', '#9a6aa8', '#5ec8c0'];
const thumb = id => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
const X = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const B = {list: [], cur: null, items: [], order: [], pos: 0, paused: false, newColor: null, anchor: null};

document.head.insertAdjacentHTML('beforeend', `<style>
.sw{width:16px;height:16px;border-radius:50%;flex:none;box-shadow:0 0 0 2px #0004}
.kb .cnt{font-size:12px;color:var(--mute)}
.sws{display:flex;gap:8px;margin-top:10px;flex-wrap:wrap}
.swb{width:28px;height:28px;border-radius:50%;box-shadow:inset 0 0 0 2px #0003;transition:transform .2s,box-shadow .2s}
.swb.on{box-shadow:0 0 0 3px var(--bg2),0 0 0 5px var(--ink);transform:scale(1.08)}
.bview{position:fixed;inset:0;z-index:28;overflow-y:auto;overscroll-behavior:contain;
  background:radial-gradient(90% 60% at 85% -10%,#9a6aa855,#0000 70%),radial-gradient(80% 60% at 0% 110%,#ff4d5e38,#0000 70%),#110c13ee;
  backdrop-filter:blur(20px);opacity:0;transform:translateY(28px);transition:opacity .35s,transform .5s cubic-bezier(.2,.8,.2,1)}
.bview.on{opacity:1;transform:none}
.bwrap{max-width:1240px;margin:0 auto;padding:max(22px,env(safe-area-inset-top)) max(4vw,16px) 70px}
.bhead{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;margin:8px 0 28px;flex-wrap:wrap}
.bhead h1,.bt h1{font:900 clamp(38px,6vw,58px)/1 Archivo,sans-serif;letter-spacing:-.03em}
.bhead h1{background:var(--sun);-webkit-background-clip:text;background-clip:text;color:transparent;padding-bottom:4px}
.bhead p,.bt p{color:var(--mute);margin:6px 0 0}
.bacts{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(230px,100%),1fr));gap:22px}
.btile{position:relative;height:320px;border-radius:28px;overflow:hidden;text-align:left;padding:18px 20px;display:flex;flex-direction:column;justify-content:flex-end;color:var(--ink);
  background:radial-gradient(120% 80% at 50% 0%,color-mix(in srgb,var(--c) 72%,transparent),transparent 75%),linear-gradient(165deg,color-mix(in srgb,var(--c) 24%,#1b1420),#1b1420 72%);
  box-shadow:0 18px 50px #0007,inset 0 0 0 1px #ffffff16;animation:floaty 7s ease-in-out infinite;animation-delay:var(--d);
  transition:transform .4s cubic-bezier(.2,.8,.2,1),box-shadow .4s}
.btile:hover,.btile:focus-visible{transform:translateY(-8px) rotate(-.6deg);box-shadow:0 30px 70px #000a,0 0 0 2px var(--c)}
@keyframes floaty{0%,100%{translate:0 0}50%{translate:0 -7px}}
.fan{position:absolute;left:0;right:0;top:24px;height:200px;pointer-events:none}
.fan img{position:absolute;left:50%;top:0;width:100px;aspect-ratio:9/16;object-fit:cover;border-radius:14px;box-shadow:0 14px 30px #0009;
  outline:2px solid #ffffff26;outline-offset:-2px;transition:transform .5s cubic-bezier(.2,.8,.2,1)}
.fan .f0{transform:translateX(-50%) translateX(-60px) translateY(16px) rotate(-12deg)}
.fan .f1{transform:translateX(-50%);z-index:2}
.fan .f2{transform:translateX(-50%) translateX(60px) translateY(16px) rotate(12deg)}
.btile:hover .f0{transform:translateX(-50%) translateX(-80px) translateY(8px) rotate(-18deg)}
.btile:hover .f1{transform:translateX(-50%) translateY(-10px) scale(1.05)}
.btile:hover .f2{transform:translateX(-50%) translateX(80px) translateY(8px) rotate(18deg)}
.fan img.empty{object-fit:contain;outline:0;box-shadow:none;width:170px;aspect-ratio:2/1;top:56px;opacity:.8}
.bname{position:relative;font:800 25px/1.1 Archivo,sans-serif;letter-spacing:-.01em}
.bcount{position:relative;color:#ece2ee;font-size:13px;margin-top:4px}
.btile.add{background:none;box-shadow:inset 0 0 0 2px var(--line);animation:none;justify-content:center;align-items:center;text-align:center}
.btile.add:hover{box-shadow:inset 0 0 0 2px var(--thistle)}
.btile.add .plus{font:300 70px/1 Archivo,sans-serif;color:var(--thistle)}
.bband{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:14px 18px;align-items:center;padding:22px 24px;border-radius:30px;margin:6px 0 26px;overflow:hidden;
  background:linear-gradient(120deg,color-mix(in srgb,var(--c) 62%,transparent),color-mix(in srgb,var(--c) 14%,transparent) 62%,transparent);box-shadow:inset 0 0 0 1px #ffffff1a}
.bband::after{content:"";position:absolute;width:360px;height:360px;right:-90px;top:-170px;border-radius:50%;background:var(--c);filter:blur(80px);opacity:.38;
  animation:drift1 18s ease-in-out infinite alternate;pointer-events:none}
.bband>*{position:relative;z-index:1}
.bband .sws{grid-column:1/-1;margin:0}
@media(max-width:760px){.bband{grid-template-columns:minmax(0,1fr)}}
.masonry{columns:5 190px;column-gap:16px}
.pin{position:relative;break-inside:avoid;margin:0 0 16px;border-radius:20px;overflow:hidden;cursor:pointer;background:var(--bg3);box-shadow:0 10px 30px #0006;
  animation:pinIn .55s cubic-bezier(.2,.8,.2,1) both;animation-delay:calc(var(--k) * 35ms);transition:transform .3s cubic-bezier(.2,.8,.2,1),box-shadow .3s}
.pin img{display:block;width:100%;aspect-ratio:var(--ar);object-fit:cover;transform:scale(1.14);transition:transform .7s cubic-bezier(.2,.8,.2,1)}
.pin:hover,.pin:focus-visible{transform:translateY(-6px) rotate(.4deg);box-shadow:0 20px 46px #000a,0 0 0 2px var(--c)}
.pin:hover img{transform:scale(1.22)}
.pin .pt{position:absolute;left:0;right:0;bottom:0;padding:44px 12px 28px;font-size:13px;font-weight:600;line-height:1.35;background:linear-gradient(#0000,#000d);
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pin .pw{position:absolute;left:12px;right:12px;bottom:9px;font-size:11px;color:#d5cad8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pin .play{position:absolute;left:50%;top:42%;width:54px;height:54px;margin:-27px;border-radius:50%;background:#000a;display:grid;place-items:center;opacity:0;transform:scale(.7);transition:.3s}
.pin .play svg{width:22px;height:22px;margin-left:3px}
.pin:hover .play{opacity:1;transform:none}
.unpin{position:absolute;top:8px;right:8px;width:32px;height:32px;border-radius:50%;background:#000b;color:#fff;font-size:19px;line-height:1;opacity:0;transition:opacity .2s;z-index:2}
.pin:hover .unpin,.unpin:focus-visible{opacity:1}
@media(hover:none){.unpin{opacity:.85}}
@keyframes pinIn{from{opacity:0;transform:translateY(26px) scale(.95)}}
.bempty{text-align:center;padding:60px 20px;color:var(--mute)}
.bempty img{width:190px}.bempty h2{color:var(--ink);font-size:28px;margin:8px 0}
.bform{position:fixed;inset:0;z-index:3;display:grid;place-items:center;background:#0009;animation:fadeIn .25s}
@keyframes fadeIn{from{opacity:0}}
.bform .box{width:min(420px,92vw);background:var(--bg2);border-radius:22px;padding:22px;box-shadow:0 30px 80px #000c;animation:pinIn .4s cubic-bezier(.2,.8,.2,1)}
.bform h2{font-size:24px;margin-bottom:10px}
.bplayer{position:fixed;inset:0;z-index:45;background:#000;display:grid;place-items:center;opacity:0;transition:opacity .3s;overflow:hidden}
.bplayer.on{opacity:1}
.bplayer[hidden],.bview[hidden]{display:none}
.pbg{position:absolute;inset:-10%;width:120%;height:120%;object-fit:cover;filter:blur(60px) saturate(1.6) brightness(.45);animation:ambzoom 20s ease-in-out infinite alternate}
.pframe{position:relative;height:min(84vh,calc(100vw * 16 / 9));aspect-ratio:9/16;border-radius:22px;overflow:hidden;box-shadow:0 30px 90px #000c;animation:pinIn .45s cubic-bezier(.2,.8,.2,1)}
.pframe iframe{width:100%;height:100%;border:0;display:block;background:#000}
.pcap{position:absolute;inset:0;cursor:pointer}
.ptop{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:12px;padding:max(14px,env(safe-area-inset-top)) 16px 14px;z-index:2}
.pname{font:800 17px Archivo,sans-serif;padding:6px 14px;border-radius:99px;background:color-mix(in srgb,var(--c) 75%,#000);color:#fff}
.pidx{flex:1;color:#ddd;font-size:14px;font-variant-numeric:tabular-nums}
.pnav{position:absolute;top:50%;width:58px;height:58px;margin-top:-29px;border-radius:50%;background:#ffffff1f;color:#fff;z-index:2;backdrop-filter:blur(8px);display:grid;place-items:center;transition:background .2s,transform .2s}
.pnav svg{width:26px;height:26px}
.pnav:hover{background:#ffffff38;transform:scale(1.06)}
.pnav.prev{left:max(16px,calc(50% - min(84vh,100vw * 16 / 9) * 9 / 32 - 92px))}
.pnav.next{right:max(16px,calc(50% - min(84vh,100vw * 16 / 9) * 9 / 32 - 92px))}
.pbot{position:absolute;left:0;right:0;bottom:0;padding:16px 16px max(16px,env(safe-area-inset-bottom));display:flex;gap:6px 14px;align-items:baseline;justify-content:center;
  flex-wrap:wrap;z-index:2;background:linear-gradient(#0000,#000b);text-align:center}
.pbot b{max-width:70ch}.pbot span{color:#cfc4d3;font-size:13px}.pbot a{color:var(--thistle);font-size:13px}
@media(max-width:640px){.pframe{height:100dvh;border-radius:0}.pnav{display:none}.ptop{background:linear-gradient(#000b,#0000)}}
</style>`);

document.body.insertAdjacentHTML('beforeend', `
<div class="pop" id="pinpop" role="dialog" aria-label="Save to a board"></div>
<section class="bview" id="bview" aria-label="Boards" hidden><div class="bwrap" id="bwrap"></div></section>
<section class="bplayer" id="bplayer" aria-label="Board player" hidden></section>`);

const loadBoards = async () => { B.list = await api('/api/boards'); };

/* ---------- save-to-board popover (from the feed) ---------- */
let pinFor = -1;
async function openPin(i, anchor) {
  pinFor = i; B.anchor = anchor;
  await loadBoards().catch(() => {});
  renderPin();
  window.knotPinOpen = true;
}
function renderPin() {
  const it = S.items[pinFor]; if (!it) return;
  it.boards = it.boards || [];
  const pop = $('#pinpop'), cols = COLORS();
  if (!B.newColor) B.newColor = cols[B.list.length % cols.length];
  pop.innerHTML = `<h3>Save to a board</h3><p>Saving also teaches your feed what you love.</p>
    <div class="kl">${B.list.map((b, n) => `<button class="kb ${it.boards.includes(b.id) ? 'on' : ''}" data-b="${b.id}">
      <span class="num">${n < 9 ? n + 1 : ''}</span><span class="sw" style="background:${esc(b.color)}"></span><span class="nm">${esc(b.name)}</span>
      <span class="cnt">${b.n}</span><span class="ck">${it.boards.includes(b.id) ? '✓' : ''}</span></button>`).join('')
      || '<p style="margin:0">No boards yet. Name your first one below.</p>'}</div>
    <form class="newk"><input class="inp" placeholder="New board, e.g. Inspo" maxlength="40" aria-label="New board name"><button class="btn" style="min-height:42px;padding:8px 14px">Save</button></form>
    <div class="sws">${cols.map(c => `<button type="button" class="swb ${c === B.newColor ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="New board color"></button>`).join('')}</div>`;
  pop.classList.add('on');
  const r = (B.anchor && document.contains(B.anchor) ? B.anchor : document.body).getBoundingClientRect();
  pop.style.left = Math.max(8, Math.min(innerWidth - 300, r.left - 302 > 0 ? r.left - 302 : r.right + 12)) + 'px';
  pop.style.top = Math.max(70, Math.min(innerHeight - pop.offsetHeight - 10, r.top - 80)) + 'px';
  if (innerWidth > 640 && !B.list.length) pop.querySelector('input').focus({preventScroll: true});
}
function closePin() { $('#pinpop').classList.remove('on'); window.knotPinOpen = false; pinFor = -1; }
async function togglePin(bid) {
  const it = S.items[pinFor]; if (!it) return;
  const on = !it.boards.includes(bid);
  it.boards = on ? [...it.boards, bid] : it.boards.filter(x => x !== bid);
  api('/api/pin', {method: 'POST', body: {item_id: it.id, board_id: bid, on}}).catch(e => toast(e.message));
  const btn = K.cardEl(pinFor)?.querySelector('.rb.pin');
  if (btn) btn.classList.toggle('on', it.boards.length > 0);
  const b = B.list.find(b => b.id === bid); if (b) b.n += on ? 1 : -1;
  if (on) toast(`Saved to ${b ? b.name : 'your board'}`, () => openBoards(bid), 'Open');
  else toast(`Removed from ${b ? b.name : 'the board'}`);
  renderPin();
}
$('#pinpop').addEventListener('click', e => {
  const kb = e.target.closest('.kb'); if (kb) return togglePin(+kb.dataset.b);
  const sw = e.target.closest('.swb');
  if (sw) { B.newColor = sw.dataset.c; $('#pinpop').querySelectorAll('.swb').forEach(x => x.classList.toggle('on', x === sw)); }
});
$('#pinpop').addEventListener('submit', async e => {
  e.preventDefault();
  const name = e.target.querySelector('input').value.trim(); if (!name) return;
  try {
    const r = await api('/api/boards', {method: 'POST', body: {name, color: B.newColor}});
    B.newColor = null; await loadBoards(); await togglePin(r.id);
  } catch (err) { toast(err.message); }
});
document.addEventListener('pointerdown', e => { if (window.knotPinOpen && !e.target.closest('#pinpop,.rb.pin')) closePin(); });

/* ---------- boards gallery ---------- */
async function openBoards(bid) {
  closePin();
  if (!window.knotBoardsOpen) { K.pauseFeed(); window.knotBoardsOpen = true; }
  const v = $('#bview'); v.hidden = false; requestAnimationFrame(() => v.classList.add('on'));
  if (bid) return openBoard(bid);
  await loadBoards().catch(e => toast(e.message));
  renderGallery();
}
function closeBoards() {
  closePlayer();
  const v = $('#bview'); v.classList.remove('on'); setTimeout(() => { if (!window.knotBoardsOpen) v.hidden = true; }, 400);
  window.knotBoardsOpen = false; K.resumeFeed();
}
function renderGallery() {
  B.cur = null;
  $('#bwrap').innerHTML = `
    <header class="bhead"><div><h1>Boards</h1><p>The Shorts worth keeping, sorted your way.</p></div>
      <div class="bacts"><button class="btn" data-new>New board</button><button class="iconbtn" data-close aria-label="Back to the feed" title="Back to the feed (Esc)">${X}</button></div></header>
    <div class="bgrid">${B.list.map((b, k) => `
      <button class="btile" data-b="${b.id}" style="--c:${esc(b.color)};--d:${(k % 6) * -1.15}s">
        <span class="fan">${b.covers.slice(0, 3).map((c, j) => `<img class="f${b.covers.length === 1 ? 1 : j}" alt="" loading="lazy" src="${esc(thumb(c.embed))}">`).join('') || '<img class="f1 empty" alt="" src="logo.svg">'}</span>
        <span class="bname">${esc(b.name)}</span><span class="bcount">${b.n} saved</span>
      </button>`).join('')}
      <button class="btile add" data-new><span class="plus">+</span><span class="bname">New board</span><span class="bcount">Inspo, recipes, tricks to learn…</span></button>
    </div>`;
  $('#bview').scrollTop = 0;
}
function boardForm(b) {
  const cols = COLORS(); let color = b?.color || cols[B.list.length % cols.length];
  $('#bwrap').insertAdjacentHTML('beforeend', `<div class="bform" id="bform"><form class="box">
    <h2>${b ? 'Rename board' : 'New board'}</h2>
    <input class="inp" maxlength="40" placeholder="e.g. Motivation, Recipes, Skate tricks" value="${esc(b?.name || '')}" aria-label="Board name">
    <div class="sws">${cols.map(c => `<button type="button" class="swb ${c === color ? 'on' : ''}" data-c="${c}" style="background:${c}" aria-label="Board color"></button>`).join('')}</div>
    <div class="row"><button class="btn">${b ? 'Save' : 'Create'}</button><button type="button" class="btn ghost" data-cancel>Cancel</button></div></form></div>`);
  const f = $('#bform'); f.querySelector('input').focus();
  f.addEventListener('click', e => {
    if (e.target === f || e.target.closest('[data-cancel]')) return f.remove();
    const sw = e.target.closest('.swb'); if (sw) { color = sw.dataset.c; f.querySelectorAll('.swb').forEach(x => x.classList.toggle('on', x === sw)); }
  });
  f.querySelector('form').onsubmit = async e => {
    e.preventDefault();
    const name = f.querySelector('input').value.trim(); if (!name) return;
    try {
      const r = await api('/api/boards', {method: 'POST', body: {id: b?.id, name, color}});
      f.remove(); await loadBoards(); openBoard(r.id);
    } catch (err) { toast(err.message); }
  };
}

/* ---------- one board: masonry of saved Shorts ---------- */
async function openBoard(bid) {
  const r = await api('/api/boards/' + bid).catch(e => { toast(e.message); return null; });
  if (!r) return;
  B.cur = r.board; B.items = r.items;
  renderBoard(); $('#bview').scrollTop = 0;
}
function renderBoard() {
  const b = B.cur, ars = ['9/16', '9/14', '9/17', '9/15', '9/13'];
  const play = '<svg viewBox="0 0 24 24" fill="#fff"><path d="M7 4l13 8-13 8z"/></svg>';
  $('#bwrap').innerHTML = `
    <header class="bband" style="--c:${esc(b.color)}">
      <button class="sm" data-back>← Boards</button>
      <div class="bt"><h1>${esc(b.name)}</h1><p>${B.items.length} saved</p></div>
      <div class="bacts">
        ${B.items.length ? '<button class="btn" data-playall>Play all</button><button class="btn ghost" data-shuffle>Shuffle</button>' : ''}
        <button class="sm" data-rename>Rename</button><button class="sm" data-del>Delete</button>
        <button class="iconbtn" data-close aria-label="Back to the feed" title="Back to the feed">${X}</button></div>
      <div class="sws">${COLORS().map(c => `<button class="swb ${c === b.color ? 'on' : ''}" data-recolor="${c}" style="background:${c}" aria-label="Board color"></button>`).join('')}</div>
    </header>
    ${B.items.length ? `<div class="masonry" style="--c:${esc(b.color)}">${B.items.map((it, k) => `
      <div class="pin" style="--k:${Math.min(k, 30)};--ar:${ars[k % ars.length]}" data-p="${k}" role="button" tabindex="0" aria-label="Play ${esc(it.title || 'this Short')}">
        <img alt="" loading="lazy" src="${esc(thumb(it.embed))}"><span class="play">${play}</span>
        <span class="pt">${esc(it.title || '')}</span>
        <span class="pw">@${esc((it.creator || '').replace(/^@/, ''))}${K.ago(it.published) ? ' · ' + K.ago(it.published) : ''}</span>
        <button class="unpin" data-unpin="${esc(it.id)}" aria-label="Remove from this board" title="Remove from board">×</button>
      </div>`).join('')}</div>`
    : `<div class="bempty"><img src="logo.svg" alt="" class="spin"><h2>Nothing saved yet</h2><p>Press <kbd>B</kbd> on any Short in your feed, or tap the bookmark, to save it here.</p></div>`}`;
}
$('#bview').addEventListener('click', async e => {
  const t = e.target;
  if (t.closest('[data-close]')) return closeBoards();
  if (t.closest('[data-new]')) return boardForm(null);
  if (t.closest('[data-back]')) { await loadBoards(); return renderGallery(); }
  const tile = t.closest('.btile[data-b]'); if (tile) return openBoard(+tile.dataset.b);
  const un = t.closest('[data-unpin]');
  if (un) {
    e.stopPropagation();
    await api('/api/pin', {method: 'POST', body: {item_id: un.dataset.unpin, board_id: B.cur.id, on: false}});
    const it = S.items.find(i => i.id === un.dataset.unpin); if (it) it.boards = (it.boards || []).filter(x => x !== B.cur.id);
    B.items = B.items.filter(i => i.id !== un.dataset.unpin); renderBoard(); toast('Removed from ' + B.cur.name); return;
  }
  const pin = t.closest('.pin'); if (pin) return playBoard(+pin.dataset.p);
  if (t.closest('[data-playall]')) return playBoard(0);
  if (t.closest('[data-shuffle]')) { const o = B.items.map((_, j) => j).sort(() => Math.random() - .5); return playBoard(o[0], o); }
  if (t.closest('[data-rename]')) return boardForm(B.cur);
  const rc = t.closest('[data-recolor]');
  if (rc) { await api('/api/boards', {method: 'POST', body: {id: B.cur.id, name: B.cur.name, color: rc.dataset.recolor}}); B.cur.color = rc.dataset.recolor; return renderBoard(); }
  const del = t.closest('[data-del]');
  if (del) {
    if (!del.classList.contains('warn')) { del.classList.add('warn'); del.textContent = 'Delete board?'; return; }
    await api('/api/boards/' + B.cur.id, {method: 'DELETE'}); toast(B.cur.name + ' deleted');
    await loadBoards(); renderGallery();
  }
});
$('#bview').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList.contains('pin')) playBoard(+e.target.dataset.p); });

/* ---------- board player ---------- */
function playBoard(k, order) {
  B.order = order || B.items.map((_, j) => j);
  B.pos = Math.max(0, B.order.indexOf(k));
  const p = $('#bplayer'); p.hidden = false; requestAnimationFrame(() => p.classList.add('on'));
  showPlay();
}
function showPlay() {
  const it = B.items[B.order[B.pos]]; if (!it) return closePlayer();
  B.paused = false;
  const chev = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
  $('#bplayer').innerHTML = `
    <img class="pbg" alt="" src="${esc(thumb(it.embed))}">
    <div class="ptop"><span class="pname" style="--c:${esc(B.cur.color)}">${esc(B.cur.name)}</span><span class="pidx">${B.pos + 1} / ${B.order.length}</span>
      <button class="iconbtn" data-pclose aria-label="Close player" title="Close (Esc)">${X}</button></div>
    <button class="pnav prev" data-nav="-1" aria-label="Previous">${chev('M15 5l-7 7 7 7')}</button>
    <div class="pframe">${K.ifr(`https://www.youtube.com/embed/${it.embed}?autoplay=1&loop=1&playlist=${it.embed}&playsinline=1&rel=0&controls=0&modestbranding=1&enablejsapi=1&mute=${S.muted ? 1 : 0}&origin=${encodeURIComponent(location.origin)}`)}<div class="pcap"></div></div>
    <button class="pnav next" data-nav="1" aria-label="Next">${chev('M9 5l7 7-7 7')}</button>
    <div class="pbot"><b>${esc(it.title || '')}</b><span>@${esc((it.creator || '').replace(/^@/, ''))}</span><a href="${esc(it.url)}" target="_blank" rel="noopener">Open on YouTube</a></div>`;
}
function ycmd(func) {
  const f = $('#bplayer iframe'); if (f) f.contentWindow.postMessage(JSON.stringify({event: 'command', func, args: []}), '*');
}
const nav = d => { if (!B.order.length) return; B.pos = (B.pos + d + B.order.length) % B.order.length; showPlay(); };
function closePlayer() { const p = $('#bplayer'); p.classList.remove('on'); p.innerHTML = ''; p.hidden = true; }
$('#bplayer').addEventListener('click', e => {
  if (e.target.closest('[data-pclose]')) return closePlayer();
  const n = e.target.closest('[data-nav]'); if (n) return nav(+n.dataset.nav);
  if (e.target.closest('.pcap')) { B.paused = !B.paused; ycmd(B.paused ? 'pauseVideo' : 'playVideo'); }
});
let wlock = 0;
$('#bplayer').addEventListener('wheel', e => {
  e.preventDefault();
  if (Math.abs(e.deltaY) < 8 || performance.now() < wlock) return;
  wlock = performance.now() + 650; nav(e.deltaY > 0 ? 1 : -1);
}, {passive: false});
let ty = 0;
$('#bplayer').addEventListener('touchstart', e => { ty = e.touches[0].clientY; }, {passive: true});
$('#bplayer').addEventListener('touchend', e => { const d = ty - e.changedTouches[0].clientY; if (Math.abs(d) > 50) nav(d > 0 ? 1 : -1); });

/* ---------- keys while boards are open ---------- */
addEventListener('keydown', e => {
  const k = e.key.toLowerCase();
  if (window.knotPinOpen) {
    if (k === 'escape') return closePin();
    if (e.target.closest('input')) return;
    if (/^[1-9]$/.test(k) && B.list[+k - 1]) togglePin(B.list[+k - 1].id);
    else if (k === 'b') closePin();
    return;
  }
  if (!window.knotBoardsOpen) return;
  if (e.target.closest('input,textarea')) { if (k === 'escape') $('#bform')?.remove(); return; }
  if (!$('#bplayer').hidden) {
    if (['s', 'arrowdown', 'j', 'arrowright'].includes(k)) { e.preventDefault(); nav(1); }
    else if (['w', 'arrowup', 'k', 'arrowleft'].includes(k)) { e.preventDefault(); nav(-1); }
    else if (k === ' ') { e.preventDefault(); B.paused = !B.paused; ycmd(B.paused ? 'pauseVideo' : 'playVideo'); }
    else if (k === 'm') { K.toggleMute(); ycmd(S.muted ? 'mute' : 'unMute'); }
    else if (k === 'escape') closePlayer();
    return;
  }
  if (k === 'escape') {
    if ($('#bform')) $('#bform').remove();
    else if (B.cur) loadBoards().then(renderGallery);
    else closeBoards();
  } else if (k === 'g') closeBoards();
});

window.openPin = openPin;
window.openBoards = openBoards;
})();
