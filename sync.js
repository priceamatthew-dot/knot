/* latitude sync: sign in once, and your knots, likes, boards and settings follow you between phone and laptop.
   How it works: every change is a small "op". Ops are batched into documents in your account (users/<you>/log).
   Other devices apply new ops live. Now and then one device folds the log into a snapshot so loading stays fast. */
import {initializeApp} from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import {getAuth, onAuthStateChanged, GoogleAuthProvider, signInWithPopup, signInWithRedirect, getRedirectResult,
  signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut}
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import {getFirestore, collection, doc, getDoc, getDocs, setDoc, deleteDoc, onSnapshot, runTransaction, writeBatch}
  from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const E = window.KnotEngine, Boot = window.KnotBoot;
const cfg = window.KNOT_FIREBASE;
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const DEV = (() => { let d = localStorage.getItem('knot-device'); if (!d) { d = Math.random().toString(36).slice(2, 10); localStorage.setItem('knot-device', d); } return d; })();
const CHUNK = 250000;        // characters per document part: always under Firestore's 1 MB limit
const COMPACT_AT = 30;       // fold the log into a snapshot once it has this many documents

let app, auth, db, user = null, unsub = null;
let outbox = [], flushT = 0, flushing = false, seenDocs = new Set();
const status = {state: 'local', last: 0, error: ''};
const setStatus = (s, err = '') => { status.state = s; status.error = err; if (s === 'synced') status.last = Date.now(); window.dispatchEvent(new Event('knot-sync')); };

const ref = {
  log: () => collection(db, 'users', user.uid, 'log'),
  meta: () => doc(db, 'users', user.uid, 'meta', 'snap'),
  part: (gen, i) => doc(db, 'users', user.uid, 'snap', `${gen}_${i}`),
};
const idbGet = k => new Promise(res => { const r = indexedDB.open('knot', 1); r.onsuccess = () => { try { const g = r.result.transaction('kv').objectStore('kv').get(k); g.onsuccess = () => res(g.result); g.onerror = () => res(undefined); } catch (e) { res(undefined); } }; r.onerror = () => res(undefined); });
const idbPut = (k, v) => new Promise(res => { const r = indexedDB.open('knot', 1); r.onsuccess = () => { try { const tx = r.result.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => res(); tx.onerror = () => res(); } catch (e) { res(); } }; r.onerror = () => res(); });
const saveOutbox = () => idbPut('outbox:' + user.uid, outbox);

/* ------------------------------------------------------------------ sending */
function queue(ops) {
  if (!user) return;
  outbox.push(...ops); saveOutbox();
  clearTimeout(flushT); flushT = setTimeout(flush, 6000);
  setStatus('pending');
}
async function flush() {
  clearTimeout(flushT);
  if (!user || flushing || !outbox.length) return;
  if (!navigator.onLine) { setStatus('offline'); return; }
  flushing = true;
  const send = outbox.slice();
  try {
    const docs = [];
    let cur = [], size = 0;
    for (const op of send) {
      const s = JSON.stringify(op).length;
      if (cur.length && size + s > CHUNK) { docs.push(cur); cur = []; size = 0; }
      cur.push(op); size += s;
    }
    if (cur.length) docs.push(cur);
    for (const ops of docs) {
      const id = `${Date.now().toString().padStart(14, '0')}_${DEV}_${Math.random().toString(36).slice(2, 6)}`;
      seenDocs.add(id);
      await setDoc(doc(ref.log(), id), {dev: DEV, t: Date.now(), ops: JSON.stringify(ops)});
    }
    outbox = outbox.slice(send.length); saveOutbox();
    setStatus(outbox.length ? 'pending' : 'synced');
  } catch (e) {
    setStatus('error', e.message); clearTimeout(flushT); flushT = setTimeout(flush, 30000);
  } finally { flushing = false; }
}
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); });
addEventListener('pagehide', flush);
addEventListener('online', () => flush());

/* ------------------------------------------------------------------ loading */
async function readSnapshot() {
  const m = await getDoc(ref.meta());
  if (!m.exists()) return {meta: {ids: []}, state: null};
  const meta = m.data();
  if (!meta.gen) return {meta: {ids: meta.ids || []}, state: null};
  const parts = await Promise.all(Array.from({length: meta.parts}, (_, i) => getDoc(ref.part(meta.gen, i))));
  if (parts.some(p => !p.exists())) throw new Error('snapshot changed while loading');
  return {meta, state: JSON.parse(parts.map(p => p.data().s).join(''))};
}
async function cloudLoad() {
  setStatus('loading');
  let snap;
  try { snap = await readSnapshot(); } catch (e) { snap = await readSnapshot(); }  // one retry if a compaction raced us
  const skip = new Set(snap.meta.ids || []);
  const logs = (await getDocs(ref.log())).docs.filter(d => !skip.has(d.id)).sort((a, b) => a.id < b.id ? -1 : 1);
  const ops = [];
  for (const d of logs) { seenDocs.add(d.id); try { ops.push(...JSON.parse(d.data().ops)); } catch (e) { /* skip a broken doc */ } }
  const fresh = !snap.state && !logs.length;
  if (fresh) {
    // brand new account: whatever this device already had becomes the account's starting point
    const local = E.snapshot();
    E.replaceState(local, outbox);
    await compact(true).catch(() => {});
  } else {
    E.replaceState(snap.state || E.emptyState(), ops.concat(outbox));
  }
  setStatus(outbox.length ? 'pending' : 'synced');
  if (logs.length >= COMPACT_AT) setTimeout(() => compact().catch(e => console.warn('compact', e)), 4000);
  return logs.length;
}

/* ------------------------------------------------------------------ live updates from your other devices */
function listen() {
  if (unsub) unsub();
  unsub = onSnapshot(ref.log(), qs => {
    const ops = [];
    let reload = false;
    for (const ch of qs.docChanges()) {
      if (ch.type !== 'added' || seenDocs.has(ch.doc.id)) continue;
      seenDocs.add(ch.doc.id);
      const d = ch.doc.data();
      if (d.dev === DEV) continue;
      try { for (const o of JSON.parse(d.ops)) (o.o === 'reload' ? (reload = true) : ops.push(o)); } catch (e) {}
    }
    if (reload) { cloudLoad().then(() => window.dispatchEvent(new Event('knot-remote'))); return; }
    if (ops.length) { E.applyRemote(ops); window.dispatchEvent(new Event('knot-remote')); }
  }, e => setStatus('error', e.message));
}

/* ------------------------------------------------------------------ compaction: log -> snapshot */
async function compact(force) {
  if (!user) return;
  const lock = await runTransaction(db, async tx => {
    const m = await tx.get(ref.meta());
    const d = m.exists() ? m.data() : {};
    if (!force && d.lock && d.lock.until > Date.now() && d.lock.dev !== DEV) return null;
    tx.set(ref.meta(), Object.assign({}, d, {lock: {dev: DEV, until: Date.now() + 90000}}));
    return d;
  });
  if (!lock) return;
  await flush();
  // read everything fresh so nothing another device wrote is lost
  const snap = await readSnapshot().catch(() => ({meta: {ids: []}, state: null}));
  const skip = new Set(snap.meta.ids || []);
  const all = (await getDocs(ref.log())).docs;
  const logs = all.filter(d => !skip.has(d.id)).sort((a, b) => a.id < b.id ? -1 : 1);
  const ops = [];
  for (const d of logs) { seenDocs.add(d.id); try { ops.push(...JSON.parse(d.data().ops)); } catch (e) {} }
  if (!force) E.replaceState(snap.state || E.emptyState(), ops.concat(outbox));
  const text = JSON.stringify(E.snapshot());
  const gen = Date.now().toString(36) + DEV;
  const n = Math.ceil(text.length / CHUNK) || 1;
  for (let i = 0; i < n; i++) await setDoc(ref.part(gen, i), {s: text.slice(i * CHUNK, (i + 1) * CHUNK)});
  const consumed = all.map(d => d.id);  // everything that existed is now inside the snapshot
  await setDoc(ref.meta(), {gen, parts: n, ids: consumed, at: Date.now(), by: DEV, lock: null});
  // clean up: the consumed log docs and the old snapshot parts
  const dels = consumed.map(id => doc(ref.log(), id));
  if (snap.meta.gen) for (let i = 0; i < snap.meta.parts; i++) dels.push(ref.part(snap.meta.gen, i));
  for (let i = 0; i < dels.length; i += 400) {
    const b = writeBatch(db);
    for (const r of dels.slice(i, i + 400)) b.delete(r);
    await b.commit().catch(() => {});
  }
}

/* ------------------------------------------------------------------ sign-in screen */
function signInScreen(msg = '') {
  const el = $('#start');
  el.classList.remove('gone');
  el.innerHTML = `<div class="sbox auth"><img src="logo.svg" alt=""><span class="word">latitude</span>
    <p class="tag-line">Sign in once and your feed, knots and boards follow you between your phone and laptop.</p>
    ${cfg ? `<button class="btn gbtn" id="gsign"><svg viewBox="0 0 24 24" width="20" height="20"><path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 01-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#fff" opacity=".85" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0012 22z"/><path fill="#fff" opacity=".7" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 000 9.2z"/><path fill="#fff" opacity=".55" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 003.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9z"/></svg>Continue with Google</button>
    <details class="emailbox"><summary>Use email and password instead</summary>
      <form id="eform"><input class="inp" id="em" type="email" autocomplete="username" placeholder="Email" required>
      <input class="inp" id="pw" type="password" autocomplete="current-password" placeholder="Password (6+ characters)" minlength="6" required>
      <div class="row"><button class="btn" data-act="in">Sign in</button><button class="btn ghost" data-act="up">Create account</button></div>
      <button type="button" class="link" id="forgot">Forgot password?</button></form></details>` : '<p class="hint">Sync isn’t set up yet (firebase-config.js is empty).</p>'}
    <p class="msg err" id="amsg">${esc(msg)}</p>
    <button class="link" id="localonly">Use without an account (this device only)</button></div>`;
  const amsg = t => { $('#amsg').textContent = t; };
  if (cfg) {
    $('#gsign').onclick = async () => {
      amsg('');
      const prov = new GoogleAuthProvider(); prov.setCustomParameters({prompt: 'select_account'});
      try { await signInWithPopup(auth, prov); }
      catch (e) {
        if (e.code === 'auth/popup-blocked' || e.code === 'auth/operation-not-supported-in-this-environment') { try { await signInWithRedirect(auth, prov); return; } catch (e2) { e = e2; } }
        if (e.code === 'auth/unauthorized-domain') amsg('This site isn’t allowed to sign in yet. In Firebase: Authentication → Settings → Authorized domains, add ' + location.hostname + '.');
        else if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') amsg('Google sign-in didn’t work here (' + (e.code || e.message) + '). Try email and password instead.');
      }
    };
    $('#eform').onsubmit = e => e.preventDefault();
    $('#eform').querySelectorAll('[data-act]').forEach(b => b.onclick = async ev => {
      ev.preventDefault();
      const em = $('#em').value.trim(), pw = $('#pw').value;
      if (!em || pw.length < 6) return amsg('Enter your email and a password of at least 6 characters.');
      try { b.dataset.act === 'up' ? await createUserWithEmailAndPassword(auth, em, pw) : await signInWithEmailAndPassword(auth, em, pw); }
      catch (err) {
        const c = err.code || '';
        amsg(c.includes('operation-not-allowed') ? 'Email sign-in is off. In Firebase: Authentication → Sign-in method → Email/Password, turn it on.'
          : c.includes('email-already-in-use') ? 'That email already has an account: tap Sign in.'
          : c.includes('invalid-credential') || c.includes('wrong-password') || c.includes('user-not-found') ? 'Wrong email or password.'
          : 'Couldn’t sign in: ' + (c || err.message));
      }
    });
    $('#forgot').onclick = async () => {
      const em = $('#em').value.trim(); if (!em) return amsg('Type your email first.');
      try { await sendPasswordResetEmail(auth, em); amsg('Check your email for a reset link.'); } catch (e) { amsg(e.code || e.message); }
    };
  }
  $('#localonly').onclick = async () => { localStorage.setItem('knot-local', '1'); el.innerHTML = ''; await E.init('local'); Boot.ready({mode: 'local'}); };
}

/* ------------------------------------------------------------------ boot */
async function startAccount(u) {
  user = u; localStorage.removeItem('knot-local');
  await E.init(u.uid);
  outbox = (await idbGet('outbox:' + u.uid)) || [];
  E.setOnOps(queue);
  const hasCache = E.state.events.length || Object.keys(E.state.knots).length || E.state.settings.onboarded;
  const loading = cloudLoad().then(() => { listen(); if (outbox.length) flush(); }).catch(e => { setStatus('error', e.message); listen(); });
  if (!hasCache) await Promise.race([loading, new Promise(r => setTimeout(r, 9000))]);
  Boot.ready({mode: 'account', email: u.email || '', name: u.displayName || ''});
  loading.then(() => window.dispatchEvent(new Event('knot-remote')));
}

window.KnotSync = {
  status, flush,
  get user() { return user && {email: user.email, name: user.displayName}; },
  async signOut() { await flush().catch(() => {}); await signOut(auth); localStorage.removeItem('knot-local'); location.reload(); },
  signIn() { localStorage.removeItem('knot-local'); location.reload(); },
  async importState(s) {  // from the laptop's knot.db (tools/export_knotdb.py)
    E.commit({o: 'state', st: s});
    if (user) { outbox = outbox.filter(o => o.o !== 'state'); saveOutbox(); await compact(true); queue([{o: 'reload', ts: Date.now()}]); await flush(); }
  },
};

if (cfg) {
  app = initializeApp(cfg);
  auth = getAuth(app);
  db = getFirestore(app);
  getRedirectResult(auth).catch(e => signInScreen('Google sign-in didn’t finish: ' + (e.code || e.message)));
  let first = true;
  onAuthStateChanged(auth, u => {
    if (!first) return;  // sign-in/out after start: reload for a clean slate
    if (u) { first = false; startAccount(u); }
    else if (localStorage.getItem('knot-local') === '1') { first = false; E.init('local').then(() => Boot.ready({mode: 'local'})); }
    else signInScreen();
  });
} else {
  E.init('local').then(() => Boot.ready({mode: 'local'}));
}
