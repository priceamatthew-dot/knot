/* knot engine: the whole knot server, running in your browser.
   Finds Shorts with the YouTube Data API, ranks them with your taste, and keeps your knots, boards and likes.
   Everything that changes your taste is recorded as an "op" so the sync layer can share it between devices. */
(() => {
'use strict';

/* ------------------------------------------------------------------ constants */
const STARTER_CHANNELS = ['@veritasium', '@MrWhosetheboss', '@kurzgesagt', '@TheSlowMoGuys', '@SteveMould', '@ColinandSamir',
  '@MrBeast', '@ZachKing', '@DudePerfect', '@NickDiGiovanni', '@MarkRober', '@Airrack', '@HowRidiculous', '@RyanTrahan',
  '@GuinnessWorldRecords', '@NatGeo', '@PeopleAreAwesome', '@JoshuaWeissman', '@DanielLaBelle', '@brentrivera',
  '@SmarterEveryDay', '@BrianDavidGilbert'];
const BROAD_TOPICS = ['satisfying', 'funny animals', 'skateboarding', 'street food', 'magic trick', 'parkour', 'life hack',
  'cooking', 'gaming', 'science experiment', 'football', 'basketball', 'art timelapse', 'cars', 'fishing', 'dance',
  'comedy skit', 'nature', 'travel', 'woodworking', 'music cover', 'fails', 'workout', 'tech', 'drawing', 'soccer skills',
  'lego', 'camping', 'drift', 'snowboarding'];
const GENERIC_TAGS = new Set(['shorts', 'short', 'fyp', 'foryou', 'foryoupage', 'viral', 'reels', 'reel', 'trending', 'explore',
  'explorepage', 'youtubeshorts', 'tiktok', 'subscribe', 'funny', 'video', 'new', 'shortsfeed', 'ytshorts', 'shortvideo',
  'trend', 'like', 'follow']);
const PLATFORMS = new Set(['youtube', 'tiktok', 'instagram', 'reddit']);
const KEY_RE = /^AIza[0-9A-Za-z_\-]{35}$/;
const BOARD_COLORS = ['#ff4d5e', '#ff8a3d', '#ffc94a', '#d8bfd8', '#9a6aa8', '#5ec8c0'];
const SEED_RELATED = {
  philosophy: ['motivation', 'stoicism', 'psychology', 'self improvement', 'discipline', 'mindset', 'history', 'books', 'wisdom'],
  stoicism: ['philosophy', 'discipline', 'motivation', 'mindset', 'self improvement'],
  motivation: ['discipline', 'self improvement', 'mindset', 'fitness', 'success', 'productivity'],
  selfimprovement: ['motivation', 'discipline', 'productivity', 'mindset', 'psychology'],
  psychology: ['philosophy', 'self improvement', 'science', 'mindset'],
  history: ['philosophy', 'documentary', 'geography', 'mythology'],
  skateboarding: ['snowboarding', 'bmx', 'parkour', 'surfing', 'skatepark'],
  snowboarding: ['skiing', 'skateboarding', 'mountains', 'surfing'],
  cooking: ['street food', 'baking', 'recipes', 'food', 'bbq'],
  cars: ['racing', 'drifting', 'motorcycles', 'engineering', 'car restoration'],
  gaming: ['game design', 'speedrun', 'esports', 'indie games'],
  fitness: ['calisthenics', 'running', 'nutrition', 'motivation', 'boxing'],
  science: ['physics', 'space', 'engineering', 'experiments', 'biology'],
  music: ['guitar', 'music production', 'singing', 'drums'],
  comedy: ['sketch comedy', 'standup', 'improv'],
  art: ['drawing', 'animation', 'painting', 'design'],
  animals: ['wildlife', 'nature', 'pets', 'ocean'],
  tech: ['engineering', 'gadgets', 'programming', 'science'],
  dance: ['breakdancing', 'music', 'choreography'],
  breakdancing: ['dance', 'parkour', 'calisthenics'],
};
const MIX = [  // 0 = focused, 1 = balanced, 2 = mix it up
  {name: 'Focused', rand: 0.6, div: 0.7, fat: 0.12, adj: 0.25, explore: 9, terms: 2, related: 2, gamma: 1.0, branch: 0.3, other: 0.05, novel: 0.5, ideas: 1},
  {name: 'Balanced', rand: 1.2, div: 1.4, fat: 0.3, adj: 0.55, explore: 5, terms: 2, related: 4, gamma: 0.4, branch: 0.8, other: 0.2, novel: 1.1, ideas: 2},
  {name: 'Mix it up', rand: 2.0, div: 2.3, fat: 0.55, adj: 0.95, explore: 3, terms: 3, related: 7, gamma: 0.0, branch: 1.4, other: 0.6, novel: 1.9, ideas: 3},
];
const HALF_LIFE = 45 * 86400;
const FOLD_AFTER = 10 * 86400;   // events older than this get folded into running totals
const POOL_CAP = 20000;
const SEARCH_CAP = 45;           // discovery searches per device per day (100 quota units each)
const UNIT_CAP = 4500;           // harvest calls per device per day (1 unit each)

/* ------------------------------------------------------------------ small helpers */
const now = () => Date.now() / 1000;
const rnd = Math.random;
const gauss = (mu, sd) => { if (!sd) return mu; const u = 1 - rnd(), v = rnd(); return mu + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const choice = a => a[Math.floor(rnd() * a.length)];
const sample = (a, k) => { const c = a.slice(); for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [c[i], c[j]] = [c[j], c[i]]; } return c.slice(0, k); };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const newId = () => Date.now() * 100 + Math.floor(rnd() * 100);  // numeric ids, unique across devices
const compress = v => Math.sign(v) * Math.log1p(Math.abs(v)) * 1.6;
const unesc = s => { const t = document.createElement('textarea'); t.innerHTML = s || ''; return t.value; };
const isoTs = s => { const t = Date.parse(s || ''); return isNaN(t) ? now() : t / 1000; };
const ptDay = () => new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10);
class DefMap extends Map { constructor(d) { super(); this.d = d; } get(k) { return super.has(k) ? super.get(k) : this.d(); } add(k, v) { this.set(k, this.get(k) + v); } }

function hashtags(...texts) {
  const out = [];
  for (const t of texts) for (const m of String(t || '').matchAll(/#([^\s#.,!?:;"'()\[\]]{2,30})/g)) {
    const h = m[1].toLowerCase();
    if (!GENERIC_TAGS.has(h) && !out.includes('#' + h)) out.push('#' + h);
  }
  return out.slice(0, 8);
}
function norm(tags) {
  const out = [];
  for (let t of tags || []) { t = String(t).trim().toLowerCase().replace(/\s+/g, ' '); if (t && !out.includes(t)) out.push(t.slice(0, 40)); }
  return out;
}
const parseYouTube = url => (String(url || '').match(/(?:youtube\.com\/(?:shorts\/|watch\?(?:.*&)?v=|embed\/|live\/)|youtu\.be\/)([\w-]{11})/) || [])[1] || null;
const topicTag = t => !(PLATFORMS.has(t) || t.startsWith('@') || t.startsWith('u/'));
const creatorTag = name => '@' + String(name || '').replace(/^@/, '').toLowerCase();
const isKw = t => t.startsWith('kw:') || t.startsWith('ckw:');  // search labels, not taste

/* ------------------------------------------------------------------ IndexedDB (local cache: works offline, starts fast) */
const IDB = {
  db: null,
  open(name) {
    return new Promise((res, rej) => {
      const r = indexedDB.open(name, 1);
      r.onupgradeneeded = () => { r.result.createObjectStore('pool'); r.result.createObjectStore('kv'); };
      r.onsuccess = () => { this.db = r.result; res(); };
      r.onerror = () => rej(r.error);
    });
  },
  get(store, key) {
    return new Promise(res => { try { const r = this.db.transaction(store).objectStore(store).get(key); r.onsuccess = () => res(r.result); r.onerror = () => res(undefined); } catch (e) { res(undefined); } });
  },
  all(store) {
    return new Promise(res => { try { const r = this.db.transaction(store).objectStore(store).getAll(); r.onsuccess = () => res(r.result || []); r.onerror = () => res([]); } catch (e) { res([]); } });
  },
  put(store, pairs) {
    return new Promise(res => {
      try {
        const tx = this.db.transaction(store, 'readwrite'), os = tx.objectStore(store);
        for (const [k, v] of pairs) v === undefined ? os.delete(k) : os.put(v, k);
        tx.oncomplete = () => res(); tx.onerror = () => res();
      } catch (e) { res(); }
    });
  },
};

/* ------------------------------------------------------------------ state
   st  = synced (your account): settings, knots, ties, likes, boards, creators...
   loc = this device only: page tokens, quota counters, error log, cached handles
   pool = clips this device has found (each device harvests its own) */
const emptyState = () => ({v: 1, settings: {}, setTs: {}, knots: {}, ties: {}, avoid: {}, sources: {}, creators: {},
  boards: {}, pins: {}, items: {}, events: [],
  fold: {T0: now(), aff: {}, kl: {}, seen: [], liked: [], counts: {}, watch_ms: 0}});
let st = emptyState(), loc = {cr: {}, kv: {}}, pool = new Map();
let foldSeen = new Set(), foldLiked = new Set();
let VER = 0, dirtyState = false, dirtyLoc = false, poolDirty = new Map();
const bump = () => { VER++; };

const setting = (k, d) => st.settings[k] ?? d;
const lkv = (k, d) => loc.kv[k] ?? d;
const lkvSet = (k, v) => { loc.kv[k] = v; dirtyLoc = true; schedulePersist(); };

/* ---- items: full ones live in the pool; ones your taste depends on are also kept (compact) in your account ---- */
const ytItem = (vid, title, creator, ref, tags, published, added) => ({
  id: 'youtube:' + vid, platform: 'youtube', url: 'https://www.youtube.com/shorts/' + vid, embed: vid,
  thumb: `https://i.ytimg.com/vi/${vid}/oardefault.jpg`, title: (title || '').trim().slice(0, 300), creator: creator || '',
  ref: ref || '', tags, published: published || 0, added: added || now()});
const compact = it => it && {t: it.title, c: it.creator, r: it.ref, g: it.tags, p: it.published};
const expandItem = (id, c) => c && ytItem(id.replace(/^youtube:/, ''), c.t, c.c, c.r, c.g || [], c.p, c.p || now());
const itemOf = id => pool.get(id) || (st.items[id] && expandItem(id, st.items[id])) || null;

function addItem(vid, title, creator, ref, tags, published, desc) {
  creator = (creator || '').trim();
  const who = creator.startsWith('u/') ? creator : '@' + creator.replace(/^@/, '').toLowerCase();
  const newTags = norm(['youtube'].concat(creator ? [who] : [], tags || [], hashtags(title, desc)));
  const id = 'youtube:' + vid, old = pool.get(id);
  if (old) {  // already have it: merge tags so it can show up for a new keyword too
    const merged = old.tags.concat(newTags.filter(t => !old.tags.includes(t)));
    if (merged.length !== old.tags.length) { old.tags = merged; poolDirty.set(id, old); }
    return 0;
  }
  const it = ytItem(vid, title, creator, ref, newTags, published);
  pool.set(id, it); poolDirty.set(id, it);
  return 1;
}

/* ------------------------------------------------------------------ ops: every change to your account is one of these */
let onOps = () => {};   // the sync layer hooks this
function commit(...ops) {
  for (const o of ops) applyOp(o);
  dirtyState = true; bump(); schedulePersist();
  onOps(ops);
}
const ev = (item_id, type, ms = 0, knot_id = null) => ({o: 'ev', e: {id: uid(), item_id, type, ms: Math.round(ms || 0), ts: now(), knot_id}, it: compact(itemOf(item_id))});

function keepItem(id, c) { if (c && !st.items[id]) st.items[id] = c; }
function applyOp(o) {
  switch (o.o) {
    case 'ev':
      if (!st.events.some(e => e.id === o.e.id)) { keepItem(o.e.item_id, o.it); st.events.push(o.e); }
      break;
    case 'unev':
      st.events = st.events.filter(e => !(e.item_id === o.item_id && o.types.includes(e.type)));
      if (o.types.includes('like')) foldLiked.delete(o.item_id);
      break;
    case 'set':
      if ((st.setTs[o.k] || 0) <= o.ts) { st.settings[o.k] = o.v; st.setTs[o.k] = o.ts; }
      break;
    case 'knot': st.knots[o.k.id] = o.k; break;
    case 'delknot':
      delete st.knots[o.id];
      for (const k of Object.keys(st.ties)) if (k.endsWith('|' + o.id)) delete st.ties[k];
      break;
    case 'tie':
      keepItem(o.item_id, o.it);
      if (o.on) st.ties[o.item_id + '|' + o.knot_id] = o.ts; else delete st.ties[o.item_id + '|' + o.knot_id];
      break;
    case 'untie':
      keepItem(o.item_id, o.it);
      for (const t of o.tags) if (!st.avoid[t]) st.avoid[t] = {ts: o.ts, item_id: o.item_id};
      for (const k of Object.keys(st.ties)) if (k.startsWith(o.item_id + '|')) delete st.ties[k];
      if (!st.events.some(e => e.id === o.e.id)) st.events.push(o.e);
      break;
    case 'unavoid':
      for (const t of o.tags) delete st.avoid[t];
      if (o.item_id) st.events = st.events.filter(e => !(e.item_id === o.item_id && e.type === 'untie'));
      break;
    case 'src': st.sources[o.s.id] = o.s; break;
    case 'delsrc': delete st.sources[o.id]; break;
    case 'cr':
      for (const [cid, name, tags] of o.list) {
        const c = st.creators[cid];
        if (c) { const add = norm(tags).filter(t => !c.tags.includes(t)); if (add.length) c.tags = c.tags.concat(add).slice(-20); }
        else st.creators[cid] = {name: name || '', tags: norm(tags), added: o.ts || now()};
      }
      break;
    case 'board': st.boards[o.b.id] = o.b; break;
    case 'delboard':
      delete st.boards[o.id];
      for (const k of Object.keys(st.pins)) if (k.endsWith('|' + o.id)) delete st.pins[k];
      break;
    case 'pin':
      keepItem(o.item_id, o.it);
      if (o.on) st.pins[o.item_id + '|' + o.board_id] = o.ts; else delete st.pins[o.item_id + '|' + o.board_id];
      break;
    case 'reset':
      st.events = []; st.fold = {T0: now(), aff: {}, kl: {}, seen: [], liked: [], counts: {}, watch_ms: 0};
      foldSeen = new Set(); foldLiked = new Set();
      break;
    case 'state':  // a whole state at once (used by the laptop import)
      mergeImported(o.st);
      if (o.st.settings && o.st.settings.yt_api_key) { lkvSet('quota_until', 0); setTimeout(() => topUpAsync('random'), 0); }
      break;
  }
}

function mergeImported(s) {
  for (const k of ['knots', 'avoid', 'sources', 'boards', 'pins', 'ties', 'items']) Object.assign(st[k], s[k] || {});
  for (const [cid, c] of Object.entries(s.creators || {})) if (!st.creators[cid]) st.creators[cid] = c;
  // settings from the laptop win (key, interests, mix, focus), except empty ones
  for (const [k, v] of Object.entries(s.settings || {})) if (v !== '' && v != null && !(Array.isArray(v) && !v.length)) { st.settings[k] = v; st.setTs[k] = now(); }
  const have = new Set(st.events.map(e => e.id));
  for (const e of s.events || []) if (!have.has(e.id)) st.events.push(e);
  st.events.sort((a, b) => a.ts - b.ts);
}

/* ---- folding: old events become running totals, so your account stays small forever ---- */
function foldOld(force) {
  const cut = now() - FOLD_AFTER;
  const old = st.events.filter(e => e.ts < cut && e.type !== 'untie');
  if (!old.length && !force) return false;
  const F = st.fold, T0 = now();
  const decay = 0.5 ** ((T0 - F.T0) / HALF_LIFE);
  for (const t of Object.keys(F.aff)) { F.aff[t] *= decay; if (Math.abs(F.aff[t]) < 0.02) delete F.aff[t]; }
  F.T0 = T0;
  for (const e of old) {
    const it = itemOf(e.item_id); if (!it) continue;
    const w = eventWeight(e) * 0.5 ** ((T0 - e.ts) / HALF_LIFE);
    for (const t of it.tags) if (!PLATFORMS.has(t) && !isKw(t)) F.aff[t] = (F.aff[t] || 0) + w;
    if (e.knot_id) {
      const kw = knotEventWeight(e.type, e.ms), kl = F.kl[e.knot_id] || (F.kl[e.knot_id] = {});
      if (kw) for (const t of it.tags) if (!PLATFORMS.has(t)) kl[t] = (kl[t] || 0) + kw;
    }
    if (['view', 'skip', 'dislike'].includes(e.type)) foldSeen.add(e.item_id);
    if (e.type === 'like') foldLiked.add(e.item_id);
    F.counts[e.type] = (F.counts[e.type] || 0) + 1;
    if (e.type === 'view') F.watch_ms += e.ms || 0;
  }
  const cre = new Set(F.cre || []);
  for (const e of old) { const it = itemOf(e.item_id); if (it && it.creator) cre.add(it.creator.toLowerCase()); }
  F.cre = [...cre].slice(-8000);
  F.seen = [...foldSeen].slice(-40000); F.liked = [...foldLiked].slice(-5000);
  st.events = st.events.filter(e => !(e.ts < cut && e.type !== 'untie'));
  // keep only the compact items something still points at
  const need = new Set(st.events.map(e => e.item_id).concat(Object.keys(st.ties).map(k => k.split('|')[0]), Object.keys(st.pins).map(k => k.split('|')[0])));
  for (const id of Object.keys(st.items)) if (!need.has(id)) delete st.items[id];
  return true;
}

/* ------------------------------------------------------------------ persistence */
let persistT = 0;
function schedulePersist() { clearTimeout(persistT); persistT = setTimeout(persist, 800); }
async function persist() {
  const pairs = [];
  if (dirtyState) { pairs.push(['state:' + E.account, st]); dirtyState = false; }
  if (dirtyLoc) { pairs.push(['loc:' + E.account, loc]); dirtyLoc = false; }
  if (pairs.length) await IDB.put('kv', pairs);
  if (poolDirty.size) { const p = [...poolDirty]; poolDirty = new Map(); await IDB.put('pool', p); }
}
function prunePool() {
  if (pool.size <= POOL_CAP) return;
  const seen = seenSet(), list = [...pool.values()].sort((a, b) => (seen.has(b.id) - seen.has(a.id)) || a.added - b.added);
  for (const it of list.slice(0, pool.size - POOL_CAP)) { pool.delete(it.id); poolDirty.set(it.id, undefined); }
}

/* ------------------------------------------------------------------ errors + quota */
function noteError(where, e) {
  const errs = lkv('errors', []).slice(-9);
  errs.push([now(), where, String(e && e.message || e).slice(0, 240)]);
  lkvSet('errors', errs);
}
const apiKey = () => setting('yt_api_key', '');
const hasKey = () => KEY_RE.test(apiKey()) && lkv('quota_until', 0) < now();
const quotaUse = (kind, n = 1) => { const k = `q:${kind}:${ptDay()}`; lkvSet(k, lkv(k, 0) + n); };
const quotaLeft = () => ({search: Math.max(0, SEARCH_CAP - lkv(`q:search:${ptDay()}`, 0)),
  units: Math.max(0, UNIT_CAP - lkv(`q:units:${ptDay()}`, 0))});
const searchOk = () => hasKey() && quotaLeft().search > 0;
const unitsOk = () => hasKey() && quotaLeft().units > 5;

async function ytApi(path, params) {
  const qs = new URLSearchParams({...params, key: apiKey()});
  let r;
  try { r = await fetch(`https://www.googleapis.com/youtube/v3/${path}?${qs}`); }
  catch (e) { throw new Error('Couldn’t reach YouTube (are you online?)'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const err = j.error || {}, reason = ((err.errors || [])[0] || {}).reason || '';
    const msg = String(err.message || r.statusText).replace(/<[^>]+>/g, '');
    if (r.status === 403 && (!reason || /quota|limit/i.test(reason))) lkvSet('quota_until', now() + 3 * 3600);
    const e = new Error(`${r.status} from YouTube: ${msg}`); e.status = r.status; e.reason = reason; throw e;
  }
  return j;
}
async function testKey(key) {
  const r = await fetch('https://www.googleapis.com/youtube/v3/videos?part=id&id=jNQXAC9IVRw&key=' + encodeURIComponent(key)).catch(() => null);
  if (!r) throw new Error('Couldn’t reach Google to check the key. Are you online?');
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    let m = String((j.error || {}).message || r.statusText).replace(/<[^>]+>/g, '');
    if (/referer|referrer/i.test(m)) m += ' (In Google Cloud, add this site’s address to the key’s website restrictions.)';
    throw new Error('Google rejected the key: ' + m);
  }
}

/* ------------------------------------------------------------------ fetchers */
async function resolveHandle(h) {
  h = h.startsWith('@') ? h : '@' + h;
  const key = 'ch:' + h.toLowerCase(), cached = lkv(key);
  if (cached !== undefined) return cached;
  if (!hasKey()) return null;
  quotaUse('units');
  const d = await ytApi('channels', {part: 'id,snippet', forHandle: h});
  const c = (d.items || [])[0];
  const cid = c ? c.id : '';
  lkvSet(key, cid);
  if (c) commit({o: 'cr', list: [[cid, c.snippet?.title || h.slice(1), []]], ts: now()});
  return cid;
}

async function ytSearch(term) {
  const tok = lkv('tok:' + term, '');
  const params = {part: 'snippet', q: term + ' #shorts', type: 'video', videoDuration: 'short', maxResults: 50, safeSearch: 'moderate'};
  if (tok) params.pageToken = tok;
  quotaUse('search');
  const data = await ytApi('search', params);
  lkvSet('tok:' + term, data.nextPageToken || '');
  let n = 0;
  const kw = 'kw:' + term.toLowerCase(), crs = [];
  for (const it of data.items || []) {
    const sn = it.snippet || {}, cid = sn.channelId || '';
    if (cid.startsWith('UC')) crs.push([cid, sn.channelTitle, [kw]]);
    n += addItem(it.id.videoId, unesc(sn.title), sn.channelTitle, cid, [kw], isoTs(sn.publishedAt), sn.description);
  }
  if (crs.length) commit({o: 'cr', list: crs, ts: now()});
  return n;
}

async function discover(term) { return searchOk() ? ytSearch(term) : 0; }

async function harvest(cid, extra = []) {
  const cr = st.creators[cid] || {tags: [], name: ''};
  const lc = loc.cr[cid] || {last_pull: 0, tok: ''};
  // what a creator was found under is only a hint about any one video of theirs: store it as ckw:, not kw:
  const tags = [...new Set(cr.tags.concat(extra).map(t => t.startsWith('kw:') ? 'c' + t : t).filter(t => !t.startsWith('sim:')))];
  let n = 0, tok = lc.tok || '';
  if (now() - (lc.last_pull || 0) > 20 * 3600 && tok !== 'none') tok = '';  // been a while: start from their newest
  if (unitsOk() && tok !== 'none') {
    const params = {part: 'snippet,contentDetails', playlistId: 'UUSH' + cid.slice(2), maxResults: 50};
    if (tok) params.pageToken = tok;
    quotaUse('units');
    try {
      const data = await ytApi('playlistItems', params);
      for (const it of data.items || []) {
        const sn = it.snippet || {}, vid = (sn.resourceId || {}).videoId;
        if (!vid || ['Private video', 'Deleted video'].includes(sn.title)) continue;
        const pub = (it.contentDetails || {}).videoPublishedAt || sn.publishedAt;
        n += addItem(vid, sn.title, sn.videoOwnerChannelTitle || sn.channelTitle, cid, tags, isoTs(pub), sn.description);
      }
      tok = data.nextPageToken || '';
    } catch (e) {
      if (e.status === 404) tok = 'none';  // no Shorts playlist: this channel doesn't post Shorts
      else throw e;
    }
  }
  loc.cr[cid] = {last_pull: now(), tok}; dirtyLoc = true;
  return n;
}
async function harvestHandle(h) { const cid = await resolveHandle(h); return cid ? harvest(cid) : 0; }

/* ------------------------------------------------------------------ getting smarter
   1. Look closer at clips you love: the creator's own keywords and YouTube's topic labels become finer taste tags
      and new search ideas (1 quota unit per 50 clips).
   2. Follow recommendations: creators list channels they recommend on their channel page. Channels recommended by
      creators you like get harvested early (1 unit per creator). */
const wikiTopic = u => { try { return decodeURIComponent(u.split('/wiki/')[1] || '').replace(/_/g, ' ').replace(/\s*\(.*\)\s*/g, '').trim().toLowerCase(); } catch (e) { return ''; } };
const cleanTerm = (t, creator) => {
  t = String(t || '').toLowerCase().replace(/[#"]/g, '').replace(/\s+/g, ' ').trim();
  const c = String(creator || '').toLowerCase();
  if (t.length < 3 || t.length > 28 || GENERIC_TAGS.has(t.replace(/ /g, '')) || /shorts?$|^#|http|\d{4}/.test(t)) return '';
  if (c && (t.includes(c) || c.includes(t))) return '';  // the creator's own name isn't an idea
  return t;
};
function lovedItems() {
  const w = new Map();
  const add = (id, v) => w.set(id, (w.get(id) || 0) + v);
  for (const e of st.events) {
    if (e.type === 'like') add(e.item_id, 3);
    else if (e.type === 'view' && (e.ms || 0) >= 12000) add(e.item_id, Math.min(e.ms / 20000, 1.5));
  }
  for (const [k] of Object.entries(st.ties)) add(k.split('|')[0], 4);
  for (const [k] of Object.entries(st.pins)) add(k.split('|')[0], 3.5);
  return w;
}
function needsEnrich() { const done = new Set(lkv('enriched', [])); for (const id of lovedItems().keys()) if (id.startsWith('youtube:') && !done.has(id)) return true; return false; }
async function enrich() {
  const done = new Set(lkv('enriched', [])), loved = lovedItems();
  const todo = [...loved].filter(([id]) => id.startsWith('youtube:') && !done.has(id)).sort((a, b) => b[1] - a[1]).slice(0, 50);
  if (!todo.length) return 0;
  quotaUse('units');
  const d = await ytApi('videos', {part: 'snippet,topicDetails', id: todo.map(([id]) => id.slice(8)).join(',')});
  const ideas = lkv('ideas', {}), wOf = new Map(todo);
  for (const v of d.items || []) {
    const id = 'youtube:' + v.id, sn = v.snippet || {}, w = wOf.get(id) || 1;
    const terms = (sn.tags || []).map(t => cleanTerm(t, sn.channelTitle)).filter(Boolean).slice(0, 8);
    const topics = ((v.topicDetails || {}).topicCategories || []).map(wikiTopic).filter(t => t && !['lifestyle', 'entertainment', 'hobby', 'society'].includes(t));
    const newTags = terms.slice(0, 6).concat(topics).map(t => '#' + t.replace(/ /g, ''));
    const it = pool.get(id);
    if (it) { const add = newTags.filter(t => !it.tags.includes(t)); if (add.length) { it.tags = it.tags.concat(add); poolDirty.set(id, it); } }
    else if (st.items[id]) { const c = st.items[id]; c.g = [...new Set((c.g || []).concat(newTags))]; }
    for (const t of terms) ideas[t] = (ideas[t] || 0) + w;
    for (const t of topics) ideas[t] = (ideas[t] || 0) + w * 0.6;
  }
  for (const [id] of todo) done.add(id);
  const top = Object.entries(ideas).sort((a, b) => b[1] - a[1]).slice(0, 300);
  lkvSet('ideas', Object.fromEntries(top)); lkvSet('enriched', [...done].slice(-4000));
  bump();
  return 0;
}
function likedCreators(min = 1.5) {
  const aff = globalAff();
  return Object.entries(st.creators).map(([cid, c]) => [cid, aff.get(creatorTag(c.name))]).filter(p => p[1] >= min).sort((a, b) => b[1] - a[1]);
}
async function followRecommendations() {
  const fresh = likedCreators().filter(([cid]) => lkv('feat:' + cid) === undefined).slice(0, 3);
  let found = 0;
  for (const [src] of fresh) {
    quotaUse('units');
    const d = await ytApi('channelSections', {part: 'contentDetails', channelId: src}).catch(e => { if (e.status === 404) return {}; throw e; });
    const recs = [...new Set((d.items || []).flatMap(s => (s.contentDetails || {}).channels || []))].filter(c => c.startsWith('UC') && c !== src).slice(0, 25);
    lkvSet('feat:' + src, recs.length);
    if (!recs.length) continue;
    const known = recs.filter(c => st.creators[c]), unknown = recs.filter(c => !st.creators[c]);
    const inherit = (st.creators[src]?.tags || []).filter(t => t.startsWith('kw:')).slice(0, 4);  // same topics as who recommended them
    const list = known.map(c => [c, '', ['sim:' + src].concat(inherit)]);
    if (unknown.length) {
      quotaUse('units');
      const ch = await ytApi('channels', {part: 'snippet', id: unknown.join(',')}).catch(() => ({}));
      for (const c of ch.items || []) list.push([c.id, (c.snippet || {}).title || '', ['sim:' + src].concat(inherit)]);
    }
    if (list.length) { commit({o: 'cr', list, ts: now()}); found += list.length; }
  }
  return found;
}
/* how much a creator looks like ones you already like: recommended by them, or found by the same searches */
function creatorSimilarity() {
  const liked = likedCreators(1.0), kwW = new DefMap(() => 0), simW = {};
  for (const [cid, a] of liked) {
    const w = Math.min(a, 8);
    simW[cid.toLowerCase()] = w;  // tags are stored lowercase
    for (const t of st.creators[cid].tags) if (t.startsWith('kw:')) kwW.add(t, w);
  }
  return cid => {
    const c = st.creators[cid]; if (!c) return 0;
    let s = 0;
    for (const t of c.tags) {
      if (t.startsWith('sim:')) s += 0.5 * (simW[t.slice(4)] || 0);
      else if (t.startsWith('kw:')) s += 0.08 * kwW.get(t);
    }
    return Math.min(s, 6);
  };
}
function ideaTerms(n, exclude = []) {
  if (n <= 0) return [];
  const ex = new Set(exclude.map(t => t.toLowerCase())), t0 = now();
  return Object.entries(lkv('ideas', {}))
    .filter(([t]) => !ex.has(t))
    .map(([t, w]) => [t, w / (1 + (t0 - lkv('last:' + t, 0) < 2 * 86400 ? 4 : 0)) * (0.7 + rnd() * 0.6)])  // rotate through ideas
    .sort((a, b) => b[1] - a[1]).slice(0, n).map(p => p[0]);
}
function seenCreators() {
  const s = new Set(st.fold.cre || []);
  for (const e of st.events) { const it = itemOf(e.item_id); if (it && it.creator) s.add(it.creator.toLowerCase()); }
  return s;
}

/* ------------------------------------------------------------------ taste model */
function eventWeight(e) {
  let w = {like: 3.0, dislike: -4.0, skip: -0.7}[e.type] || 0;  // untie works through the avoid list
  if (e.type === 'view') w = Math.min((e.ms || 0) / 20000, 1.5);
  if (e.knot_id && (e.type === 'like' || e.type === 'dislike')) w *= 0.3;  // likes inside a knot mostly shape that knot
  return w;
}
const knotEventWeight = (type, ms) => type === 'view' ? (ms > 8000 ? 0.6 : 0) : ({like: 2.5, dislike: -3.0, untie: -6.0, skip: -0.4}[type] || 0);

let affCache = {v: -1, aff: null};
function globalAff() {
  if (affCache.v === VER) return affCache.aff;
  const aff = new DefMap(() => 0), t = now();
  const fd = 0.5 ** ((t - st.fold.T0) / HALF_LIFE);
  for (const [k, v] of Object.entries(st.fold.aff)) aff.add(k, v * fd);
  const add = (tags, w, ts) => { w *= 0.5 ** ((t - (ts || t)) / HALF_LIFE); for (const g of tags) if (!PLATFORMS.has(g) && !isKw(g)) aff.add(g, w); };
  for (const e of st.events) { const it = itemOf(e.item_id); if (it) add(it.tags, eventWeight(e), e.ts); }
  for (const [k, ts] of Object.entries(st.ties)) { const it = itemOf(k.split('|')[0]); if (it) add(it.tags, 4.0, ts); }
  for (const [k, ts] of Object.entries(st.pins)) { const it = itemOf(k.split('|')[0]); if (it) add(it.tags, 3.5, ts); }
  affCache = {v: VER, aff};
  return aff;
}
const avoided = () => new Set(Object.keys(st.avoid));
function seenSet() {
  const s = new Set(foldSeen);
  for (const e of st.events) if (['view', 'skip', 'dislike', 'untie'].includes(e.type)) s.add(e.item_id);
  return s;
}
function evTypes() {
  const m = new Map();
  for (const e of st.events) { if (!m.has(e.item_id)) m.set(e.item_id, new Set()); m.get(e.item_id).add(e.type); }
  return m;
}
const knotsList = () => Object.values(st.knots).sort((a, b) => a.created - b.created);
const tiesOf = () => { const m = new Map(); for (const k of Object.keys(st.ties)) { const [i, kid] = k.split('|'); if (!m.has(i)) m.set(i, []); m.get(i).push(+kid); } return m; };
const pinsOf = () => { const m = new Map(); for (const k of Object.keys(st.pins)) { const [i, b] = k.split('|'); if (!m.has(i)) m.set(i, []); m.get(i).push(+b); } return m; };
const tiedItems = kid => Object.keys(st.ties).filter(k => k.endsWith('|' + kid)).map(k => itemOf(k.split('|')[0])).filter(Boolean);
const knotEvents = kid => st.events.filter(e => e.knot_id == kid).map(e => { const it = itemOf(e.item_id); return it && [e.type, e.ms || 0, it.tags]; }).filter(Boolean);

function untieTags(it) {
  const keep = new Set();
  for (const kw of setting('interests', []).concat(...knotsList().map(k => k.keywords))) {
    const s = kw.replace(/ /g, '');
    keep.add('#' + s); keep.add('#' + s.replace(/s+$/, '')); keep.add('#' + s + 'ing');
  }
  const aff = globalAff();
  const who = it.tags.filter(t => t.startsWith('@') || t.startsWith('u/'));
  const tags = it.tags.filter(t => t.startsWith('#') && !keep.has(t) && aff.get(t) <= 1.0).slice(0, 2);
  return who.concat(tags);
}

function knotProfile(keywords, tied, kev = [], kid = null) {
  const kws = norm(keywords), prof = new DefMap(() => 0);
  // the knot's own topic is never disliked away: feedback only steers the details
  const core = new Set(kws.map(k => 'kw:' + k).concat(kws.map(k => '#' + k.replace(/ /g, ''))));
  const learned = new DefMap(() => 0);
  if (kid != null) for (const [t, v] of Object.entries(st.fold.kl[kid] || {})) if (!core.has(t)) learned.add(t, v);
  for (const [typ, ms, tags] of kev) {
    const w = knotEventWeight(typ, ms);
    for (const t of tags) if (!PLATFORMS.has(t) && !core.has(t) && !isKw(t)) learned.add(t, w);
  }
  for (const it of tied) for (const t of it.tags) if (!PLATFORMS.has(t) && !isKw(t)) learned.add(t, topicTag(t) ? 2.0 : 1.5);
  for (const t of [...learned.keys()]) if (isKw(t)) learned.delete(t);
  for (const [t, v] of learned) prof.add(t, compress(v));  // diminishing returns
  for (const kw of kws) { prof.add('kw:' + kw, 5); prof.add('#' + kw.replace(/ /g, ''), 3); prof.add('ckw:' + kw, 1.5); }
  return [prof, kws];
}
const kscore = (it, prof, kws) => { const title = (it.title || '').toLowerCase(); let s = 0; for (const t of it.tags) s += prof.get(t); for (const kw of kws) if (title.includes(kw)) s += 2.5; return s; };
function bestReason(it, prof) {
  let best = [0, ''];
  for (const t of it.tags) { const v = prof.get ? prof.get(t) : (prof[t] || 0); if (v > best[0]) best = [v, t]; }
  return best[0] <= 0 ? '' : best[1].startsWith('kw:') ? best[1].slice(3) : best[1].startsWith('ckw:') ? best[1].slice(4) : best[1];
}
function learnedTerms(prof, exclude, n = 3) {
  const out = [];
  for (const [t, v] of [...prof].sort((a, b) => b[1] - a[1])) {
    if (t.startsWith('#') && v > 0 && !exclude.includes(t.slice(1))) out.push(t.slice(1));
    if (out.length >= n) break;
  }
  return out;
}

/* ------------------------------------------------------------------ pick filter
   Inside a pick, a clip has to prove it belongs to that pick. Your overall taste, your other picks and the
   For you feed don't count. A clip that belongs to a different pick (and not this one) is kept out. */
function otherPickWords(k) {
  const mine = new Set(norm(k.keywords.length ? k.keywords : [k.name]));
  const out = new Set();
  for (const o of knotsList()) if (o.id !== k.id) for (const w of norm(o.keywords.length ? o.keywords : [o.name])) if (!mine.has(w)) out.add(w);
  return out;
}
function pickFilter(k, prof, kws, rel) {
  const other = otherPickWords(k);
  const tiedRefs = new Set(tiedItems(k.id).map(it => it.ref).filter(Boolean));
  const strongLearned = new Set([...prof].filter(([t, v]) => v >= 2.4 && topicTag(t) && !isKw(t) && !t.startsWith('@')).map(p => p[0]));
  const relWords = [...rel].map(t => t.replace(/^(kw:|#)/, '')).filter(w => !other.has(w));
  const says = (it, title, w) => it.tags.includes('kw:' + w) || it.tags.includes('#' + w.replace(/ /g, '')) || (w.length > 3 && title.includes(w));
  return it => {
    const title = (it.title || '').toLowerCase();
    const core = kws.some(w => says(it, title, w));
    const clash = [...other].some(w => says(it, title, w));
    if (clash && !core) return 0;                                  // e.g. a skateboarding clip inside Game dev
    if (core) return 3;                                            // it's about this pick's keywords
    if (it.ref && tiedRefs.has(it.ref)) return 2;                  // from a creator you connected to this pick
    if (relWords.some(w => says(it, title, w))) return 1.5;        // a close neighbour of this pick's topic
    if (it.tags.some(t => strongLearned.has(t))) return 1.5;       // what this pick learned from your likes in it
    // its creator is known for this topic, and the clip itself doesn't say it's about something else
    if (kws.some(w => it.tags.includes('ckw:' + w)) && !it.tags.some(t => t.startsWith('#'))) return 0.8;
    return 0;                                                      // not about this pick: never shown here
  };
}

/* ------------------------------------------------------------------ variety */
const mix = () => MIX[Math.max(0, Math.min(2, +setting('mix', 1) || 0))];
const topicWords = tags => { const s = new Set(); for (const t of tags) { if (t.startsWith('#')) s.add(t.slice(1)); else if (t.startsWith('kw:')) s.add(t.slice(3)); } return s; };
let coocCache = {n: -1, m: {}};
function cooc() {
  if (coocCache.n === pool.size) return coocCache.m;
  const cnt = new DefMap(() => 0), pair = new Map();
  for (const it of pool.values()) {
    const ws = [...topicWords(it.tags)];
    for (const a of ws) {
      cnt.add(a, 1);
      let pa = pair.get(a); if (!pa) pair.set(a, pa = new DefMap(() => 0));
      for (const b of ws) if (a !== b) pa.add(b, 1);
    }
  }
  const m = {};
  for (const [a, pa] of pair) {
    if (cnt.get(a) < 3) continue;
    m[a] = {};
    for (const [b, c] of [...pa].sort((x, y) => y[1] - x[1]).slice(0, 12)) if (c >= 2) m[a][b] = c / cnt.get(a);
  }
  coocCache = {n: pool.size, m};
  return m;
}
function relatedWords(words, k = 6) {
  const m = cooc(), score = new DefMap(() => 0);
  const ws = [...new Set([...words].map(w => w.toLowerCase()))];
  for (const w of ws) {
    for (const r of SEED_RELATED[w.replace(/ /g, '')] || []) score.add(r, 1.0);
    for (const [b, p] of Object.entries(m[w] || {})) score.add(b, p);
  }
  for (const w of ws) { score.delete(w); score.delete(w.replace(/ /g, '')); }
  return [...score].sort((a, b) => b[1] - a[1]).slice(0, k).map(p => p[0]);
}
function expand(prof, kws, adj, block = new Set()) {
  const base = new Set(kws);
  for (const [t, v] of [...prof].sort((a, b) => b[1] - a[1]).slice(0, 8)) if (t.startsWith('#') && v > 0) base.add(t.slice(1));
  const rel = relatedWords(base, 8).filter(r => !block.has(r)), out = new Set();
  for (const r of rel) {
    prof.add('kw:' + r, 3 * adj); prof.add('#' + r.replace(/ /g, ''), 2 * adj);
    out.add('kw:' + r); out.add('#' + r.replace(/ /g, ''));
  }
  return out;
}
function recentFatigue() {
  const f = new DefMap(() => 0), cut = now() - 6 * 3600;
  const recent = st.events.filter(e => ['view', 'skip', 'like'].includes(e.type) && e.ts > cut).slice(-40);
  for (const e of recent) { const it = itemOf(e.item_id); if (it) for (const t of it.tags) if (!PLATFORMS.has(t)) f.add(t, 1); }
  return f;
}
const focusTerms = () => setting('focus', []).filter(t => !t.startsWith('@')).map(t => t.startsWith('#') ? t.slice(1) : t.startsWith('kw:') ? t.slice(3) : t);
function bestKw(it, kws, rel) {
  const title = (it.title || '').toLowerCase(), tags = new Set(it.tags);
  for (const kw of kws) if (tags.has('kw:' + kw) || tags.has('#' + kw.replace(/ /g, '')) || title.includes(kw)) return kw;
  for (const t of rel) if (tags.has(t)) return 'branch';
  return 'other';
}

function diversify(scored, limit, M, bucket, recent) {
  const lanes = new Map();
  for (const p of scored.sort((a, b) => b[0] - a[0])) {
    const g = bucket.get(p[1].id) || 'all';
    if (!lanes.has(g)) lanes.set(g, []);
    lanes.get(g).push(p);
  }
  for (const [g, l] of lanes) lanes.set(g, l.slice(0, Math.max(limit * 6, 60)));
  const best = {};
  for (const [g, l] of lanes) best[g] = Math.max(l[0][0], 0.5);
  const regular = [...lanes.keys()].filter(g => !['branch', 'other', 'focus'].includes(g));
  const top = Math.max(1, ...regular.map(g => best[g]));
  const w = {};
  for (const g of regular) w[g] = (best[g] / top) ** M.gamma;
  const vals = Object.values(w), mean = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 1;
  if (lanes.has('branch')) w.branch = mean * M.branch;
  if (lanes.has('other')) w.other = regular.length ? mean * M.other : 1.0;
  if (lanes.has('focus')) w.focus = 3.0 * Object.entries(w).filter(([g]) => g !== 'focus').reduce((a, [, v]) => a + v, 0) || 1.0;
  const tops = it => new Set(it.tags.filter(t => t.startsWith('#') || t.startsWith('kw:')));
  const sim = (a, b) => {
    let s = a.creator && a.creator === b.creator ? 1.5 : 0;
    const ta = tops(a); let c = 0; for (const t of tops(b)) if (ta.has(t)) c++;
    return s + 0.5 * Math.min(3, c);
  };
  const chosen = recent.slice(), out = [], used = new DefMap(() => 0);
  while (out.length < limit) {
    const live = [...lanes.keys()].filter(g => lanes.get(g).length);
    if (!live.length) break;
    let g, pool, j;
    if ((out.length + 1) % M.explore === 0) {  // wildcard: any lane, from further down the list
      g = choice(live); pool = lanes.get(g);
      j = pool.length > 3 ? Math.floor(pool.length / 2 + rnd() * (pool.length - Math.floor(pool.length / 2))) : 0;
    } else {
      const ws = live.map(g => (w[g] ?? 1.0) / (1 + used.get(g)));
      let r = rnd() * ws.reduce((a, b) => a + b, 0), k = 0;
      while (k < live.length - 1 && (r -= ws[k]) > 0) k++;
      g = live[k]; pool = lanes.get(g);
      const win = chosen.slice(-6);
      let bj = 0, bv = -Infinity;
      for (let i = 0; i < pool.length; i++) {
        const v = pool[i][0] - M.div * win.reduce((a, c) => a + sim(pool[i][1], c), 0);
        if (v > bv) { bv = v; bj = i; }
      }
      j = bj;
    }
    const [, it] = pool.splice(j, 1)[0];
    used.add(g, 1); out.push(it); chosen.push(it);
  }
  return out;
}

/* ------------------------------------------------------------------ planning + fetching */
const FETCHING = new Set();
const staleFirst = (terms, k = 3) => [...new Set(terms)].sort((a, b) => lkv('last:' + a, 0) - lkv('last:' + b, 0)).slice(0, k);
function pickCreators(match = null, k = 4, exclude = []) {
  const aff = globalAff(), avoid = avoided(), t = now(), out = [], sim = creatorSimilarity(), M = mix();
  for (const [cid, c] of Object.entries(st.creators)) {
    if (exclude.includes(cid) || avoid.has(creatorTag(c.name))) continue;
    let rel = 1;
    if (match) { rel = c.tags.filter(x => match.has(x)).length; if (!rel) continue; }
    const stale = Math.min((t - ((loc.cr[cid] || {}).last_pull || 0)) / 3600, 24) / 24;
    const like = Math.max(Math.min(aff.get(creatorTag(c.name)), 6), -6);
    const fresh = (loc.cr[cid] || {}).last_pull ? 0 : 1.2 * M.novel;  // never harvested: give them a shot
    out.push([rel * 2 + like * 0.5 + stale * 3 + sim(cid) * 0.8 + fresh + rnd() * 1.5, cid]);
  }
  return out.sort((a, b) => b[0] - a[0]).slice(0, k).map(p => p[1]);
}

function plan(mode) {
  const jobs = [], canDiscover = searchOk();
  // the smart jobs run whenever there's something new to learn from (and not more than once a minute)
  if (unitsOk() && now() - lkv('enrich_at', 0) > 60 && needsEnrich()) { lkvSet('enrich_at', now()); jobs.push(['learning from clips you love', enrich]); }
  if (unitsOk() && now() - lkv('recs_at', 0) > 120 && likedCreators().some(([cid]) => lkv('feat:' + cid) === undefined)) { lkvSet('recs_at', now()); jobs.push(['following creators\u2019 recommendations', followRecommendations]); }
  const disc = (terms, n = 2) => { for (const t of staleFirst(terms, n)) { lkvSet('last:' + t, now()); jobs.push([`search '${t}'`, () => discover(t)]); } };
  const harv = cids => { for (const cid of cids) jobs.push(['harvest', () => harvest(cid)]); };
  if (mode === 'random') {
    const known = Object.keys(st.creators).length, mine = Object.values(st.sources).filter(s => s.kind === 'yt');
    for (const s of sample(mine, 3)) jobs.push([s.label, () => harvest(s.value)]);
    if (known < 12) for (const h of sample(STARTER_CHANNELS, 6)) jobs.push([`YouTube ${h}`, () => harvestHandle(h)]);
    harv(pickCreators(null, known < 12 ? 2 : 6));
    const idea = ideaTerms(1)[0];
    if (canDiscover && quotaLeft().search > 20) disc(focusTerms().length ? focusTerms().slice(0, 1) : [idea && rnd() < 0.65 ? idea : choice(BROAD_TOPICS)], 1);
    harv(pickCreators(null, 2).filter(c => creatorSimilarity()(c) > 0));
  } else if (mode === 'foryou') {
    const interests = setting('interests', []), M = mix();
    const learned = learnedTerms(globalAff(), interests, 2);
    const ideas = ideaTerms(M.ideas, interests);
    const terms = focusTerms().concat(interests, relatedWords(interests.concat(learned), M.related), learned);
    if (canDiscover) { disc(terms, M.terms); disc(ideas, Math.max(1, M.ideas - 1)); }
    harv(pickCreators(new Set(terms.map(t => 'kw:' + t)), 4));
    harv(pickCreators(null, 2));
  } else if (mode.startsWith('knot:')) {
    const k = st.knots[+mode.slice(5)];
    if (!k) return [];
    const tied = tiedItems(k.id);
    let [prof, kws] = knotProfile(k.keywords, tied, knotEvents(k.id), k.id);
    if (!kws.length) kws = [k.name.toLowerCase()];
    const M = mix(), block = otherPickWords(k), learned = learnedTerms(prof, kws, 2).filter(t => !block.has(t));
    const terms = kws.concat(relatedWords(kws.concat(learned), M.related).filter(t => !block.has(t)), learned);
    if (canDiscover) disc(kws.concat(learned).length ? terms : kws, M.terms);
    const cnt = new DefMap(() => 0);
    for (const it of tied) if (it.ref) cnt.add(it.ref, 1);
    const refs = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 2).map(p => p[0]);
    harv(refs);
    harv(pickCreators(new Set(terms.map(t => 'kw:' + t)), 4, refs));
  }
  return jobs;
}

async function topUp(mode) {
  let total = 0;
  try {
    const jobs = plan(mode);
    let i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const [label, job] = jobs[i++];
        try { total += (await job()) || 0; } catch (e) { noteError(label, e); }
      }
    };
    await Promise.all(Array.from({length: Math.min(6, jobs.length)}, worker));
  } finally {
    FETCHING.delete(mode);
    prunePool(); bump(); dirtyLoc = true; schedulePersist();
  }
  return total;
}
function topUpAsync(mode) {
  if (FETCHING.has(mode) || !hasKey()) return;  // without a key there's nothing the web version can fetch
  FETCHING.add(mode);
  topUp(mode);
}

/* ------------------------------------------------------------------ feed builder */
function buildFeed(mode, excludeList, limit) {
  const exclude = new Set(excludeList);
  const items = [...pool.values()];
  const ties = tiesOf(), pins = pinsOf(), evt = evTypes(), seen = seenSet();
  const aff = globalAff(), M = mix(), focus = new Set(setting('focus', []));
  const avoid = avoided();
  const blocked = new Set([...avoid].filter(t => t.startsWith('@') || t.startsWith('u/')));
  const pushed = new Set([...avoid].filter(t => !blocked.has(t)));
  const fat = recentFatigue(), t = now();
  const seenCr = seenCreators(), sim = creatorSimilarity();
  const crByName = {};
  for (const [cid, c] of Object.entries(st.creators)) crByName[(c.name || '').toLowerCase()] = cid;
  const isNew = it => it.creator && !seenCr.has(it.creator.toLowerCase());
  const simOf = it => sim(it.ref || crByName[(it.creator || '').toLowerCase()]);
  const novelty = it => (isNew(it) ? M.novel : 0) + 0.35 * simOf(it);
  const unseen = items.filter(it => !exclude.has(it.id) && !seen.has(it.id) && !it.tags.some(g => blocked.has(g)));
  const inter = (set, tags) => tags.filter(g => set.has(g));
  const taste = it => { let s = 0; for (const g of it.tags) if (!PLATFORMS.has(g)) s += compress(aff.get(g)); return s / Math.sqrt(Math.max(it.tags.length, 1)); };
  const pen = it => 6.0 * inter(pushed, it.tags).length;
  const tired = it => it.tags.reduce((a, g) => a + fat.get(g) * (g.startsWith('@') ? 0.8 : 0.25), 0);
  const boost = it => 6.0 * inter(focus, it.tags).length;
  const reasons = {}, bucket = new Map();
  let scored = [], prof = null, rel = new Set(), wantMore = false;

  if (mode === 'random') {
    const base = unseen.filter(it => taste(it) > -6 && !inter(pushed, it.tags).length);
    scored = base.map(it => [rnd() * 3 + 0.25 * taste(it) + boost(it) + 0.6 * novelty(it) - M.fat * tired(it), it]);
    for (const it of base) if (inter(focus, it.tags).length) bucket.set(it.id, 'focus');
    wantMore = base.length < 40;
  } else if (mode === 'foryou') {
    let kws;
    [prof, kws] = knotProfile(setting('interests', []), []);
    for (const [g, v] of aff) prof.add(g, compress(v) * 0.6);
    rel = expand(prof, kws, M.adj);
    for (const idea of ideaTerms(8, kws)) rel.add('kw:' + idea);  // new ideas ride the branch-out lane
    let strong = 0;
    for (const it of unseen) {
      const ks = kscore(it, prof, kws);
      if (ks > 2) strong++;
      if (inter(focus, it.tags).length) bucket.set(it.id, 'focus');
      else { const b = bestKw(it, kws, rel); bucket.set(it.id, b !== 'other' ? b : 't:' + (bestReason(it, prof) || 'other')); }
      const fresh = 0.8 / (1 + (t - (it.published || it.added)) / (7 * 86400));
      scored.push([ks - pen(it) + fresh + boost(it) + novelty(it) - M.fat * tired(it) + gauss(0, M.rand), it]);
    }
    wantMore = strong < 25;
  } else {
    const k = /^knot:\d+$/.test(mode) ? st.knots[+mode.slice(5)] : null;
    if (!k) return {items: [], fetching: false};
    let kws;
    [prof, kws] = knotProfile(k.keywords.length ? k.keywords : [k.name], items.filter(it => (ties.get(it.id) || []).includes(k.id)).concat(tiedItems(k.id).filter(it => !pool.has(it.id))), knotEvents(k.id), k.id);
    const block = otherPickWords(k);
    rel = expand(prof, kws, M.adj, block);
    for (const w of block) { prof.set('kw:' + w, Math.min(prof.get('kw:' + w), -4)); prof.set('#' + w.replace(/ /g, ''), Math.min(prof.get('#' + w.replace(/ /g, '')), -3)); }
    const fits = pickFilter(k, prof, kws, rel);
    let strong = 0;
    for (const it of unseen) {
      const fit = fits(it);
      if (!fit) continue;                                   // only this pick's niche
      if (fit >= 2) strong++;
      const f = inter(focus, it.tags).length;               // focus narrows within the pick, never adds to it
      bucket.set(it.id, f ? 'focus' : bestKw(it, kws, rel));
      // relevance to THIS pick decides; your general taste only breaks ties
      const s = kscore(it, prof, kws) + 2.2 * fit;
      scored.push([s - pen(it) + 0.12 * Math.max(-3, Math.min(3, taste(it))) + boost(it) + 0.3 * novelty(it) - M.fat * tired(it) + gauss(0, M.rand * 0.7), it]);
    }
    wantMore = strong < 25;
  }

  const byid = id => pool.get(id);
  const picked = diversify(scored, limit, M, bucket, excludeList.slice(-8).map(byid).filter(Boolean));
  for (const it of picked) {
    const f = inter(focus, it.tags).sort();
    if (f.length) reasons[it.id] = 'focus:' + f[0];
    else if (isNew(it) && simOf(it) > 0.5) reasons[it.id] = 'new:@' + (it.creator || '').toLowerCase();
    else if (prof) {
      const r = bestReason(it, prof);
      reasons[it.id] = r && (rel.has('kw:' + r) || rel.has('#' + r.replace(/ /g, '')) || rel.has(r)) ? 'branch:' + r : r;
    }
  }
  if (wantMore || (focus.size && !picked.some(it => inter(focus, it.tags).length))) topUpAsync(mode);
  const out = picked.map(it => Object.assign({}, it, {knots: ties.get(it.id) || [], boards: pins.get(it.id) || [],
    liked: (evt.get(it.id) || new Set()).has('like') || foldLiked.has(it.id), disliked: (evt.get(it.id) || new Set()).has('dislike'),
    why: reasons[it.id] || ''}));
  const errs = lkv('errors', []), last = errs[errs.length - 1];
  let problem = last && now() - last[0] < 600 ? last[1] + ': ' + last[2] : '';
  if (!out.length && !hasKey() && !FETCHING.has(mode)) problem = KEY_RE.test(apiKey()) ? 'YouTube says today’s quota is used up. It resets at midnight Pacific.' : 'Add your YouTube API key in Settings so latitude can find Shorts.';
  return {items: out, fetching: FETCHING.has(mode), problem};
}

function profileSummary() {
  const aff = globalAff();
  const ranked = [...aff].filter(([g]) => !g.startsWith('kw:')).sort((a, b) => b[1] - a[1]);
  const knots = knotsList().map(k => {
    const tied = tiedItems(k.id);
    const [prof] = knotProfile(k.keywords.length ? k.keywords : [k.name], tied, knotEvents(k.id), k.id);
    const sorted = [...prof].sort((a, b) => b[1] - a[1]);
    return {id: k.id, name: k.name, keywords: k.keywords, tied: tied.length,
      learned: sorted.filter(([g, v]) => v > 0 && topicTag(g) && !g.startsWith('kw:')).slice(0, 8).map(p => p[0]),
      less: sorted.slice().reverse().filter(([g, v]) => v < 0 && topicTag(g) && !g.startsWith('kw:')).slice(0, 5).map(p => p[0])};
  });
  const evc = Object.assign({}, st.fold.counts);
  for (const e of st.events) evc[e.type] = (evc[e.type] || 0) + 1;
  return {top: ranked.filter(p => p[1] > 0).slice(0, 18).map(([g, v]) => [g, Math.round(v * 100) / 100]),
    bottom: ranked.filter(p => p[1] < 0).reverse().slice(0, 8).map(([g, v]) => [g, Math.round(v * 100) / 100]),
    knots, events: evc,
    watch_ms: st.fold.watch_ms + st.events.filter(e => e.type === 'view').reduce((a, e) => a + (e.ms || 0), 0),
    platforms: {youtube: pool.size}, errors: lkv('errors', []).slice(-5),
    avoid: Object.entries(st.avoid).sort((a, b) => b[1].ts - a[1].ts).map(p => p[0])};
}

/* ------------------------------------------------------------------ links, follows, boards */
async function addLink(url) {
  const vid = parseYouTube(url.trim());
  if (!vid) throw new Error('latitude is YouTube-only right now: paste a YouTube Short or video link');
  const id = 'youtube:' + vid;
  if (!pool.has(id)) {
    let title = '', who = '', cid = '', pub = 0, desc = '';
    if (hasKey()) {
      try {
        quotaUse('units');
        const sn = ((await ytApi('videos', {part: 'snippet', id: vid})).items || [])[0]?.snippet || {};
        title = sn.title || ''; who = sn.channelTitle || ''; cid = sn.channelId || ''; pub = isoTs(sn.publishedAt); desc = sn.description || '';
        if (cid) commit({o: 'cr', list: [[cid, who, []]], ts: now()});
      } catch (e) { /* still add it, just without a title */ }
    }
    addItem(vid, title, who, cid, [], pub, desc);
    persist();
  }
  return id;
}
async function follow(kind, value) {
  if (kind !== 'yt') throw new Error('latitude is YouTube-only right now');
  const v = value.trim();
  const m = v.match(/(UC[\w-]{22})/), h = v.match(/youtube\.com\/(@[\w.-]+)/);
  const handle = h ? h[1] : (v.startsWith('@') ? v : '@' + v);
  if (!m && !hasKey()) throw new Error('Add your YouTube API key in Settings first: latitude uses it to look up channels.');
  const cid = m ? m[1] : await resolveHandle(handle);
  if (!cid) throw new Error('Couldn’t find that YouTube channel. Try its @handle.');
  const label = m ? v : handle;
  let src = Object.values(st.sources).find(s => s.kind === 'yt' && s.value === cid);
  if (!src) { src = {id: newId(), kind: 'yt', value: cid, label, added: now()}; commit({o: 'cr', list: [[cid, label.replace(/^@/, ''), []]], ts: now()}, {o: 'src', s: src}); }
  return {id: src.id, label, new: await harvest(cid).catch(e => { noteError(label, e); return 0; })};
}
function knotBy(ref) {
  ref = String(ref || '').trim();
  if (!ref) return null;
  if (/^\d+$/.test(ref) && st.knots[+ref]) return +ref;
  const k = knotsList().find(k => k.name.toLowerCase() === ref.toLowerCase());
  if (k) return k.id;
  const nk = {id: newId(), name: ref.slice(0, 40), keywords: norm([ref]), created: now()};
  commit({o: 'knot', k: nk});
  return nk.id;
}
function boardsList() {
  return Object.values(st.boards).map(b => {
    const ps = Object.entries(st.pins).filter(([k]) => k.endsWith('|' + b.id)).sort((x, y) => y[1] - x[1]);
    return Object.assign({}, b, {n: ps.length, last: ps.length ? ps[0][1] : null,
      covers: ps.slice(0, 4).map(([k]) => itemOf(k.split('|')[0])).filter(Boolean).map(it => ({embed: it.embed, thumb: it.thumb, title: it.title}))});
  }).sort((a, b) => (b.last || b.created || 0) - (a.last || a.created || 0));
}
function boardItems(bid) {
  return Object.entries(st.pins).filter(([k]) => k.endsWith('|' + bid)).sort((x, y) => y[1] - x[1])
    .map(([k, ts]) => { const it = itemOf(k.split('|')[0]); return it && Object.assign({}, it, {pinned: ts}); }).filter(Boolean);
}

/* ------------------------------------------------------------------ the "server": same routes the page always used */
async function handle(path, opt = {}) {
  const method = (opt.method || 'GET').toUpperCase(), b = opt.body || {};
  const u = new URL(path, 'https://knot.local'), p = u.pathname, qs = u.searchParams;
  let m;
  if (method === 'GET') {
    if (p === '/api/state') {
      return {knots: knotsList().map(k => Object.assign({}, k, {n: Object.keys(st.ties).filter(x => x.endsWith('|' + k.id)).length})),
        interests: setting('interests', []), has_key: KEY_RE.test(apiKey()), bad_key: !!apiKey() && !KEY_RE.test(apiKey()),
        onboarded: !!setting('onboarded', false), items: pool.size, creators: Object.keys(st.creators).length,
        quota: apiKey() ? quotaLeft() : null, quota_resting: lkv('quota_until', 0) > now(),
        ytdlp_available: false, use_ytdlp: false, board_colors: BOARD_COLORS,
        mix: +setting('mix', 1), mix_names: MIX.map(m => m.name), focus: setting('focus', [])};
    }
    if (p === '/api/feed') return buildFeed(qs.get('mode') || 'random', (qs.get('exclude') || '').split(',').filter(Boolean), Math.min(+qs.get('limit') || 10, 40));
    if (p === '/api/profile') return profileSummary();
    if (p === '/api/sources') return Object.values(st.sources).sort((a, b) => b.added - a.added).map(s => Object.assign({}, s, {n: [...pool.values()].filter(i => i.ref === s.value).length}));
    if (p === '/api/boards') return boardsList();
    if ((m = p.match(/^\/api\/boards\/(\d+)$/))) {
      const bd = st.boards[+m[1]];
      if (!bd) throw new Error('no such board');
      return {board: bd, items: boardItems(+m[1])};
    }
  }
  if (method === 'POST') {
    if (p === '/api/event') {
      const iid = b.item_id, t = b.type, kid = b.knot_id ? +b.knot_id : null;
      if (t === 'unlike' || t === 'undislike') commit({o: 'unev', item_id: iid, types: [t.slice(2)], ts: now()});
      else if (['like', 'dislike', 'view', 'skip'].includes(t)) {
        const ops = [];
        if (t === 'like' || t === 'dislike') ops.push({o: 'unev', item_id: iid, types: ['like', 'dislike'], ts: now()});
        ops.push(ev(iid, t, b.ms, kid));
        commit(...ops);
        if (t === 'like') topUpAsync(kid ? 'knot:' + kid : 'foryou');
      }
      return {ok: true};
    }
    if (p === '/api/untie') {
      const it = itemOf(b.item_id);
      if (!it) throw new Error('unknown clip');
      const tags = untieTags(it);
      const e = ev(it.id, 'untie', 0, b.knot_id ? +b.knot_id : null);
      commit({o: 'untie', item_id: it.id, tags, ts: now(), e: e.e, it: e.it});
      return {avoid: tags};
    }
    if (p === '/api/unavoid') { commit({o: 'unavoid', tags: b.tags || [], item_id: b.item_id || null}); return {ok: true}; }
    if (p === '/api/sources') return follow(b.kind, b.value || '');
    if (p === '/api/tie') {
      const on = b.on !== false;
      commit({o: 'tie', item_id: b.item_id, knot_id: +b.knot_id, on, ts: now(), it: compact(itemOf(b.item_id))});
      if (on) topUpAsync('knot:' + (+b.knot_id));
      return {ok: true};
    }
    if (p === '/api/knots') {
      const name = String(b.name || '').trim().slice(0, 40);
      if (!name) throw new Error('Give the pick a name');
      const kws = norm(b.keywords && b.keywords.length ? b.keywords : [name]);
      const old = b.id ? st.knots[+b.id] : null;
      const k = {id: old ? old.id : newId(), name, keywords: kws, created: old ? old.created : now()};
      commit({o: 'knot', k});
      topUpAsync('knot:' + k.id);
      return {id: k.id};
    }
    if (p === '/api/interests') {
      const t = now();
      commit({o: 'set', k: 'interests', v: norm(b.interests || []).slice(0, 30), ts: t}, {o: 'set', k: 'onboarded', v: true, ts: t});
      topUpAsync('foryou');
      return {ok: true};
    }
    if (p === '/api/links') {
      const ids = [], errors = [];
      for (const line of String(b.text || '').split(/[\s,]+/)) if (line.startsWith('http')) {
        try { ids.push(await addLink(line)); } catch (e) { errors.push(`${line.slice(0, 60)}: ${e.message}`); }
      }
      if (b.knot_id) commit(...ids.map(id => ({o: 'tie', item_id: id, knot_id: +b.knot_id, on: true, ts: now(), it: compact(itemOf(id))})));
      return {added: ids.length, errors};
    }
    if (p === '/api/boards') {
      const name = String(b.name || '').trim().slice(0, 40);
      if (!name) throw new Error('Give the board a name');
      const color = BOARD_COLORS.includes(b.color) ? b.color : choice(BOARD_COLORS);
      const old = b.id ? st.boards[+b.id] : null;
      const bd = {id: old ? old.id : newId(), name, color, created: old ? old.created : now()};
      commit({o: 'board', b: bd});
      return {id: bd.id};
    }
    if (p === '/api/mix') {
      commit({o: 'set', k: 'mix', v: Math.max(0, Math.min(2, +b.level || 0)), ts: now()});
      if (b.mode) topUpAsync(b.mode);
      return {mix: setting('mix', 1)};
    }
    if (p === '/api/focus') {
      const tag = norm([b.tag || '']);
      let focus = setting('focus', []).filter(t => !tag.length || t !== tag[0]);
      if (tag.length && b.on !== false) focus = focus.concat(tag).slice(-5);
      commit({o: 'set', k: 'focus', v: focus, ts: now()});
      if (b.mode) topUpAsync(b.mode);
      return {focus};
    }
    if (p === '/api/pin') {
      commit({o: 'pin', item_id: b.item_id, board_id: +b.board_id, on: b.on !== false, ts: now(), it: compact(itemOf(b.item_id))});
      return {ok: true};
    }
    if (p === '/api/settings') {
      if ('yt_api_key' in b) {
        const key = String(b.yt_api_key || '').replace(/\s+/g, '');
        if (key && !KEY_RE.test(key)) throw new Error(`That isn’t a YouTube API key. Real keys start with AIza and are 39 characters (this was ${key.length}). Copy it again from Google Cloud: APIs & Services → Credentials.`);
        if (key) await testKey(key);
        commit({o: 'set', k: 'yt_api_key', v: key, ts: now()});
        lkvSet('quota_until', 0);
        if (key) topUpAsync('random');
      }
      return {ok: true};
    }
    if (p === '/api/reset-taste') { commit({o: 'reset', ts: now()}); return {ok: true}; }
  }
  if (method === 'DELETE') {
    if ((m = p.match(/^\/api\/boards\/(\d+)$/))) { commit({o: 'delboard', id: +m[1]}); return {ok: true}; }
    if ((m = p.match(/^\/api\/sources\/(\d+)$/))) { commit({o: 'delsrc', id: +m[1]}); return {ok: true}; }
    if ((m = p.match(/^\/api\/knots\/(\d+)$/))) { commit({o: 'delknot', id: +m[1]}); return {ok: true}; }
  }
  throw new Error('not found: ' + p);
}

/* ------------------------------------------------------------------ start-up + the sync layer's hooks */
const E = {
  account: 'local',
  async init(account) {
    E.account = account || 'local';
    if (!IDB.db) await IDB.open('knot');
    st = (await IDB.get('kv', 'state:' + E.account)) || emptyState();
    loc = (await IDB.get('kv', 'loc:' + E.account)) || {cr: {}, kv: {}};
    if (!pool.size) for (const it of await IDB.all('pool')) if (it && it.id) pool.set(it.id, it);
    if (!lkv('mig_ckw')) {  // older clips got every topic their creator was ever found under: keep only ones the clip itself shows
      for (const it of pool.values()) {
        const title = (it.title || '').toLowerCase(), hs = new Set(it.tags.filter(t => t.startsWith('#')).map(t => t.slice(1)));
        const fixed = it.tags.map(t => !t.startsWith('kw:') ? t : (title.includes(t.slice(3)) || hs.has(t.slice(3).replace(/ /g, ''))) ? t : 'c' + t);
        if (fixed.join() !== it.tags.join()) { it.tags = [...new Set(fixed)]; poolDirty.set(it.id, it); }
      }
      lkvSet('mig_ckw', 1);
    }
    foldSeen = new Set(st.fold.seen); foldLiked = new Set(st.fold.liked);
    bump();
    if (pool.size < 150) topUpAsync('random');
    if (setting('interests', []).length) topUpAsync('foryou');
    setInterval(() => { if (!document.hidden) topUpAsync('random'); }, 20 * 60e3);
  },
  handle,
  /* sync layer: replace the whole account state (from the cloud), then re-apply what this device hasn't sent yet */
  replaceState(s, pendingOps = []) {
    st = Object.assign(emptyState(), s);
    foldSeen = new Set(st.fold.seen || []); foldLiked = new Set(st.fold.liked || []);
    for (const o of pendingOps) applyOp(o);
    dirtyState = true; bump(); schedulePersist();
  },
  applyRemote(ops) { for (const o of ops) applyOp(o); dirtyState = true; bump(); schedulePersist(); },
  snapshot() { foldOld(); return JSON.parse(JSON.stringify(Object.assign({}, st, {fold: Object.assign({}, st.fold, {seen: [...foldSeen].slice(-40000), liked: [...foldLiked].slice(-5000)})}))); },
  setOnOps(fn) { onOps = fn; },
  commit, applyOp, emptyState, persist,
  get state() { return st; },
  get poolSize() { return pool.size; },
  addLink, knotBy,
  KEY_RE,
};
window.KnotEngine = E;
addEventListener('pagehide', () => persist());
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); });
})();
