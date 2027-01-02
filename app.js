// 무무토리 대화 — 사장님과 총괄이 이야기하는 앱. 글과 사진은 로그인한 운영 계정만 읽고 쓰는 저장소(hub/talk)에 있다.
// 이 저장소는 공개라서 대화 내용 · 메일 주소 · 열쇠를 넣지 않는다. 읽고 쓸 수 있는 사람은 서버 규칙이 정한다.
const CONFIG = {apiKey: 'AIzaSyABZ7o6hfb8K9IJu7df32cAFhEyCA2QyoI', authDomain: 'mumutori-letter.firebaseapp.com', projectId: 'mumutori-letter',
  databaseURL: 'https://mumutori-letter-default-rtdb.asia-southeast1.firebasedatabase.app', appId: '1:807204597036:web:3c5dd9d254973bc3495089', messagingSenderId: '807204597036'};
const PAGE = 60, $ = id => document.getElementById(id);
const log = $('log'), list = $('list'), box = $('box'), text = $('text');
const kst = ms => new Date(ms + 9 * 3600e3), two = n => String(n).padStart(2, '0');
const dayOf = ms => kst(ms).toISOString().slice(0, 10);
const clock = ms => { const d = kst(ms), h = d.getUTCHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${two(d.getUTCMinutes())}`; };
const dayName = ms => { const d = kst(ms), t = dayOf(Date.now()); return dayOf(ms) === t ? '오늘' : dayOf(ms) === dayOf(Date.now() - 864e5) ? '어제' : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${'일월화수목금토'[d.getUTCDay()]}요일`; };
const el = (tag, cls, txt) => { const n = document.createElement(tag); if (cls) n.className = cls; if (txt !== undefined) n.textContent = txt; return n; };
const first = s => String(s || '').split('\n').find(x => x.trim()) || '';

/* ---------- 저장소 ---------- */
function firebaseStore() {
  const app = firebase.apps.length ? firebase.app() : firebase.initializeApp(CONFIG), auth = app.auth(), db = app.database();
  // 연결이 자리 잡기 전에 화면을 닫은 크롬은 다음에 '긴 요청' 길로만 가는데, 이 앱의 보안 설정(CSP)이 그 길을 막는다 → 늘 웹소켓으로 잇는다(12/28 실제로 걸림).
  db.INTERNAL.forceWebSockets();
  const T = db.ref('hub/talk');
  let shift = 0; db.ref('.info/serverTimeOffset').on('value', s => { shift = s.val() || 0; });
  auth.setPersistence(firebase.auth.Auth.Persistence.LOCAL).catch(() => {});
  const wait = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(Error('slow')), ms))]);
  return {
    onUser: f => auth.onAuthStateChanged(u => f(u && {uid: u.uid, name: u.displayName || ''})),
    login: () => window.MumutoriLogin.signIn(auth, firebase), logout: () => auth.signOut(), now: () => Date.now() + shift,
    messages(on, fail) { const q = T.child('messages').orderByKey().limitToLast(PAGE); q.on('child_added', s => on(s.key, s.val()), fail); q.on('child_changed', s => on(s.key, s.val())); q.once('value').then(s => on(null, s.numChildren()), () => {}); return () => q.off(); },
    older: async key => { const s = await wait(T.child('messages').orderByKey().endAt(key).limitToLast(PAGE + 1).once('value'), 15000), o = []; s.forEach(c => { if (c.key !== key) o.push([c.key, c.val()]); }); return o; },
    one: async key => (await wait(T.child('messages/' + key).once('value'), 15000)).val(),
    watch: (path, f) => T.child(path).on('value', s => f(s.val())), pc: f => db.ref('hub/companyToday/current/at').on('value', s => f(s.val())), online: f => db.ref('.info/connected').on('value', s => f(!!s.val())),
    savePhoto: (id, v) => wait(db.ref('hub/talkPhotos/' + id).set(v), 60000), photo: async id => (await wait(db.ref('hub/talkPhotos/' + id).once('value'), 30000)).val(),
    pushOn: async (uid, id) => (await wait(db.ref(`appPush/devices/${uid}/${id}/updatedAt`).once('value'), 15000)).exists(),
    send: (key, v) => wait(T.child('messages/' + key).set(v), 30000), seen: (uid, key) => T.child('ownerRead/' + uid).set(key).catch(() => {})};
}
const store = window.__TALK_TEST__ || firebaseStore();

/* ---------- 그리기 ---------- */
const rows = new Map(), photoCache = new Map();
let user = null, leadRead = '', needs = {}, todo = {}, quote = null, pics = [], stop = null, sending = false, loaded = false, unseen = 0, oldest = '', watchAt = 0, pcAt = 0, online = false, offAt = Date.now();
const atEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight < 90;
const toEnd = smooth => { list.scrollTo({top: list.scrollHeight, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto'}); unseen = 0; downBtn(); };
// 맨 아래를 보고 있었으면 안내 줄이 뜨거나 글꼴 · 사진이 늦게 와서 길어져도 그대로 맨 아래. 손으로 올렸을 때만 멈춘다. '맨 아래로' 버튼은 늘 대화 칸 바로 위.
let wasEnd = true, lastTop = 0;
const hold = () => { if (wasEnd && loaded) list.scrollTop = list.scrollHeight; $('down').style.bottom = document.body.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom + 12 + 'px'; downBtn(); };
const ro = new ResizeObserver(hold); ro.observe(list); ro.observe(log);
const downBtn = () => { const b = $('down'); b.hidden = atEnd(); b.textContent = unseen ? `새 글 ${unseen}` : '맨 아래로'; b.classList.toggle('new', !!unseen); };

function linkName(u) {
  try { const h = new URL(u).hostname.replace(/^www\./, '');
    if (h === 'drive.google.com') return /\/folders\//.test(u) ? '드라이브 폴더 열기' : '파일 열어 보기';
    if (h === 'claude.ai') return '화면 열기'; if (/mumutori\.com$/.test(h)) return '무무토리 페이지 열기';
    if (/instagram/.test(h)) return '인스타 열기'; if (/youtu/.test(h)) return '유튜브 열기'; return h + ' 열기'; } catch (_) { return '링크 열기'; }
}
function words(into, str) {
  let last = 0; const re = /https?:\/\/[^\s<>"']+/g;
  for (let m; (m = re.exec(str));) { const u = m[0].replace(/[).,]+$/, ''); into.append(str.slice(last, m.index)); const a = el('a', 'link', linkName(u)); a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; into.append(a); last = m.index + u.length; re.lastIndex = last; }
  into.append(str.slice(last));
}
function body(into, m) {
  let t = String(m.text || '').trim();
  const ask = m.by === 'lead' && /^사장님 할 것\s*:\s*(.+)/.exec(t);
  if (ask) { const p = el('p', 'ask'); p.append(el('b', '', '사장님 할 것'), document.createTextNode(ask[1].trim())); into.append(p); t = t.slice(ask[0].length).trim(); }
  for (const part of t.split(/\n{2,}/)) if (part.trim()) { const p = el('p'); words(p, part.trim()); into.append(p); }
}
const see = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { see.unobserve(e.target); fill(e.target); } }), {root: list, rootMargin: '600px'});
async function fill(b) {
  const id = b.dataset.id;
  try {
    let d = photoCache.get(id);
    if (!d) { const c = window.caches && await caches.open('mumutori-talk-photos').catch(() => null), k = '/mumutori-talk/_photo/' + id, hit = c && await c.match(k);
      if (hit) d = await hit.text(); else { d = (await store.photo(id))?.d; if (d && c) c.put(k, new Response(d)).catch(() => {}); } }
    if (!/^data:image\/(jpeg|png|webp|gif);base64,/.test(d || '')) throw Error('none');
    photoCache.set(id, d); const i = el('img'); i.alt = '사진'; i.src = d; b.replaceChildren(i); b.classList.add('ok');
  } catch (_) { b.textContent = '사진을 못 불러왔어요 · 누르면 다시'; b.classList.add('bad'); }
}
function photos(into, m) {
  for (const p of Array.isArray(m.photos) ? m.photos : Object.values(m.photos || {})) {
    if (!/^[a-z0-9-]{6,60}$/i.test(p?.id || '')) continue;
    const b = el('button', 'pic'); b.type = 'button'; b.dataset.id = p.id; b.setAttribute('aria-label', '사진 크게 보기'); b.style.aspectRatio = `${Math.max(1, +p.w || 4)} / ${Math.max(1, +p.h || 3)}`;
    b.onclick = () => { if (b.classList.contains('bad')) { b.classList.remove('bad'); b.textContent = ''; fill(b); } else if (photoCache.has(p.id)) view(photoCache.get(p.id)); };
    into.append(b); if (into.closest?.('#sheet')) fill(b); else see.observe(b);
  }
}
function draw(key, m) {
  const old = rows.get(key), mine = m.by !== 'lead', li = el('li', mine ? 'me' : 'lead'); li.dataset.key = key; li.id = 'm-' + key;
  if (m.re?.text) { const q = el('button', 'was', first(m.re.text)); q.type = 'button'; q.onclick = () => jump(m.re.key); li.append(q); }
  const card = el('div', 'card'); body(card, m);
  photos(card, m);
  li.append(card);
  const foot = el('p', 'foot');
  if (mine && m.fail) { const b = el('button', 'again', '못 보냈어요 · 다시 보내기'); b.type = 'button'; b.onclick = () => flush(true); foot.append(b); }
  else { if (mine) foot.append(el('span', 'read', m.wait ? '보내는 중' : key <= leadRead ? '총괄이 읽음' : '')); const t = el('time', '', clock(+m.at || +key.slice(0, 13))); foot.append(t);
    if (!mine) { const b = el('button', 'answer', '이 글에 답하기'); b.type = 'button'; b.onclick = () => setQuote(key, m.text); foot.append(b); } }
  li.append(foot);
  if (old) old.li.replaceWith(li);
  else { let after = null; for (const n of [...log.children].reverse()) if (n.dataset.key && n.dataset.key < key) { after = n; break; } after ? after.after(li) : log.prepend(li); }
  rows.set(key, {li, m}); return li;
}
function days() { log.querySelectorAll('.day').forEach(n => n.remove()); let d = ''; for (const li of [...log.children]) { const at = +rows.get(li.dataset.key).m.at || +li.dataset.key.slice(0, 13); if (dayOf(at) !== d) { d = dayOf(at); li.before(el('li', 'day', dayName(at))); } } }
function jump(key) { const r = rows.get(key); if (!r) return; r.li.scrollIntoView({block: 'center', behavior: 'smooth'}); r.li.classList.add('look'); setTimeout(() => r.li.classList.remove('look'), 1600); }
function setQuote(key, t) { quote = key ? {key, text: first(t).slice(0, 80)} : null; $('quote').hidden = !quote; $('quoteText').textContent = quote ? quote.text : ''; if (quote) text.focus(); }

function status() {
  const now = store.now(), s = $('state'); let t;
  if (!online) t = Date.now() - offAt < 9000 ? '연결하고 있어요' : navigator.onLine === false ? '인터넷이 끊겼어요' : '연결이 안 돼요 · 다시 잇는 중';
  else if (now - watchAt < 12 * 6e4) t = '지금 보고 있어요';
  else if (now - pcAt < 15 * 6e4) t = '다른 일을 하는 중 · 끝나면 읽어요';
  else t = 'PC가 꺼져 있어요 · 켜지면 읽어요';
  s.textContent = t; s.dataset.on = online && now - pcAt < 15 * 6e4 ? '1' : '';
}
setInterval(status, 30000);
// 할 것 = 답을 기다리는 글(needs) + 날짜가 있는 일(todo). 누르면 답 쓰는 칸이 아니라 자세한 내용이 그 자리에서 펼쳐진다(2027-01-02 사장님).
let openNeed = '';
const dueName = d => { const t = Date.parse(d + 'T00:00:00+09:00'); if (!t) return ''; const o = Math.round((t - Date.parse(dayOf(store.now()) + 'T00:00:00+09:00')) / 864e5), k = kst(t), md = `${k.getUTCMonth() + 1}월 ${k.getUTCDate()}일 ${'일월화수목금토'[k.getUTCDay()]}요일`; return o < 0 ? `${md} · 지남` : o === 0 ? '오늘' : o === 1 ? `내일 · ${md}` : md; };
function needRow(id, title, when, fillMore) {
  const li = el('li'), x = el('button', 'item'), more = el('div', 'more'); x.type = 'button'; li.dataset.id = id;
  if (when) x.append(el('span', 'when', when)); x.append(el('span', 'name', title)); more.id = 'more-' + id; more.hidden = true; x.setAttribute('aria-expanded', 'false'); x.setAttribute('aria-controls', more.id);
  const open = v => { more.hidden = !v; x.setAttribute('aria-expanded', String(v)); if (v && !more.childNodes.length) fillMore(more); };
  x.onclick = () => { const v = more.hidden; openNeed = v ? id : ''; if (v) $('sheet').querySelectorAll('li').forEach(n => { if (n !== li) { n.querySelector('.more').hidden = true; n.querySelector('.item').setAttribute('aria-expanded', 'false'); } }); open(v); if (v) li.scrollIntoView({block: 'nearest'}); };
  li.append(x, more); li.open = open; return li;
}
function needMore(key, title) {
  return async more => {
    let m = rows.get(key)?.m; const acts = el('p', 'acts'), say_ = el('button', 'go', '답 쓰기'); say_.type = 'button'; say_.onclick = () => { $('sheet').close(); setQuote(key, title); }; acts.append(say_);
    if (!m) { more.append(el('p', '', '불러오는 중')); try { m = await store.one(key); } catch (_) { m = null; } }
    const c = el('div', 'text'); more.replaceChildren(c, acts); if (m) { body(c, m); photos(c, m); } else c.append(el('p', '', '자세한 내용을 못 불러왔어요. 닫고 다시 눌러 주세요.'));
    if (rows.has(key)) { const j = el('button', 'plain', '대화에서 보기'); j.type = 'button'; j.onclick = () => { $('sheet').close(); jump(key); }; acts.append(j); }
  };
}
function todoMore(v) { return more => { const c = el('div', 'text'), acts = el('p', 'acts'), b = el('button', 'go', '답 쓰기'); body(c, {by: 'lead', text: v.detail || v.text}); b.type = 'button'; b.onclick = () => { $('sheet').close(); text.value = text.value || `${v.text}: `; grow(); ready(); text.focus(); }; acts.append(b); more.append(c, acts); }; }
function paintNeeds() {
  const ks = Object.keys(needs || {}).sort().reverse(), ts = Object.entries(todo || {}).filter(([, v]) => v && v.text).sort((a, b) => String(a[1].day).localeCompare(String(b[1].day)) || a[0].localeCompare(b[0])), n = ks.length + ts.length, b = $('needs');
  b.hidden = !n; b.textContent = `할 것 ${n}`; if (!n && $('sheet').open) $('sheet').close();
  $('needList').replaceChildren(...ks.map(k => { const t = needs[k].text || String(needs[k]); return needRow(k, t, '', needMore(k, t)); }));
  $('todoList').replaceChildren(...ts.map(([id, v]) => needRow('todo-' + id, v.text, [dueName(v.day), v.time].filter(Boolean).join(' '), todoMore(v))));
  $('needHead').hidden = !ks.length; $('todoHead').hidden = !ts.length;
  if (openNeed) for (const li of $('sheet').querySelectorAll('li')) if (li.dataset.id === openNeed) li.open(true);
}

/* ---------- 보내기 ---------- */
const OUT = 'mumutori-talk-out', DRAFT = 'mumutori-talk-draft';
const out = () => { try { return JSON.parse(localStorage.getItem(OUT)) || []; } catch (_) { return []; } };
const keep = v => { try { localStorage.setItem(OUT, JSON.stringify(v)); return true; } catch (_) { return false; } };
const rnd = n => [...crypto.getRandomValues(new Uint8Array(n))].map(x => (x % 36).toString(36)).join('');
async function shrink(file) {
  const bmp = await createImageBitmap(file, {imageOrientation: 'from-image'}).catch(() => null); if (!bmp) throw Error('이 사진은 열 수 없어요');
  let side = 1600, q = .84, d;
  for (let i = 0; i < 5; i++) { const k = Math.min(1, side / Math.max(bmp.width, bmp.height)), c = el('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k); const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height); d = {d: c.toDataURL('image/jpeg', q), w: c.width, h: c.height}; if (d.d.length < 7e5) break; side *= .8; q -= .06; }
  bmp.close?.(); return {id: rnd(20), ...d};
}
const pend = new Map();   // 아직 안 올라간 사진(이 화면이 켜져 있는 동안만)
function paintPics() { const h = $('pics'); h.hidden = !pics.length; h.replaceChildren(...pics.map((p, i) => { const b = el('button'); b.type = 'button'; b.setAttribute('aria-label', '이 사진 빼기'); const im = el('img'); im.src = p.d; im.alt = ''; b.append(im, el('span', '', '×')); b.onclick = () => { pics.splice(i, 1); paintPics(); }; return b; })); ready(); }
const ready = () => { $('send').disabled = !(text.value.trim() || pics.length); };
const grow = () => { text.style.height = 'auto'; text.style.height = Math.min(text.scrollHeight, 168) + 'px'; };
async function flush(again) {
  if (sending || !user) return; sending = true;
  try {
    for (const it of out()) {
      if (it.uid !== user.uid || (it.v.fail && !again)) continue;
      try {
        for (const p of it.v.photos || []) { const f = pend.get(p.id); if (f) { await store.savePhoto(p.id, {d: f.d, w: f.w, h: f.h, at: store.now(), uid: user.uid}); pend.delete(p.id); } else if (p.up !== 1) throw Error('gone'); p.up = 1; keep(out().map(x => x.key === it.key ? {...x, v: {...x.v, photos: it.v.photos}} : x)); }
        const v = {...it.v, uid: user.uid}; delete v.fail; delete v.wait; if (v.photos) v.photos = v.photos.map(({id, w, h}) => ({id, w, h}));
        await store.send(it.key, v); keep(out().filter(x => x.key !== it.key)); if (rows.get(it.key)?.m.wait || rows.get(it.key)?.m.fail) draw(it.key, v);
      } catch (_) { const v = {...it.v, fail: true, wait: false}; keep(out().map(x => x.key === it.key ? {...x, v} : x)); draw(it.key, v); }
    }
  } finally { sending = false; days(); }
}
box.addEventListener('submit', e => {
  e.preventDefault(); const t = text.value.trim(); if (!t && !pics.length || !user) return;
  const at = Math.round(store.now()), key = `${at}-${rnd(5)}`, v = {at, by: 'owner', name: user.name, text: t, wait: true};
  if (pics.length) { v.photos = pics.map(({id, w, h}) => ({id, w, h})); pics.forEach(p => { pend.set(p.id, p); photoCache.set(p.id, p.d); }); }
  if (quote) v.re = quote;
  if (!keep([...out(), {key, uid: user.uid, v}])) { say('폰 저장 공간이 꽉 차서 못 보냈어요. 글은 그대로 두었어요.'); return; }
  draw(key, v); days(); text.value = ''; localStorage.removeItem(DRAFT); pics = []; setQuote(null); paintPics(); grow(); toEnd(true); flush(true);
});
text.addEventListener('input', () => { grow(); ready(); try { localStorage.setItem(DRAFT, text.value); } catch (_) {} });
text.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover: hover) and (pointer: fine)').matches) { e.preventDefault(); box.requestSubmit(); } });
async function add(files) { for (const f of [...files].slice(0, 10 - pics.length)) { try { pics.push(await shrink(f)); paintPics(); } catch (x) { say(x.message); } } }
$('file').addEventListener('change', async e => { await add(e.target.files); e.target.value = ''; });
text.addEventListener('paste', e => { const f = [...(e.clipboardData?.files || [])].filter(x => x.type.startsWith('image/')); if (f.length) { e.preventDefault(); add(f); } });

/* ---------- 알림 줄 · 사진 크게 ---------- */
let noticeOk = null;
function say(t, go, ok, later) { $('noticeText').textContent = t; $('noticeGo').hidden = !go; $('noticeGo').textContent = go || ''; noticeOk = ok || null; $('noticeNo').textContent = later || (go ? '나중에' : '닫기'); $('notice').hidden = false; }
$('noticeGo').onclick = () => { $('notice').hidden = true; noticeOk?.(); };
$('noticeNo').onclick = () => { $('notice').hidden = true; try { sessionStorage.setItem('talk-later', '1'); } catch (_) {} };
function view(d) { $('big').src = d; $('viewer').hidden = false; history.pushState({photo: 1}, ''); $('viewNo').focus(); }
$('viewNo').onclick = $('viewer').onclick = () => { if (!$('viewer').hidden) history.back(); };
addEventListener('popstate', () => { $('viewer').hidden = true; });
$('needs').onclick = () => $('sheet').showModal(); $('sheetNo').onclick = () => $('sheet').close();
$('sheet').addEventListener('click', e => { if (e.target === $('sheet')) $('sheet').close(); });
$('quoteNo').onclick = () => setQuote(null); $('down').onclick = () => toEnd(true);
list.addEventListener('scroll', () => { if (atEnd()) wasEnd = true; else if (list.scrollTop < lastTop - 2) wasEnd = false; lastTop = list.scrollTop; if (atEnd()) { unseen = 0; markSeen(); } downBtn(); }, {passive: true});
$('older').onclick = async () => { const b = $('older'); b.disabled = true; b.textContent = '불러오는 중'; try { const o = await store.older(oldest), h = list.scrollHeight - list.scrollTop; o.forEach(([k, m]) => draw(k, m)); if (o.length) oldest = o[0][0]; days(); list.scrollTop = list.scrollHeight - h; b.hidden = o.length < PAGE; b.textContent = '이전 글 더 보기'; } catch (_) { b.textContent = '못 불러왔어요 · 다시 누르기'; } b.disabled = false; };

let shown = '';
function markSeen() { if (document.hidden || !user || !loaded || !atEnd()) return; const last = [...rows.keys()].filter(k => rows.get(k).m.by === 'lead').sort().pop(); if (last && last > shown) { shown = last; store.seen(user.uid, last); } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { status(); markSeen(); flush(); } });

/* ---------- 깔기 · 폰 알림 ---------- */
const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
let install = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); install = e; if (loaded) offer(); });
const phone = () => matchMedia('(pointer: coarse)').matches;
addEventListener('appinstalled', () => { install = null; say(phone() ? '폰에 깔렸어요. 이제 홈 화면 아이콘으로 열면 돼요.' : 'PC에 깔렸어요.'); });
async function offer() {
  if (sessionStorage.getItem('talk-later')) return;
  if (install && !installed()) return say(phone() ? '홈 화면에 앱으로 깔 수 있어요.' : '이 PC에 앱으로 깔 수 있어요.', phone() ? '폰에 깔기' : 'PC에 깔기', async () => { const p = install; install = null; p.prompt(); });
  if (!phone() || !user) return;
  // 폰에 남은 표시만 믿지 않는다. 서버에서 이 폰이 빠졌는데 켜진 줄 알았던 적이 있다(2026-12-29).
  const id = localStorage.getItem('mumutori-push-device-v1') || '', on = /^d_[a-f0-9]{32}$/.test(id) && window.Notification?.permission === 'granted';
  let push = on; if (on) try { push = await store.pushOn(user.uid, id); } catch (_) { return; }
  if (!push) say('이 폰은 답 알림이 꺼져 있어요. 운영홈 설정에서 [알림 받기]를 한 번 누르면 켜져요.', '켜러 가기', () => { location.href = '/mumutori-dashboard/settings.html#app-push-settings'; });
}

/* ---------- 들어오기 ---------- */
function gate(title, t, login) { $('gate').hidden = false; box.hidden = true; list.hidden = true; $('gateTitle').textContent = title; $('gateText').textContent = t; $('login').hidden = !login; }
$('login').onclick = async () => { const b = $('login'); b.disabled = true; try { await store.login(); } catch (e) { $('gateText').textContent = e.message || '로그인을 마치지 못했어요. 다시 눌러 주세요.'; } b.disabled = false; };
function denied() { gate('이 계정으로는 볼 수 없어요', '운영홈에 들어가는 구글 계정으로 다시 로그인해 주세요.', true); $('login').onclick = async () => { await store.logout(); try { await store.login(); } catch (e) { $('gateText').textContent = e.message; } }; }
function enter(u) {
  stop?.(); stop = null; user = u; rows.clear(); log.replaceChildren(); loaded = false; oldest = '';
  if (!u) return gate('총괄이랑 이야기하는 앱이에요', '운영홈에 들어가는 구글 계정으로 한 번만 로그인하면 돼요.', true);
  $('gate').hidden = true; list.hidden = false; box.hidden = false; grow();
  stop = store.messages((key, m) => {
    if (key === null) { loaded = true; $('older').hidden = m < PAGE; oldest = [...rows.keys()].sort()[0] || ''; for (const o of out()) if (o.uid === user.uid && !rows.has(o.key)) draw(o.key, {...o.v, wait: false, fail: true}); days(); toEnd(); markSeen(); offer(); flush(true); return; }
    if (!m || typeof m !== 'object') return;
    const known = rows.has(key), end = atEnd(); draw(key, m);
    if (!loaded) return; days();
    if (!known) { if (end || m.by !== 'lead') toEnd(true); else { unseen++; downBtn(); } markSeen(); } else if (end) toEnd();
  }, denied);
  store.watch('leadRead', v => { leadRead = String(v || ''); for (const [k, r] of rows) if (r.m.by !== 'lead' && !r.m.wait && !r.m.fail) { const s = r.li.querySelector('.read'); if (s) s.textContent = k <= leadRead ? '총괄이 읽음' : ''; } });
  store.watch('needs', v => { needs = v || {}; paintNeeds(); }); store.watch('todo', v => { todo = v || {}; paintNeeds(); }); store.watch('watchAt', v => { watchAt = +v || 0; status(); });
  store.pc(v => { pcAt = Date.parse(v) || 0; status(); }); store.online(v => { if (online && !v) offAt = Date.now(); online = v; clearTimeout(enter.t); enter.t = setTimeout(status, v ? 0 : 9200); if (v) flush(true); });
}
text.value = localStorage.getItem(DRAFT) || ''; ready(); setTimeout(grow, 0);
gate('', '', false); store.onUser(enter);
if ('serviceWorker' in navigator && !window.__TALK_TEST__) {
  navigator.serviceWorker.register('sw.js', {scope: './', updateViaCache: 'none'}).catch(() => {});
  // 알림은 운영홈 앱이 받아서 이 앱을 연다 → 운영홈 쪽 알림 코드도 새것으로 맞춰 둔다.
  navigator.serviceWorker.getRegistration('/mumutori-dashboard/').then(r => r?.update()).catch(() => {});
}
