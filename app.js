{
const API = 'https://api.quran.com/api/v4/';
const QDC = 'https://api.qurancdn.com/api/qdc/';
const VERSE_AUDIO = 'https://verses.quran.com/';
const WORD_AUDIO = 'https://audio.qurancdn.com/';
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clean = s => String(s || '').replace(/<sup[^>]*>.*?<\/sup>/g, '').replace(/<[^>]+>/g, '').trim();
const store = {get(k, d){try{return localStorage.getItem(k) ?? d}catch{return d}}, set(k, v){try{localStorage.setItem(k, v)}catch{}}};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

const S = {timings: [], chapters: [], ch: 0, verses: [], ru: null, i: 0, word: -1, rec: +store.get('rec', 7), cache: {}};
const aud = $('aud'), wAud = $('wordAud');
aud.playbackRate = +store.get('rate', 1);

async function getJSON(url){
  for (let t = 0; t < 3; t++){
    try { const r = await fetch(url); if (r.ok) return await r.json(); } catch {}
    await new Promise(r => setTimeout(r, 600 * (t + 1)));
  }
  throw new Error('net');
}

/* ---------- список сур ---------- */
async function loadChapters(){
  try {
    const d = await getJSON(API + 'chapters?language=ru');
    S.chapters = d.chapters;
    renderGrid('');
    route();
  } catch { $('surahs').innerHTML = '<li class="empty">Нет связи с quran.com. Проверь интернет и обнови страницу.</li>'; }
}
function renderGrid(q){
  q = q.trim().toLowerCase();
  const list = S.chapters.filter(c => !q || String(c.id) === q || c.name_simple.toLowerCase().includes(q) ||
    c.translated_name.name.toLowerCase().includes(q) || c.name_arabic.includes(q));
  $('surahs').innerHTML = list.length ? list.map(c => `<li><a href="#s-${c.id}">
    <span class="num"><b>${c.id}</b></span>
    <span><span class="nm">${esc(c.name_simple)}</span><span class="info">${esc(c.translated_name.name)} · ${c.verses_count} аятов · ${c.revelation_place === 'makkah' ? 'Мекка' : 'Медина'}</span></span>
    <span class="arn" lang="ar">${esc(c.name_arabic)}</span></a></li>`).join('') : '<li class="empty">Ничего не нашлось</li>';
}
$('q').addEventListener('input', e => renderGrid(e.target.value));

/* ---------- чтецы ---------- */
async function loadReciters(){
  try {
    const d = await getJSON(QDC + 'audio/reciters?locale=ru');
    $('reciter').innerHTML = d.reciters.map(r => `<option value="${+r.id}">${esc(r.translated_name?.name || r.name)}${r.style?.name ? ' · ' + esc(r.style.name) : ''}</option>`).join('');
  } catch { $('reciter').innerHTML = '<option value="7">Mishari Rashid al-`Afasy</option>'; }
  $('reciter').value = S.rec;
}
$('reciter').addEventListener('change', async e => {
  S.rec = +e.target.value; store.set('rec', S.rec);
  const was = !aud.paused; aud.pause();
  if (S.ch){ await loadAudio(S.ch); seekVerse(S.i); if (was) play(); }
});
/* одна запись на всю суру + разметка аятов и слов: без пауз между аятами */
async function loadAudio(ch){
  S.timings = []; aud.removeAttribute('src');
  try {
    const d = await getJSON(`${QDC}audio/reciters/${S.rec}/audio_files?chapter=${ch}&segments=true`);
    const f = d.audio_files[0];
    S.timings = f.verse_timings.map(v => ({a: v.timestamp_from, b: v.timestamp_to, segs: (v.segments || []).filter(x => x.length >= 3).map(x => ({k: x[0] - 1, a: x[1], b: x[2]}))}));
    aud.src = f.audio_url;
  } catch {}
}
$('rate').value = String(aud.playbackRate);
$('rate').addEventListener('change', e => { aud.playbackRate = +e.target.value; store.set('rate', e.target.value); });

/* ---------- сура ---------- */
async function loadSurah(ch, start = 0, force = false){
  const c = S.chapters.find(x => x.id === ch); if (!c) return;
  show('read');
  $('sName').textContent = c.name_simple + ' · ' + c.translated_name.name;
  $('sMeta').textContent = `Сура ${c.id} · ${c.verses_count} аятов · ${c.revelation_place === 'makkah' ? 'мекканская' : 'мединская'}`;
  $('sAr').textContent = c.name_arabic;
  document.title = c.name_simple + ' — QuranBilim';
  if (S.ch !== ch || force){
    S.ch = ch; S.verses = []; stop();
    $('ayah').textContent = 'Загружаю…'; $('list').innerHTML = '';
    const key = ch;
    try {
      if (!S.cache[key]){
        let p = 1, all = [];
        while (p){
          const d = await getJSON(`${API}verses/by_chapter/${ch}?words=true&word_fields=text_uthmani&translations=45&per_page=50&page=${p}`);
          all = all.concat(d.verses); p = d.pagination.next_page;
        }
        S.cache[key] = all;
      }
      S.verses = S.cache[key];
    } catch { $('ayah').textContent = 'Нет связи с quran.com'; return; }
    await loadAudio(ch);
    if (S.ch !== ch) return;
    renderList();
  }
  seekVerse(Math.min(Math.max(start, 0), S.verses.length - 1));
}
const words = v => v.words.filter(w => w.char_type_name === 'word');
/* транскрипция: латиница quran.com -> кириллица */
const CY = [['sh','ш'],['kh','х'],['gh','г'],['th','с'],['dh','з'],['ya','я'],['yā','я̄'],['yu','ю'],['yū','ю̄'],
  ['ā','а̄'],['ī','ӣ'],['ū','ӯ'],['ḥ','х'],['ṣ','с'],['ḍ','д'],['ṭ','т'],['ẓ','з'],['ʿ','ъ'],['ʾ','ъ'],
  ['a','а'],['i','и'],['u','у'],['e','е'],['o','о'],['b','б'],['t','т'],['j','дж'],['d','д'],['r','р'],['z','з'],['s','с'],
  ['f','ф'],['q','к'],['k','к'],['l','л'],['m','м'],['n','н'],['h','х'],['w','в'],['y','й'],['g','г'],['p','п'],['v','в'],['c','к'],['x','кс']];
function cyr(lat){
  let s = String(lat || '').toLowerCase().replace(/'/g, ''), out = '';
  for (let i = 0; i < s.length;){
    const m = CY.find(([a]) => s.startsWith(a, i));
    if (m){ out += m[1]; i += m[0].length; } else { out += s[i]; i++; }
  }
  return out.replace(/ал-/g, 'аль-').replace(/(^|[\s-])л-/g, '$1ль-');
}
const trl = w => cyr(w.transliteration?.text);
const kul = vi => clean(S.verses[vi]?.translations?.[0]?.text);

function renderList(){
  $('list').innerHTML = S.verses.map((v, i) => `<li data-i="${i}"><span class="k">${esc(v.verse_key)}</span>
    <div><p class="a" lang="ar" dir="rtl">${esc(words(v).map(w => w.text_uthmani).join(' '))}</p>
    <p class="r">${esc(words(v).map(trl).join(' '))}</p>
    <p class="t">${esc(clean(v.translations?.[0]?.text))}</p></div></li>`).join('');
}
$('list').addEventListener('click', e => {
  const li = e.target.closest('li[data-i]'); if (!li) return;
  seekVerse(+li.dataset.i); scrollTo({top: 0, behavior: reduced ? 'auto' : 'smooth'}); if (aud.paused) play();
});

function setVerse(i){
  S.i = i; S.word = -1;
  $('textpane').scrollTop = 0; $('beam').classList.remove('on');
  const v = S.verses[i], ws = words(v);
  $('vKey').textContent = `Аят ${v.verse_number} из ${S.verses.length}`;
  $('ayah').className = 'ayah' + (ws.length > 28 ? ' long' : ws.length > 14 ? ' mid' : '');
  $('ayah').innerHTML = ws.map((w, k) => `<span class="w" data-k="${k}">${esc(w.text_uthmani)}</span>`).join(' ') +
    ` <span class="end">﴿${esc(v.verse_number.toLocaleString('ar-EG'))}﴾</span>`;
  $('trl').innerHTML = ws.map((w, k) => `<span class="tw" data-k="${k}">${esc(trl(w))}</span>`).join(' ');
  $('mBig').innerHTML = kul(i).split(/\s+/).map(x => `<span class="rw">${esc(x)}</span>`).join(' ');
  $('mBig').className = 'm-big' + (kul(i).length > 220 ? ' long' : kul(i).length > 90 ? ' mid' : '');
  showMeaning(-1);
  document.querySelectorAll('.list li').forEach(li => li.classList.toggle('cur', +li.dataset.i === i));
  history.replaceState(null, '', `#s-${S.ch}-${v.verse_number}`);
  fxVerse();
  S.rep = 1; hifzSync(); applyHide(); bmSync(); jset('qb-last', {ch: S.ch, v: v.verse_number});
}
/* переход к аяту вручную: показываем и ставим запись на его начало */
function seekVerse(i){
  setVerse(i);
  const tm = S.timings[i];
  if (tm){ const go = () => { try { aud.currentTime = tm.a / 1000; } catch {} }; aud.readyState ? go() : aud.addEventListener('loadedmetadata', go, {once: true}); }
}
/* перевод Кулиева загорается по ходу чтения: доля прочитанных арабских слов = доля русских */
function showMeaning(k){
  const ws = words(S.verses[S.i]), rw = document.querySelectorAll('#mBig .rw');
  if (k < 0){ rw.forEach(el => el.classList.remove('lit', 'now')); $('mAr').textContent = ''; $('mTr').textContent = ''; return; }
  const upto = Math.ceil((k + 1) / ws.length * rw.length), from = Math.floor(k / ws.length * rw.length);
  rw.forEach((el, j) => { el.classList.toggle('lit', j < upto); el.classList.toggle('now', j >= from && j < upto); });
  $('mAr').textContent = ws[k].text_uthmani;
  $('mTr').textContent = trl(ws[k]);
}
function setWord(k){
  if (k === S.word) return;
  S.word = k;
  document.querySelectorAll('#ayah .w').forEach((el, j) => { el.classList.toggle('on', j === k); el.classList.toggle('done', k >= 0 && j < k); });
  document.querySelectorAll('#trl .tw').forEach((el, j) => el.classList.toggle('on', j === k));
  if (k >= 0) showMeaning(k);
  fxWord(k);
  placeBeam();
}
function placeBeam(){
  const b = $('beam'), el = S.word >= 0 && document.querySelector(`#ayah .w[data-k="${S.word}"]`);
  if (!el){ b.classList.remove('on'); return; }
  b.style.left = (el.offsetLeft + el.offsetWidth * .1) + 'px'; b.style.width = (el.offsetWidth * .8) + 'px'; b.style.top = (el.offsetTop + el.offsetHeight * .92) + 'px';
  b.classList.add('on');
  const tp = $('textpane'), r = el.getBoundingClientRect(), pr = tp.getBoundingClientRect();
  if (r.top < pr.top + 10 || r.bottom > pr.bottom - 20) tp.scrollBy({top: r.top - pr.top - pr.height * .3, behavior: reduced ? 'auto' : 'smooth'});
}
addEventListener('resize', () => placeBeam());
function wordClick(e){
  const w = e.target.closest('.w,.tw'); if (!w) return;
  const k = +w.dataset.k, ws = words(S.verses[S.i]);
  document.querySelectorAll(`[data-k="${k}"].hid`).forEach(el => el.classList.add('peek'));
  aud.pause(); setPlayIcon(false);
  setWord(k); showMeaning(k);
  if (ws[k].audio_url){ ensureCtx(); wAud.src = WORD_AUDIO + ws[k].audio_url; wAud.play().catch(() => {}); }
}
$('ayah').addEventListener('click', wordClick);
$('trl').addEventListener('click', wordClick);

/* ---------- воспроизведение ---------- */
let ctx, an, buf;
function ensureCtx(){
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    an = ctx.createAnalyser(); an.fftSize = 256; an.smoothingTimeConstant = .8; buf = new Uint8Array(an.frequencyBinCount);
    ctx.createMediaElementSource(aud).connect(an); ctx.createMediaElementSource(wAud).connect(an); an.connect(ctx.destination);
  } catch { an = null; }
}
function play(){
  if (!aud.src) return;
  ensureCtx(); wAud.pause(); markDay();
  const tm = S.timings[S.i];
  if (tm && (aud.currentTime * 1000 < tm.a - 300 || aud.currentTime * 1000 >= tm.b)) aud.currentTime = tm.a / 1000;
  aud.play().then(() => setPlayIcon(true)).catch(() => setPlayIcon(false));
}
function stop(){ aud.pause(); setPlayIcon(false); }
function setPlayIcon(on){ $('play').textContent = on ? '❚❚' : '▶'; $('play').setAttribute('aria-label', on ? 'Пауза' : 'Слушать'); }
$('play').addEventListener('click', () => aud.paused ? play() : (aud.pause(), setPlayIcon(false)));
$('prev').addEventListener('click', () => step(-1));
$('next').addEventListener('click', () => step(1));
function step(d){
  const n = S.i + d;
  if (n < 0 || n >= S.verses.length) return;
  seekVerse(n);
}
aud.addEventListener('ended', () => {
  if (S.hifz && S.rep < reps() && S.timings[S.i]){ S.rep++; hifzSync(); aud.currentTime = S.timings[S.i].a / 1000; aud.play(); return; }
  setWord(-1);
  if ($('auto').checked && S.ch < 114){ S.autoNext = true; location.hash = 's-' + (S.ch + 1); }
  else setPlayIcon(false);
});
aud.addEventListener('pause', () => setPlayIcon(false));
aud.addEventListener('play', () => setPlayIcon(true));
$('auto').checked = store.get('auto', '1') === '1';
$('auto').addEventListener('change', e => store.set('auto', e.target.checked ? '1' : '0'));
function track(){
  if (aud.paused || !S.verses.length || !S.timings.length) return;
  const t = aud.currentTime * 1000;
  let vi = S.i;
  const cur = S.timings[vi];
  if (cur && S.hifz && t >= cur.b - 40 && t < cur.b + 600 && S.rep < reps()){ S.rep++; hifzSync(); aud.currentTime = cur.a / 1000; setWord(-1); return; }
  if (!cur || t < cur.a - 50 || t >= cur.b){
    if (cur && t >= cur.b && !$('auto').checked){ aud.pause(); setPlayIcon(false); aud.currentTime = cur.b / 1000 - .01; setWord(-1); return; }
    vi = S.timings.findIndex(x => t >= x.a && t < x.b);
    if (vi < 0) return;
    if (vi !== S.i) setVerse(vi);
  }
  const segs = S.timings[vi].segs, n = words(S.verses[vi]).length;
  let k = -1;
  for (const sg of segs) if (t >= sg.a && t < sg.b + 120){ k = sg.k; break; }
  if (k < 0){ const last = segs.filter(sg => sg.a <= t).pop(); k = last ? last.k : -1; }
  if (k >= 0 && k < n) setWord(k);
}
document.addEventListener('keydown', e => {
  if ($('read').hidden || /INPUT|SELECT/.test(e.target.tagName)) return;
  if (e.code === 'Space'){ e.preventDefault(); $('play').click(); }
  if (e.key === 'ArrowLeft') step(1);
  if (e.key === 'ArrowRight') step(-1);
});
/* ---------- закладки, «продолжить», серия дней ---------- */
const jget = (k, d) => { try { return JSON.parse(store.get(k, '')) || d; } catch { return d; } };
const jset = (k, v) => store.set(k, JSON.stringify(v));
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
function markDay(){ const days = jget('qb-days', []); const t = today(); if (days[days.length - 1] !== t){ days.push(t); jset('qb-days', days.slice(-400)); } }
function streak(){
  const days = new Set(jget('qb-days', [])); let n = 0; const d = new Date();
  if (!days.has(today())) d.setDate(d.getDate() - 1);
  for (;;){ const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; if (!days.has(k)) break; n++; d.setDate(d.getDate() - 1); }
  return n;
}
const bmList = () => jget('qb-bm', []);
const vkey = () => S.verses[S.i]?.verse_key;
function bmSync(){ const on = bmList().includes(vkey()); $('bmBtn').setAttribute('aria-pressed', on); $('bmBtn').textContent = on ? '★ В закладках' : '☆ В закладки';
  const set = new Set(bmList()); document.querySelectorAll('.list li').forEach(li => li.classList.toggle('bm', set.has(S.verses[+li.dataset.i]?.verse_key))); }
$('bmBtn').addEventListener('click', () => { const k = vkey(); if (!k) return; let l = bmList(); l = l.includes(k) ? l.filter(x => x !== k) : [k, ...l]; jset('qb-bm', l.slice(0, 200)); bmSync(); });
const plural = (n, a, b, c) => n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c;
function renderMine(){
  const last = jget('qb-last', null), bms = bmList(), st = streak(), box = $('mine');
  if (!last && !bms.length && !st){ box.hidden = true; return; }
  const c = last && S.chapters.find(x => x.id === last.ch);
  box.innerHTML = (c ? `<a class="cont" href="#s-${c.id}-${last.v}"><span><small>Продолжить чтение</small><b>${esc(c.name_simple)}, аят ${last.v}</b></span><span class="nc-go">›</span></a>` : '') +
    `<div class="streak"><small>Серия чтения</small><b>${st}</b> ${plural(st, 'день', 'дня', 'дней')} подряд</div>` +
    (bms.length ? `<div class="bms"><span>Закладки:</span>${bms.slice(0, 30).map(k => { const [a, b] = k.split(':'); const ch = S.chapters.find(x => x.id === +a); return `<a class="chip" href="#s-${+a}-${+b}">${esc(ch ? ch.name_simple : a)} ${esc(k)}</a>`; }).join('')}</div>` : '');
  box.hidden = false;
}

/* ---------- заучивание ---------- */
S.hifz = false; S.rep = 1;
const reps = () => +$('hReps').value;
function hifzSync(){ $('hCount').textContent = `Повтор ${S.rep} из ${reps()}`; }
function applyHide(){
  const lvl = S.hifz ? +$('hHide').value : 0;
  document.querySelectorAll('#ayah .w, #trl .tw').forEach(el => { const k = +el.dataset.k; el.classList.toggle('hid', lvl === 2 || (lvl === 1 && k % 2 === 1)); el.classList.remove('peek'); });
}
$('hifzBtn').addEventListener('click', () => { S.hifz = !S.hifz; $('hifzBtn').setAttribute('aria-pressed', S.hifz); $('hifzBar').hidden = !S.hifz; S.rep = 1; hifzSync(); applyHide(); store.set('qb-hifz', S.hifz ? '1' : '0'); });
$('hReps').addEventListener('change', () => { store.set('qb-reps', $('hReps').value); hifzSync(); });
$('hHide').addEventListener('change', () => { store.set('qb-hide', $('hHide').value); applyHide(); });
$('hReps').value = store.get('qb-reps', '5'); $('hHide').value = store.get('qb-hide', '0');
if (store.get('qb-hifz', '0') === '1'){ S.hifz = true; $('hifzBtn').setAttribute('aria-pressed', 'true'); $('hifzBar').hidden = false; }

/* ---------- тафсир ас-Саади ---------- */
const tafCache = {};
$('tafBtn').addEventListener('click', async () => {
  const k = vkey(); if (!k) return;
  $('tafSheet').hidden = false; $('tafTitle').textContent = `Тафсир к аяту ${k}`; $('tafText').textContent = 'Загружаю…';
  try {
    if (!tafCache[k]){ const d = await getJSON(`${API}tafsirs/170/by_ayah/${k}`); tafCache[k] = d.tafsir; }
    const t = tafCache[k], keys = Object.keys(t.verses || {});
    if (keys.length > 1) $('tafTitle').textContent = `Тафсир к аятам ${keys[0]}–${keys[keys.length - 1].split(':')[1]}`;
    const doc = new DOMParser().parseFromString(String(t.text || '').replace(/<\/p>|<br\s*\/?>/gi, '\n\n'), 'text/html');
    $('tafText').textContent = (doc.body.textContent || '').replace(/\n{3,}/g, '\n\n').trim() || 'Для этого аята тафсира нет.';
  } catch { $('tafText').textContent = 'Нет связи с quran.com. Попробуй ещё раз.'; }
});
$('tafClose').addEventListener('click', () => { $('tafSheet').hidden = true; });
$('tafSheet').addEventListener('click', e => { if (e.target === $('tafSheet')) $('tafSheet').hidden = true; });
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('tafSheet').hidden = true; });

/* ---------- цвет фона ---------- */
function setTheme(t){
  if (t === 'night') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  store.set('qb-theme', t);
  document.querySelectorAll('.sw').forEach(b => b.setAttribute('aria-pressed', b.dataset.t === t));
}
document.querySelectorAll('.sw').forEach(b => b.addEventListener('click', () => setTheme(b.dataset.t)));
setTheme(store.get('qb-theme', 'night'));

/* ---------- 99 имён Аллаха ---------- */
let NAMES = null, nIdx = -1, nAll = false;
async function renderNames(){
  if (!NAMES){ try { NAMES = await (await fetch('data/names.json')).json(); } catch { $('ngrid').innerHTML = '<li class="empty">Не удалось загрузить имена</li>'; return; } }
  if ($('ngrid').children.length === NAMES.length) return;
  $('ngrid').innerHTML = NAMES.map(([ar, tr, ru, ds], i) => `<li><button class="ncard" data-n="${i}">
    <span class="nnum">${i + 1}</span><span class="nar" lang="ar" dir="rtl">${esc(ar)}</span>
    <span class="ntr">${esc(tr)}</span><span class="nru">${esc(ru)}</span><span class="nds">${esc(ds)}</span><span class="nplay">▶ послушать</span></button></li>`).join('');
}
function playName(i){
  document.querySelectorAll('.ncard.on').forEach(c => c.classList.remove('on'));
  if (i < 0 || !NAMES || i >= NAMES.length){ nIdx = -1; nAll = false; $('namesAll').textContent = '▶ Слушать все подряд'; return; }
  nIdx = i; const c = document.querySelector(`.ncard[data-n="${i}"]`); c?.classList.add('on');
  if (nAll) c?.scrollIntoView({block: 'center', behavior: reduced ? 'auto' : 'smooth'});
  ensureCtx(); aud.pause(); wAud.src = `data/names/${String(i + 1).padStart(2, '0')}.mp3`; wAud.play().catch(() => {});
}
$('ngrid').addEventListener('click', e => { const c = e.target.closest('.ncard'); if (!c) return; nAll = false; $('namesAll').textContent = '▶ Слушать все подряд'; playName(+c.dataset.n); });
$('namesAll').addEventListener('click', () => {
  if (nAll){ nAll = false; wAud.pause(); playName(-1); return; }
  nAll = true; $('namesAll').textContent = '❚❚ Остановить'; playName(nIdx >= 0 && nIdx < 98 ? nIdx : 0);
});
wAud.addEventListener('ended', () => { if (nAll && !$('names').hidden){ setTimeout(() => nAll && playName(nIdx + 1), 700); } else if (!$('names').hidden) document.querySelectorAll('.ncard.on').forEach(c => c.classList.remove('on')); });
$('prevS').addEventListener('click', () => { if (S.ch > 1) location.hash = 's-' + (S.ch - 1); });
$('nextS').addEventListener('click', () => { if (S.ch < 114) location.hash = 's-' + (S.ch + 1); });
$('toList').addEventListener('click', () => { location.hash = ''; });

/* ---------- магия: космос на фоне, образ аята, призрачное слово, золотая пыль ---------- */
const fx = $('fx'), fc = fx.getContext('2d'), sky = $('sky'), sc = sky.getContext('2d');
let lvl = 0, motes = [], floaters = [], FW = 0, FH = 0, SW = 0, SH = 0;
const GOLD = a => `rgba(232,195,114,${a})`;
const ease = x => x <= 0 ? 0 : x >= 1 ? 1 : x < .5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;

/* образ по смыслу аята: ищем в переводе Кулиева, иначе образ суры, иначе космос */
const NB = '(?:^|[^а-яё])';
const RULES = [
  ['whale', /кит[аоуе]?(?:[^а-яё]|$)|рыб[аыуе]|юнус|зун-нун|чрев/], ['ship', /ковчег|корабл|нух[аеуо]?(?:[^а-яё]|$)/],
  ['parted', /расступ|рассек.*мор|путь.*мор/], ['snake', /зме[йяию]|посох/], ['birds', /птиц|стая|стаями|абабил/],
  ['web', /паук|паутин/], ['ants', /муравь/], ['bees', /пчел|пчёл/], ['fire', /огон|огн[яеёю]|пламен|пламя|геенн|преисподн/],
  ['palm', /пальм|финик|смоковниц|олив|деревь|дерево/], ['garden', /сад[ыауе]?(?:[^а-яё]|$)|садов|райск|ручь|рек[иа]/],
  ['thunder', /дожд|ливн|облак|гром|молни|туч/], ['parted', /муса.*мор/], ['sea', /мор[еяю]|морск|вод[аыуеой]|волн/],
  ['sun', /солнц/], ['moon', /луна|луны|луну|месяц/], ['stars', /звезд|звёзд|созвезд/], ['night', /ноч[ьию]/],
  ['dawn', /рассвет|заря|зари|утр[оа]/], ['light', /свет[аоем]?(?:[^а-яё]|$)|светильник|сиян|лампад/],
  ['mountain', new RegExp(NB + 'гор(?:а|ы|у|е|ам|ами|ах)?(?:[^а-яё]|$)|скал')], ['cube', /кааб|запретн[а-я]* мечет|хадж|паломни/],
  ['book', /писани|книг|свит[ко]|скрижал|коран/], ['cracks', /сотряс|землетряс|в трубу|судн[ыо][йм] д|день воскрес|час наступ/],
  ['wind', /ветер|ветр[аыуе]/], ['smoke', /дым/], ['iron', /желез/], ['cosmos', /небес|небо|небе|вселенн|миров/]
];
const MOTIF_OF = {};
const MAP = {moon: [54], sun: [91, 81], stars: [53, 86, 85], night: [92, 97, 17, 73, 74], dawn: [89, 113, 93, 100], light: [24],
  mountain: [52, 7], ship: [11, 71], whale: [10, 68], cave: [18], garden: [55, 56, 76, 95, 47], iron: [57], book: [96, 98, 1, 2, 3],
  thunder: [13], smoke: [44], wind: [51, 77], cube: [106, 22, 48], dunes: [46], hourglass: [103, 102], cracks: [99, 101, 69, 56],
  birds: [105], web: [29], ants: [27], bees: [16], fire: [111, 104], parted: [26, 20, 28]};
for (const [m, ids] of Object.entries(MAP)) for (const id of ids) MOTIF_OF[id] = m;
const MOTIF_RU = {moon: 'луна', sun: 'солнце', stars: 'звёзды', night: 'ночь', dawn: 'рассвет', light: 'свет', mountain: 'горы',
  sea: 'вода', cave: 'пещера', garden: 'райские сады', iron: 'железо', pen: 'калам', thunder: 'дождь и гром', smoke: 'дым', orbits: 'небесные орбиты',
  wind: 'ветер', cube: 'Кааба', dunes: 'барханы', hourglass: 'время', cracks: 'потрясение', rosette: 'орнамент', whale: 'кит', ship: 'ковчег',
  parted: 'расступившееся море', snake: 'посох и змей', birds: 'птицы', web: 'паутина', ants: 'муравьи', bees: 'пчёлы', fire: 'огонь',
  palm: 'пальма', book: 'Писание', cosmos: 'небеса'};
function pickMotif(){
  const t = kul(S.i).toLowerCase();
  for (const [m, re] of RULES) if (re.test(t)) return m;
  return MOTIF_OF[S.ch] || 'cosmos';
}
const M = {cur: 'cosmos', prev: '', t: -1e9};

function size(){
  const r = Math.min(devicePixelRatio || 1, 2);
  SW = innerWidth; SH = innerHeight; sky.width = SW * r; sky.height = SH * r; sc.setTransform(r, 0, 0, r, 0, 0);
  FW = fx.clientWidth; FH = fx.clientHeight; fx.width = FW * r; fx.height = FH * r; fc.setTransform(r, 0, 0, r, 0, 0);
  buildCosmos();
}
const ro = new ResizeObserver(size); ro.observe(document.body); ro.observe($('stage'));

/* ---- космос: галактика, туманности, планеты, звёзды ---- */
let gal = [], stars = [], shoot = null, hue = 230, hueT = 230;
function buildCosmos(){
  gal = [];
  const n = Math.min(1600, Math.round(SW * SH / 900));
  for (let i = 0; i < n; i++){
    const arm = i % 3, d = Math.random() ** .7, a = arm * 2.094 + d * 5.2 + (Math.random() - .5) * .55 / (d + .2);
    gal.push({d, a, s: Math.random() * 1.3 + .2, c: Math.random()});
  }
  stars = Array.from({length: Math.round(SW * SH / 5000)}, () => ({x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + .2, p: Math.random() * 6, z: Math.random()}));
}
function planet(x, y, r, h, ring, ts){
  const g = sc.createRadialGradient(x - r * .4, y - r * .4, r * .1, x, y, r);
  g.addColorStop(0, `hsla(${h},70%,72%,.95)`); g.addColorStop(.55, `hsla(${h + 20},55%,38%,.9)`); g.addColorStop(1, `hsla(${h + 40},60%,10%,.95)`);
  const glow = sc.createRadialGradient(x, y, r * .9, x, y, r * 1.8); glow.addColorStop(0, `hsla(${h},80%,70%,.18)`); glow.addColorStop(1, 'hsla(0,0%,0%,0)');
  sc.fillStyle = glow; sc.fillRect(x - r * 2, y - r * 2, r * 4, r * 4);
  if (ring){ sc.save(); sc.translate(x, y); sc.rotate(-.35); sc.strokeStyle = `hsla(${h + 30},60%,80%,.35)`; sc.lineWidth = r * .08;
    sc.beginPath(); sc.ellipse(0, 0, r * 1.9, r * .45, 0, Math.PI, Math.PI * 2); sc.stroke(); sc.restore(); }
  sc.fillStyle = g; sc.beginPath(); sc.arc(x, y, r, 0, 7); sc.fill();
  for (let b = -2; b <= 2; b++){ sc.strokeStyle = `hsla(${h},40%,85%,.06)`; sc.lineWidth = r * .07; sc.beginPath(); sc.ellipse(x, y + b * r * .3, r * Math.sqrt(1 - (b * .3) ** 2) * .98, r * .06, 0, 0, Math.PI * 2); sc.stroke(); }
  if (ring){ sc.save(); sc.translate(x, y); sc.rotate(-.35); sc.strokeStyle = `hsla(${h + 30},60%,80%,.45)`; sc.lineWidth = r * .08;
    sc.beginPath(); sc.ellipse(0, 0, r * 1.9, r * .45, 0, 0, Math.PI); sc.stroke(); sc.restore(); }
}
function drawCosmos(ts){
  hue += (hueT - hue) * .01;
  const sy = scrollY * .15;
  sc.clearRect(0, 0, SW, SH);
  const neb = [[.22, .28, .55, hue], [.8, .7, .6, hue + 60], [.55, .1, .45, hue - 40]];
  for (const [x, y, r, h] of neb){ const X = x * SW + Math.sin(ts / 9000 + x * 5) * 40, Y = y * SH + Math.cos(ts / 11000 + y * 5) * 30 - sy * .5, R = r * Math.max(SW, SH);
    const g = sc.createRadialGradient(X, Y, 0, X, Y, R); g.addColorStop(0, `hsla(${h},70%,45%,.16)`); g.addColorStop(.5, `hsla(${h + 25},70%,30%,.07)`); g.addColorStop(1, 'hsla(0,0%,0%,0)');
    sc.fillStyle = g; sc.fillRect(0, 0, SW, SH); }
  const gx = SW * .78, gy = SH * .24 - sy, gr = Math.min(SW, SH) * .32, rot = ts / 60000;
  const core = sc.createRadialGradient(gx, gy, 0, gx, gy, gr * .35); core.addColorStop(0, 'rgba(255,236,200,.55)'); core.addColorStop(1, 'rgba(255,200,150,0)');
  const rd = document.body.classList.contains('reading');
  if (!rd){ sc.fillStyle = core; sc.fillRect(gx - gr, gy - gr, gr * 2, gr * 2); }
  for (const p of gal){ const a = p.a + rot * (1.4 - p.d), x = gx + Math.cos(a) * p.d * gr, y = gy + Math.sin(a) * p.d * gr * .45;
    sc.globalAlpha = rd ? .35 : 1;
    sc.fillStyle = p.c < .5 ? `rgba(200,215,255,${.75 - p.d * .5})` : p.c < .8 ? `rgba(255,220,170,${.7 - p.d * .5})` : `hsla(${hue + 40},90%,75%,${.6 - p.d * .4})`;
    sc.fillRect(x, y, p.s, p.s); }
  sc.globalAlpha = 1;
  for (const s of stars){ sc.globalAlpha = .2 + .5 * Math.abs(Math.sin(ts / (1200 + s.z * 900) + s.p)); sc.fillStyle = '#e6ecff'; sc.fillRect(s.x * SW, (s.y * SH - sy * s.z + SH) % SH, s.r, s.r); }
  sc.globalAlpha = 1;
  planet(SW * .1 + Math.sin(ts / 20000) * 14, SH * .82 - sy * 1.3 + Math.cos(ts / 17000) * 10, Math.min(SW, SH) * .07, hue + 150, true, ts);
  planet(SW * .92 + Math.cos(ts / 23000) * 10, SH * .68 - sy * .8, Math.min(SW, SH) * .028, hue - 60, false, ts);
  if (!shoot && Math.random() < .004) shoot = {x: Math.random() * SW, y: Math.random() * SH * .4, life: 1};
  if (shoot){ const L = 120, x = shoot.x + (1 - shoot.life) * 500, y = shoot.y + (1 - shoot.life) * 220; const g = sc.createLinearGradient(x, y, x - L, y - L * .44);
    g.addColorStop(0, `rgba(255,255,255,${shoot.life})`); g.addColorStop(1, 'rgba(255,255,255,0)'); sc.strokeStyle = g; sc.lineWidth = 1.5; sc.beginPath(); sc.moveTo(x, y); sc.lineTo(x - L, y - L * .44); sc.stroke();
    if ((shoot.life -= .02) <= 0) shoot = null; }
}

/* ---- рисунки на сцене: координаты от -1 до 1 ---- */
const B = () => fc.beginPath(), K = () => fc.stroke();
const ell = (x, y, rx, ry, rot = 0) => { B(); fc.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); K(); };
const waves = (t, y0, n, amp, gap = .08) => { for (let i = 0; i < n; i++){ B(); for (let x = -1.6; x <= 1.6; x += .04){ const y = y0 + i * gap + Math.sin(x * 5 + t / 900 + i * 1.3) * amp * (1 - i * .1); x === -1.6 ? fc.moveTo(x, y) : fc.lineTo(x, y); } fc.globalAlpha *= .85; K(); } };
const U = {
  whale(t){
    fc.save(); fc.translate(Math.sin(t / 3000) * .05, Math.sin(t / 1700) * .04); fc.rotate(Math.sin(t / 2400) * .04);
    B(); fc.moveTo(-.95, .02); fc.bezierCurveTo(-.9, -.38, -.15, -.48, .42, -.2); fc.bezierCurveTo(.6, -.12, .72, -.1, .82, -.2); K();
    B(); fc.moveTo(-.95, .02); fc.bezierCurveTo(-.85, .3, .1, .36, .5, .06); fc.lineTo(.82, -.14); K();
    const ft = Math.sin(t / 700) * .08;
    B(); fc.moveTo(.82, -.2); fc.quadraticCurveTo(.95, -.35 + ft, 1.18, -.48 + ft); fc.quadraticCurveTo(1.02, -.3 + ft, 1.2, -.12 + ft); fc.quadraticCurveTo(.98, -.16, .82, -.14); K();
    B(); fc.moveTo(-.95, .02); fc.quadraticCurveTo(-.7, .12, -.48, .08); K();
    for (let i = 0; i < 6; i++){ B(); fc.moveTo(-.8 + i * .1, .14 + i * .012); fc.quadraticCurveTo(-.5 + i * .12, .26, -.2 + i * .1, .24 - i * .02); K(); }
    ell(-.6, -.06, .025, .025);
    B(); fc.moveTo(-.25, .18); fc.quadraticCurveTo(-.12, .5 + Math.sin(t / 800) * .05, .04, .26); K();
    const sp = (t / 1600) % 1;
    for (let j = -2; j <= 2; j++){ B(); fc.moveTo(-.55, -.4); fc.quadraticCurveTo(-.55 + j * .06, -.7 * sp - .4, -.55 + j * .16 * sp, -.62 * sp - .35); fc.globalAlpha *= 1; K(); }
    fc.restore();
    for (let i = 0; i < 8; i++){ const k = ((t / 3000 + i * .37) % 1); ell(-.3 + Math.sin(i * 9) * .9, .7 - k * 1.5, .02 + i % 3 * .01, .02 + i % 3 * .01); }
  },
  ship(t){
    waves(t, .32, 5, .05);
    fc.save(); fc.translate(0, Math.sin(t / 1300) * .03); fc.rotate(Math.sin(t / 1600) * .05);
    B(); fc.moveTo(-1, -.02); fc.bezierCurveTo(-.75, .38, .75, .38, 1, -.02); fc.closePath(); K();
    for (let k = 1; k < 4; k++){ B(); fc.moveTo(-.95 + k * .06, .02 + k * .07); fc.bezierCurveTo(-.6, .3, .6, .3, .95 - k * .06, .02 + k * .07); K(); }
    B(); fc.moveTo(-.5, -.02); fc.lineTo(-.5, -.34); fc.lineTo(.42, -.34); fc.lineTo(.42, -.02); K();
    B(); fc.moveTo(-.6, -.32); fc.lineTo(-.04, -.6); fc.lineTo(.52, -.32); K();
    for (let w = 0; w < 4; w++){ B(); fc.rect(-.38 + w * .2, -.24, .08, .08); K(); }
    fc.restore();
    for (let i = 0; i < 40; i++){ const x = (Math.sin(i * 77.1) * 1.5), y = ((t / 900 + i * .21) % 1) * 2.2 - 1.3; B(); fc.moveTo(x, y); fc.lineTo(x - .03, y + .1); fc.globalAlpha = .35; K(); fc.globalAlpha = 1; }
  },
  birds(t){
    for (let i = 0; i < 16; i++){ const row = Math.floor(i / 2), side = i % 2 ? 1 : -1, s = .07 + (i % 3) * .015;
      const x = ((t / 9000 + .5) % 1) * 3 - 1.5 - row * .14, y = -.2 + side * row * .07 + Math.sin(t / 900 + i) * .03, f = Math.sin(t / 160 + i * .7) * s * .8;
      B(); fc.moveTo(x - s, y - f * .6); fc.quadraticCurveTo(x - s * .5, y - s * .2 - f, x, y); fc.quadraticCurveTo(x + s * .5, y - s * .2 - f, x + s, y - f * .6); K(); }
  },
  fire(t){
    for (let i = 0; i < 9; i++){ const x = -.6 + i * .15, h = .5 + Math.sin(i * 2.1) * .2 + Math.sin(t / 180 + i * 1.7) * .08, w = .14;
      B(); fc.moveTo(x - w, .6); fc.bezierCurveTo(x - w * 1.2, .6 - h * .5, x + Math.sin(t / 240 + i) * .1, .6 - h * .8, x + Math.sin(t / 200 + i) * .06, .6 - h);
      fc.bezierCurveTo(x + w * .3, .6 - h * .6, x + w * 1.2, .6 - h * .4, x + w, .6); K(); }
    B(); fc.moveTo(-1, .6); fc.lineTo(1, .6); K();
  },
  palm(t){
    const sw = Math.sin(t / 2000) * .05;
    B(); fc.moveTo(.1, .85); fc.bezierCurveTo(.15, .4, -.05, 0, sw, -.35); K();
    for (let k = 0; k < 9; k++){ const y = .8 - k * .13, x = .1 + Math.sin(k * .35) * -.05 + sw * k / 9; B(); fc.moveTo(x - .05, y); fc.lineTo(x + .05, y - .03); K(); }
    for (let f = 0; f < 8; f++){ const a = -Math.PI / 2 + (f - 3.5) * .42 + Math.sin(t / 1500 + f) * .05, L = .55 + (f % 2) * .1;
      B(); fc.moveTo(sw, -.35); const ex = sw + Math.cos(a) * L, ey = -.35 + Math.sin(a) * L * .55 + .25; fc.quadraticCurveTo(sw + Math.cos(a) * L * .5, -.35 + Math.sin(a) * L * .6 - .1, ex, ey); K();
      for (let l = 1; l < 6; l++){ const u = l / 6, px = sw + (ex - sw) * u, py = -.35 + (ey + .35) * u - Math.sin(u * Math.PI) * .1; B(); fc.moveTo(px, py); fc.lineTo(px + .03, py + .07); K(); } }
    for (let d = 0; d < 5; d++) ell(sw - .05 + d * .025, -.28 + (d % 2) * .03, .018, .022);
    B(); fc.moveTo(-1, .85); fc.quadraticCurveTo(0, .78, 1, .85); K();
  },
  parted(t){
    for (const side of [-1, 1]) for (let i = 0; i < 7; i++){ B(); for (let y = -.9; y <= .9; y += .04){ const x = side * (.25 + i * .1) + Math.sin(y * 6 + t / 700 + i) * .025; y === -.9 ? fc.moveTo(x, y) : fc.lineTo(x, y); } K(); }
    B(); fc.moveTo(-.18, .9); fc.quadraticCurveTo(0, 0, -.05, -.9); K(); B(); fc.moveTo(.18, .9); fc.quadraticCurveTo(0, 0, .05, -.9); K();
    for (let i = 0; i < 6; i++){ const y = .8 - ((t / 4000 + i / 6) % 1) * 1.6; ell(Math.sin(y * 2) * .04, y, .012, .012); }
  },
  snake(t){
    B(); fc.moveTo(.45, .85); fc.lineTo(.3, -.8); K(); ell(.3, -.82, .03, .03);
    B(); for (let u = 0; u <= 1; u += .02){ const x = -.9 + u * 1.5, y = .3 + Math.sin(u * 9 - t / 500) * .15 * (1 - u * .4); u ? fc.lineTo(x, y) : fc.moveTo(x, y); } K();
    const hx = .6, hy = .3 + Math.sin(9 - t / 500) * .09; ell(hx + .04, hy, .06, .035); B(); fc.moveTo(hx + .1, hy); fc.lineTo(hx + .18, hy - .02); fc.moveTo(hx + .1, hy); fc.lineTo(hx + .18, hy + .02); K();
  },
  web(t){
    const a0 = Math.sin(t / 3000) * .03;
    for (let i = 0; i < 12; i++){ const a = i / 12 * Math.PI * 2 + a0; B(); fc.moveTo(0, 0); fc.lineTo(Math.cos(a), Math.sin(a) * .9); K(); }
    for (let r = .12; r < 1; r += .1){ B(); for (let i = 0; i <= 12; i++){ const a = i / 12 * Math.PI * 2 + a0, x = Math.cos(a) * r, y = Math.sin(a) * r * .9; i ? fc.quadraticCurveTo(Math.cos(a - .26) * r * .9, Math.sin(a - .26) * r * .81, x, y) : fc.moveTo(x, y); } K(); }
  },
  ants(t){
    B(); fc.moveTo(-1.2, .5); fc.bezierCurveTo(-.4, .1, .3, .8, 1.2, .3); K();
    for (let i = 0; i < 14; i++){ const u = ((t / 12000 + i / 14) % 1); const x = -1.2 + u * 2.4, y = .5 + (-.4 * 3 * u * (1 - u) ** 2 + .3 * 3 * u * u * (1 - u) - .2 * u ** 3) * 1 - .05;
      ell(x, y, .025, .014); ell(x + .035, y, .015, .012); ell(x - .04, y, .02, .013); }
  },
  bees(t){
    const s = .16; for (let q = -3; q <= 3; q++) for (let r = -2; r <= 2; r++){ const x = s * 1.5 * q, y = s * Math.sqrt(3) * (r + q / 2) * .9 + .2; if (Math.hypot(x, y - .2) > .75) continue; B(); for (let i = 0; i <= 6; i++){ const a = i * Math.PI / 3; i ? fc.lineTo(x + Math.cos(a) * s * .95, y + Math.sin(a) * s * .95) : fc.moveTo(x + s * .95, y); } K(); }
    for (let b = 0; b < 6; b++){ const a = t / 1500 + b * 1.05, x = Math.cos(a) * (.7 + b * .05), y = -.45 + Math.sin(a * 1.7) * .25; ell(x, y, .035, .022); const w = Math.abs(Math.sin(t / 40 + b)) * .03 + .01; ell(x - .01, y - .03, .02, w); }
  },
  book(t){
    const o = Math.sin(t / 2500) * .03;
    B(); fc.moveTo(0, .45); fc.bezierCurveTo(-.3, .3, -.6, .38, -.9, .45 + o); fc.lineTo(-.9, -.3 + o); fc.bezierCurveTo(-.6, -.38, -.3, -.3, 0, -.18); K();
    B(); fc.moveTo(0, .45); fc.bezierCurveTo(.3, .3, .6, .38, .9, .45 - o); fc.lineTo(.9, -.3 - o); fc.bezierCurveTo(.6, -.38, .3, -.3, 0, -.18); K();
    B(); fc.moveTo(0, -.18); fc.lineTo(0, .45); K();
    for (let l = 0; l < 6; l++){ const y = -.18 + l * .1; B(); fc.moveTo(-.8, y + o * .5); fc.bezierCurveTo(-.55, y - .06, -.3, y - .02, -.08, y + .06); K(); B(); fc.moveTo(.08, y + .06); fc.bezierCurveTo(.3, y - .02, .55, y - .06, .8, y - o * .5); K(); }
    const g = fc.createRadialGradient(0, -.3, 0, 0, -.3, .9); g.addColorStop(0, GOLD(.25 + lvl * .3)); g.addColorStop(1, GOLD(0)); fc.fillStyle = g; fc.fillRect(-1, -1.2, 2, 1.5);
  },
  cosmos(t){
    const g = fc.createRadialGradient(-.15, -.15, .02, 0, 0, .42); g.addColorStop(0, `hsla(${hue + 20},70%,70%,.5)`); g.addColorStop(1, `hsla(${hue + 60},60%,15%,.35)`);
    fc.fillStyle = g; B(); fc.arc(0, 0, .4, 0, 7); fc.fill(); K();
    for (let i = 1; i <= 4; i++){ const rx = .4 + i * .16, ry = rx * .3; ell(0, 0, rx, ry, -.3); const a = t / (1400 * i) + i * 2;
      const x = Math.cos(a) * rx, y = Math.sin(a) * ry, X = x * Math.cos(-.3) - y * Math.sin(-.3), Y = x * Math.sin(-.3) + y * Math.cos(-.3);
      fc.fillStyle = GOLD(.9); B(); fc.arc(X, Y, .02 + i * .006, 0, 7); fc.fill(); }
  }
};
/* линии-рисунки: тонкое золото, медленное движение */
const ln = (pts, close) => { fc.beginPath(); pts.forEach(([x, y], i) => i ? fc.lineTo(x, y) : fc.moveTo(x, y)); if (close) fc.closePath(); fc.stroke(); };
const circ = (x, y, r) => { fc.beginPath(); fc.arc(x, y, r, 0, Math.PI * 2); fc.stroke(); };
const star8 = (x, y, r, rot) => { for (let k = 0; k < 2; k++){ const pts = []; for (let i = 0; i < 4; i++){ const a = rot + k * Math.PI / 4 + i * Math.PI / 2; pts.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } ln(pts, true); } };
const ridge = (y0, amp, seed, t) => { const p = []; for (let x = -10; x <= FW + 10; x += 14) p.push([x, y0 - Math.abs(Math.sin(x * .004 + seed) * amp + Math.sin(x * .011 + seed * 3) * amp * .35) + Math.sin(t / 3000 + x * .01) * 1.5]); return p; };
const sprinkle = (n, t, seed = 1) => { for (let i = 0; i < n; i++){ const x = (Math.sin(i * 91.7 + seed) * .5 + .5) * FW, y = (Math.sin(i * 47.3 + seed * 7) * .5 + .5) * FH * .7; fc.globalAlpha = .4 + .6 * Math.abs(Math.sin(t / 1200 + i)); star8(x, y, 2 + (i % 3), t / 9000); } fc.globalAlpha = 1; };

const DRAW = {
  moon(t, cx, cy, R){ fc.beginPath(); fc.arc(cx, cy, R * .55, Math.PI * .35, Math.PI * 1.65); const ox = cx + R * .22; fc.arc(ox, cy, R * .45, Math.PI * 1.75, Math.PI * .25, true); fc.closePath(); fc.stroke();
    for (let i = 1; i < 4; i++){ fc.globalAlpha = .5 / i; circ(cx, cy, R * (.55 + i * .13 + Math.sin(t / 2000 + i) * .01)); } fc.globalAlpha = 1; sprinkle(14, t); },
  sun(t, cx, cy, R){ circ(cx, cy, R * .3); circ(cx, cy, R * .34); for (let i = 0; i < 36; i++){ const a = i / 36 * Math.PI * 2 + t / 20000, l = R * (.42 + (i % 2) * .12 + lvl * .15); ln([[cx + Math.cos(a) * R * .4, cy + Math.sin(a) * R * .4], [cx + Math.cos(a) * (R * .4 + l), cy + Math.sin(a) * (R * .4 + l)]]); } },
  stars(t, cx, cy, R){ star8(cx, cy, R * .5, t / 14000); star8(cx, cy, R * .36, -t / 14000); circ(cx, cy, R * .62); sprinkle(26, t, 3); },
  night(t, cx, cy, R){ DRAW.moon(t, cx + R * .6, cy - R * .25, R * .35); ln(ridge(FH * .86, 40, 2, t)); ln(ridge(FH * .93, 26, 5, t)); sprinkle(30, t, 9); },
  dawn(t, cx, cy, R){ const hy = FH * .78, sy = hy - R * .12 - Math.sin(t / 6000) * R * .06; fc.save(); fc.beginPath(); fc.rect(0, 0, FW, hy); fc.clip(); circ(cx, sy, R * .32);
    for (let i = 0; i < 19; i++){ const a = Math.PI + i / 18 * Math.PI; ln([[cx + Math.cos(a) * R * .4, sy + Math.sin(a) * R * .4], [cx + Math.cos(a) * R * 1.2, sy + Math.sin(a) * R * 1.2]]); } fc.restore(); ln([[0, hy], [FW, hy]]); ln(ridge(FH * .9, 14, 1, t)); },
  light(t, cx, cy, R){ const w = R * .7, top = cy - R * .85, base = cy + R * .7; ln([[cx - w, base], [cx - w, cy - R * .1]]); ln([[cx + w, base], [cx + w, cy - R * .1]]);
    fc.beginPath(); fc.moveTo(cx - w, cy - R * .1); fc.quadraticCurveTo(cx - w, top, cx, top - R * .1); fc.quadraticCurveTo(cx + w, top, cx + w, cy - R * .1); fc.stroke();
    ln([[cx, top - R * .1], [cx, cy - R * .25]]); const g = fc.createRadialGradient(cx, cy, 0, cx, cy, R * (.55 + lvl * .4)); g.addColorStop(0, GOLD(.35 + lvl * .4)); g.addColorStop(1, GOLD(0));
    fc.fillStyle = g; fc.fillRect(cx - R, cy - R, R * 2, R * 2); fc.beginPath(); fc.moveTo(cx - R * .14, cy - R * .2); fc.quadraticCurveTo(cx, cy + R * .3, cx + R * .14, cy - R * .2); fc.closePath(); fc.stroke(); },
  mountain(t){ for (let i = 0; i < 4; i++){ fc.globalAlpha = 1 - i * .2; ln(ridge(FH * (.6 + i * .1), 120 - i * 22, i * 2.1, t)); } fc.globalAlpha = 1; },
  sea(t){ for (let i = 0; i < 9; i++){ const y0 = FH * (.45 + i * .06), p = []; for (let x = 0; x <= FW; x += 10) p.push([x, y0 + Math.sin(x * .012 + t / 1400 + i) * (8 + i * 2 + lvl * 20)]); fc.globalAlpha = .3 + i * .08; ln(p); } fc.globalAlpha = 1; },
  cave(t, cx, cy, R){ const base = FH * .9; fc.beginPath(); fc.moveTo(cx - R * 1.1, base); for (let a = 0; a <= 20; a++){ const u = a / 20 * Math.PI; fc.lineTo(cx - Math.cos(u) * R * (1 + Math.sin(a * 2.7) * .05), base - Math.sin(u) * R * 1.25 * (1 + Math.sin(a * 1.9) * .05)); } fc.stroke();
    fc.save(); fc.beginPath(); fc.ellipse(cx, base, R, R * 1.2, 0, Math.PI, 0); fc.clip(); sprinkle(18, t, 4); fc.restore(); ln([[0, base], [FW, base]]); },
  garden(t, cx, cy, R){ for (let v = 0; v < 5; v++){ const x0 = FW * (.1 + v * .2), sway = Math.sin(t / 2500 + v) * 10; fc.beginPath(); fc.moveTo(x0, FH); fc.bezierCurveTo(x0 + sway, FH * .7, x0 - 40 + sway, FH * .5, x0 + sway * 2, FH * (.3 + (v % 2) * .1)); fc.stroke();
      for (let k = 1; k < 6; k++){ const y = FH - k * FH * .12, x = x0 + sway * k / 4 + (k % 2 ? 1 : -1) * 6, d = k % 2 ? 1 : -1; fc.beginPath(); fc.ellipse(x + d * 16, y, 16, 6, d * .5, 0, Math.PI * 2); fc.stroke(); } }
    const p = []; for (let x = 0; x <= FW; x += 10) p.push([x, FH * .94 + Math.sin(x * .02 + t / 900) * 4]); ln(p); },
  iron(t, cx, cy, R){ const s = R * .22; for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++){ const x = cx + s * 1.5 * q, y = cy + s * Math.sqrt(3) * (r + q / 2); if (Math.hypot(x - cx, y - cy) > R * 1.1) continue; const pts = []; for (let i = 0; i < 6; i++){ const a = i * Math.PI / 3 + t / 30000; pts.push([x + Math.cos(a) * s * .95, y + Math.sin(a) * s * .95]); } fc.globalAlpha = 1 - Math.hypot(x - cx, y - cy) / (R * 1.2); ln(pts, true); } fc.globalAlpha = 1; },
  pen(t, cx, cy, R){ for (let i = 0; i < 6; i++){ fc.beginPath(); const y0 = cy - R * .5 + i * R * .2; fc.moveTo(cx - R * 1.3, y0); for (let x = -1.3; x <= 1.3; x += .05) fc.lineTo(cx + x * R, y0 + Math.sin(x * 3 + t / 2200 + i) * R * .08 * Math.cos(x)); fc.stroke(); }
    const a = -.6, px = cx + R * .9, py = cy - R * .7; ln([[px, py], [px + Math.cos(a) * R * .7, py + Math.sin(a) * R * .7]]); },
  thunder(t, cx, cy, R){ for (let c = 0; c < 3; c++){ const y = FH * (.25 + c * .08), x0 = FW * (.15 + c * .2) + Math.sin(t / 5000 + c) * 20; fc.beginPath(); for (let k = 0; k < 5; k++) fc.arc(x0 + k * 34, y - (k % 2) * 10, 22, Math.PI, 0); fc.stroke(); }
    if (lvl > .35){ fc.lineWidth = 1.6; ln([[cx, FH * .35], [cx - 18, FH * .5], [cx + 8, FH * .5], [cx - 14, FH * .7]]); fc.lineWidth = 1; } },
  smoke(t){ for (let i = 0; i < 9; i++){ const x0 = FW * (.1 + i * .1); fc.beginPath(); for (let y = FH; y > FH * .1; y -= 8){ const x = x0 + Math.sin(y * .02 + t / 1500 + i) * (FH - y) * .08; y === FH ? fc.moveTo(x, y) : fc.lineTo(x, y); } fc.globalAlpha = .5; fc.stroke(); } fc.globalAlpha = 1; },
  orbits(t, cx, cy, R){ for (let i = 1; i <= 5; i++){ const rx = R * i * .22, ry = rx * .38; fc.beginPath(); fc.ellipse(cx, cy, rx, ry, -.25, 0, Math.PI * 2); fc.stroke(); const a = t / (1500 * i) + i; fc.beginPath(); fc.arc(cx + Math.cos(a) * rx * Math.cos(-.25) - Math.sin(a) * ry * Math.sin(-.25), cy + Math.cos(a) * rx * Math.sin(-.25) + Math.sin(a) * ry * Math.cos(-.25), 3, 0, 7); fc.fillStyle = GOLD(.8); fc.fill(); } circ(cx, cy, R * .08); },
  wind(t){ for (let i = 0; i < 10; i++){ const y0 = FH * (.15 + i * .08), off = (t / 30 + i * 120) % (FW + 400) - 200; fc.beginPath(); fc.moveTo(off - 200, y0); fc.bezierCurveTo(off - 100, y0 - 20, off, y0 + 20, off + 120, y0); fc.arc(off + 120, y0 - 14, 14, Math.PI / 2, -Math.PI, true); fc.stroke(); } },
  cube(t, cx, cy, R){ const s = R * .32, iso = (x, y, z) => [cx + (x - z) * s * .87, cy + (x + z) * s * .5 - y * s]; const e = [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1], [0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]].map(([x, y, z]) => iso(x - .5, y - .5, z - .5));
    [[0, 1], [1, 2], [2, 3], [3, 0], [4, 5], [5, 6], [6, 7], [7, 4], [0, 4], [1, 5], [2, 6], [3, 7]].forEach(([a, b]) => ln([e[a], e[b]])); ln([iso(.5, .25, -.5), iso(.5, .25, .5), iso(-.5, .25, .5)]);
    for (let r = 1; r <= 3; r++){ fc.beginPath(); fc.ellipse(cx, cy + s * .6, R * (.45 + r * .18), R * (.45 + r * .18) * .35, 0, 0, Math.PI * 2); fc.globalAlpha = .5; fc.stroke(); fc.globalAlpha = 1;
      for (let k = 0; k < 10; k++){ const a = -t / (2500 + r * 900) + k / 10 * Math.PI * 2; fc.beginPath(); fc.arc(cx + Math.cos(a) * R * (.45 + r * .18), cy + s * .6 + Math.sin(a) * R * (.45 + r * .18) * .35, 1.6, 0, 7); fc.fillStyle = GOLD(.7); fc.fill(); } } },
  dunes(t){ for (let i = 0; i < 6; i++){ fc.globalAlpha = .4 + i * .1; const p = []; for (let x = 0; x <= FW; x += 12) p.push([x, FH * (.5 + i * .08) + Math.sin(x * .006 + i * 1.7 + t / 9000) * 30]); ln(p); } fc.globalAlpha = 1; DRAW.sun(t, FW * .8, FH * .22, Math.min(FW, FH) * .18); },
  hourglass(t, cx, cy, R){ const w = R * .45, h = R * .85; ln([[cx - w, cy - h], [cx + w, cy - h], [cx + 6, cy], [cx + w, cy + h], [cx - w, cy + h], [cx - 6, cy]], true); ln([[cx - w - 14, cy - h - 8], [cx + w + 14, cy - h - 8]]); ln([[cx - w - 14, cy + h + 8], [cx + w + 14, cy + h + 8]]);
    for (let i = 0; i < 12; i++){ const y = cy + ((t / 12 + i * 20) % h); fc.beginPath(); fc.arc(cx + Math.sin(i * 7) * 1.5, y, 1.2, 0, 7); fc.fillStyle = GOLD(.8); fc.fill(); } },
  cracks(t, cx, cy, R){ const g = FH * .72; ln([[0, g], [FW, g]]); const sh = lvl * 6; for (let i = 0; i < 7; i++){ let x = FW * (.1 + i * .13), y = g; const p = [[x, y]]; for (let k = 0; k < 6; k++){ x += Math.sin(i * 13 + k * 7) * 18; y += 16 + k * 3; p.push([x + Math.sin(t / 60) * sh, y]); } ln(p); } sprinkle(10, t, 6); },
  rosette(t, cx, cy, R){ const n = 8 + (S.ch % 3) * 2; for (let ring = 0; ring < 3; ring++){ const r = R * (.35 + ring * .28), rot = t / (16000 + ring * 4000) * (ring % 2 ? -1 : 1), pts = [];
      for (let i = 0; i < n * 2; i++){ const a = rot + i * Math.PI / n, rr = i % 2 ? r * .62 : r; pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]); } fc.globalAlpha = 1 - ring * .25; ln(pts, true); circ(cx, cy, r * .62); } fc.globalAlpha = 1; star8(cx, cy, R * .18, t / 8000); }
};



/* ---- живая сцена суры: пейзаж, светило идёт по небу по ходу чтения ---- */
let PP = 0;
function sceneOf(ch){
  const m = MOTIF_OF[ch];
  if (['sea', 'whale', 'ship', 'parted'].includes(m)) return 'sea';
  if (['mountain', 'cave', 'iron', 'cracks'].includes(m)) return 'mount';
  if (['garden', 'palm', 'bees', 'ants'].includes(m)) return 'oasis';
  if (['cosmos', 'stars', 'moon', 'sun', 'night', 'orbits', 'light', 'book'].includes(m)) return ch % 3 ? 'cosmic' : 'dunes';
  return ['dunes', 'sea', 'mount', 'oasis', 'cosmic'][ch % 5];
}
function landPath(kind, base, amp, seed, off){
  fc.beginPath(); fc.moveTo(-10, FH + 10);
  for (let x = -10; x <= FW + 10; x += 6){
    const u = (x + off) * .004;
    let y;
    if (kind === 'mount') y = base - amp * (Math.abs(Math.sin(u * 1.3 + seed)) * .8 + Math.abs(Math.sin(u * 3.1 + seed * 2)) * .35);
    else if (kind === 'sea') y = base + Math.sin(u * 6 + seed + off * .01) * amp * .12;
    else y = base - amp * (Math.sin(u + seed) * .5 + .5) - amp * .3 * Math.sin(u * 2.7 + seed * 3);
    fc.lineTo(x, y);
  }
  fc.lineTo(FW + 10, FH + 10); fc.closePath();
}
function palmSil(x, y, h, ts){
  const sw = Math.sin(ts / 2200 + x) * h * .04;
  fc.beginPath(); fc.moveTo(x - h * .03, y); fc.quadraticCurveTo(x, y - h * .5, x + sw, y - h); fc.lineTo(x + sw + h * .02, y - h); fc.quadraticCurveTo(x + h * .03, y - h * .5, x + h * .03, y); fc.fill();
  for (let f = 0; f < 7; f++){ const a = -Math.PI / 2 + (f - 3) * .5 + Math.sin(ts / 1800 + f) * .05, L = h * (.45 + (f % 2) * .1);
    fc.beginPath(); fc.moveTo(x + sw, y - h); fc.quadraticCurveTo(x + sw + Math.cos(a) * L * .6, y - h + Math.sin(a) * L * .5 - h * .08, x + sw + Math.cos(a) * L, y - h + Math.sin(a) * L * .3 + h * .12);
    fc.quadraticCurveTo(x + sw + Math.cos(a) * L * .55, y - h + Math.sin(a) * L * .3, x + sw, y - h); fc.fill(); }
}
function drawScene(ts){
  if (!S.verses.length) return;
  const n = words(S.verses[S.i]).length || 1, target = (S.i + (S.word + 1) / n) / S.verses.length;
  PP += (target - PP) * .02;
  const kind = sceneOf(S.ch), seed = S.ch * 1.7;
  /* небо сцены: от заката через ночь к рассвету по ходу суры */
  const skyHue = 20 + PP * 300, sky = fc.createLinearGradient(0, 0, 0, FH);
  sky.addColorStop(0, 'rgba(0,0,0,0)'); sky.addColorStop(.55, `hsla(${skyHue},70%,40%,.10)`); sky.addColorStop(1, `hsla(${skyHue + 20},80%,55%,.22)`);
  fc.fillStyle = sky; fc.fillRect(0, 0, FW, FH);
  /* светило */
  const bx = FW * (.1 + .8 * PP), by = FH * .66 - Math.sin(PP * Math.PI) * FH * .44, br = Math.min(FW, FH) * .055, moon = S.ch % 2 === 0;
  const halo = fc.createRadialGradient(bx, by, 0, bx, by, br * 6); halo.addColorStop(0, moon ? 'rgba(210,225,255,.35)' : 'rgba(255,205,140,.4)'); halo.addColorStop(1, 'rgba(0,0,0,0)');
  fc.fillStyle = halo; fc.fillRect(bx - br * 6, by - br * 6, br * 12, br * 12);
  fc.fillStyle = moon ? 'rgba(235,240,255,.9)' : 'rgba(255,226,170,.95)'; fc.beginPath(); fc.arc(bx, by, br, 0, 7); fc.fill();
  if (moon){ fc.globalCompositeOperation = 'destination-out'; fc.beginPath(); fc.arc(bx + br * .45, by - br * .15, br * .9, 0, 7); fc.fill(); fc.globalCompositeOperation = 'source-over'; }
  /* слои земли с золотым контровым светом */
  const layers = kind === 'sea' ? [[.72, 26, .15], [.8, 20, .3], [.9, 14, .55]] : [[.66, FH * .2, .12], [.76, FH * .15, .28], [.88, FH * .1, .5]];
  if (kind === 'cosmic'){
    const R = FW * 1.4, cy = FH * .78 + R;
    const atm = fc.createRadialGradient(FW / 2, cy, R * .98, FW / 2, cy, R * 1.06); atm.addColorStop(0, `hsla(${hue + 30},80%,65%,.35)`); atm.addColorStop(1, 'rgba(0,0,0,0)');
    fc.fillStyle = atm; fc.fillRect(0, 0, FW, FH);
    fc.fillStyle = 'rgba(8,10,26,.92)'; fc.beginPath(); fc.arc(FW / 2, cy, R, 0, 7); fc.fill();
    fc.strokeStyle = GOLD(.35); fc.lineWidth = 1.2; fc.beginPath(); fc.arc(FW / 2, cy, R, Math.PI * 1.2, Math.PI * 1.8); fc.stroke();
  } else layers.forEach(([b, amp, sp], li) => {
    const off = ts * sp * .02 + PP * 400 * sp;
    landPath(kind === 'oasis' ? 'dunes' : kind, FH * b, amp, seed + li * 2, off);
    fc.fillStyle = `rgba(${8 + li * 2},${10 + li * 2},${28 + li * 3},${.75 + li * .1})`; fc.fill();
    fc.strokeStyle = GOLD(.18 + li * .08); fc.lineWidth = 1; fc.stroke();
    if (kind === 'sea'){ for (let k = 0; k < 6; k++){ const y = FH * b + 6 + k * 7, w = 30 - k * 3 + Math.sin(ts / 300 + k) * 8; fc.strokeStyle = moon ? 'rgba(220,230,255,.25)' : GOLD(.3); fc.beginPath(); fc.moveTo(bx - w, y); fc.lineTo(bx + w, y); fc.stroke(); } }
  });
  if (kind === 'oasis'){ fc.fillStyle = 'rgba(6,8,20,.95)'; palmSil(FW * .18, FH * .93, FH * .32, ts); palmSil(FW * .26, FH * .95, FH * .22, ts); palmSil(FW * .84, FH * .94, FH * .28, ts); }
}

/* ---- смена аята и слова ---- */
function fxVerse(){
  const m = pickMotif();
  if (m !== M.cur){ M.prev = M.cur; M.cur = m; M.t = performance.now(); }
  $('motif').textContent = 'Образ: ' + (MOTIF_RU[m] || 'небеса');
  hueT = 200 + (S.ch * 47) % 140;
  for (const id of ['ayah', 'trl', 'mBig']){ const el = $(id); el.classList.remove('enter'); void el.offsetWidth; el.classList.add('enter'); }
  $('ghost').classList.remove('on');
  const now = performance.now();
  floaters = floaters.filter(f => now - f.born < f.life);
  kul(S.i).replace(/[«»,.;:!?()\-]/g, ' ').split(/\s+/).filter(x => x.length > 4).slice(0, 10).forEach((t, k) =>
    floaters.push({text: t, x: .08 + Math.random() * .84, y: .3 + Math.random() * .6, vy: -(.003 + Math.random() * .004), born: now + k * 1100, life: 16000, size: 18 + Math.random() * 16}));
}
function fxWord(k){
  const g = $('ghost');
  if (k < 0){ g.classList.remove('on'); return; }
  g.textContent = words(S.verses[S.i])[k].text_uthmani;
  g.classList.remove('on'); void g.offsetWidth; g.classList.add('on');
}
const ALIAS = {garden: 'palm', dunes: 'sun'}, SOFT = {sea: 1, mountain: 1, smoke: 1, wind: 1, cracks: 1, night: 1, dawn: 1, thunder: 1};
function drawMotif(name, ts, alpha, prog){
  name = ALIAS[name] || name;
  if (!name || alpha <= 0) return;
  if (SOFT[name]) alpha *= .5;
  const cx = FW / 2, cy = FH * .6, R = Math.min(FW * .36, FH * .3);
  fc.save(); fc.globalAlpha = alpha; fc.strokeStyle = GOLD(.42 + lvl * .3); fc.lineJoin = fc.lineCap = 'round'; fc.shadowColor = GOLD(.9); fc.shadowBlur = 10 + lvl * 18;
  if (U[name]){ fc.translate(cx, cy); const s = R * (.94 + .06 * prog); fc.scale(s, s); fc.lineWidth = 1.6 / s; if (prog < 1) fc.setLineDash([prog * 6, 6]); U[name](ts); }
  else { fc.lineWidth = 1.1; if (prog < 1) fc.setLineDash([prog * 2400, 2400]); (DRAW[name] || DRAW.rosette)(ts, cx, cy, R); }
  fc.restore();
}

function frame(ts){
  track();
  let v = 0;
  if (an && (!aud.paused || !wAud.paused)){ an.getByteFrequencyData(buf); for (let j = 2; j < 60; j++) v += buf[j]; v /= 58 * 255; }
  lvl += (v - lvl) * .12;
  drawCosmos(ts);
  if (!$('read').hidden && FW){
    fc.clearRect(0, 0, FW, FH);
    const cx = FW / 2, cy = FH * .48, R = Math.min(FW, FH) * .6;
    const neb = fc.createRadialGradient(cx, cy, 0, cx, cy, R); neb.addColorStop(0, `hsla(${hue},60%,45%,${.12 + lvl * .14})`); neb.addColorStop(.6, GOLD(.03 + lvl * .06)); neb.addColorStop(1, 'rgba(0,0,0,0)');
    fc.fillStyle = neb; fc.fillRect(0, 0, FW, FH);
    drawScene(ts);
    const e = ease((ts - M.t) / 1800), p = ease((ts - M.t - 300) / 2800);
    drawMotif(M.prev, ts, 1 - e, 1);
    drawMotif(M.cur, ts, Math.max(e, .001), Math.max(p, .02));
    fc.textAlign = 'center';
    if (false) for (const f of floaters){ const age = ts - f.born; if (age < 0 || age > f.life) continue; const q = age / f.life, a = Math.sin(q * Math.PI) * .08;
      fc.font = `italic 500 ${f.size}px "Cormorant Garamond", serif`; fc.fillStyle = `rgba(225,230,255,${a})`; fc.fillText(f.text, f.x * FW, (f.y + f.vy * age / 100) * FH); }
    if (!reduced && Math.random() < .05) motes.push({x: Math.random() * FW, y: FH * (.3 + Math.random() * .7), vx: (Math.random() - .5) * .1, vy: -(.08 + Math.random() * .15), life: 1, d: .002 + Math.random() * .002, r: .5 + Math.random() * .8});
    fc.globalCompositeOperation = 'lighter';
    motes = motes.filter(m => (m.life -= m.d) > 0);
    for (const m of motes){ m.x += m.vx + Math.sin(ts / 900 + m.y * .02) * .15; m.y += m.vy; m.vy *= .995;
      const g = fc.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.r * 4); g.addColorStop(0, GOLD(Math.sin(m.life * Math.PI) * .35)); g.addColorStop(1, GOLD(0)); fc.fillStyle = g; fc.fillRect(m.x - m.r * 4, m.y - m.r * 4, m.r * 8, m.r * 8); }
    fc.globalCompositeOperation = 'source-over';
    for (let n = 0; n < 5; n++){ B(); for (let x = 0; x <= FW; x += 8){ const y = FH - 26 + Math.sin(x * (.006 + n * .001) + ts / 1100 + n) * (3 + lvl * 24) * Math.sin(x / FW * Math.PI); x ? fc.lineTo(x, y) : fc.moveTo(x, y); }
      fc.strokeStyle = n % 2 ? GOLD(.08 + lvl * .2) : `hsla(${hue},80%,75%,${.06 + lvl * .15})`; fc.lineWidth = 1; K(); }
  }
  if (!reduced) requestAnimationFrame(frame); else setTimeout(() => requestAnimationFrame(frame), 150);
}
requestAnimationFrame(frame);

/* ---------- маршруты ---------- */
function show(v){ $('tafSheet').hidden = true; $('home').hidden = v !== 'home'; $('read').hidden = v !== 'read'; $('names').hidden = v !== 'names'; document.body.classList.toggle('reading', v === 'read'); }
function route(){
  if (!S.chapters.length) return;
  if (location.hash === '#names'){ stop(); S.ch = 0; show('names'); renderNames(); document.title = '99 имён Аллаха — QuranBilim'; scrollTo(0, 0); return; }
  const m = location.hash.match(/^#s-(\d{1,3})(?:-(\d{1,3}))?$/);
  if (m && +m[1] >= 1 && +m[1] <= 114){
    const auto = S.autoNext; S.autoNext = false;
    loadSurah(+m[1], m[2] ? +m[2] - 1 : 0).then(() => { if (auto) play(); });
    if (!m[2]) scrollTo(0, 0);
  } else { stop(); S.ch = 0; show('home'); renderMine(); document.title = 'QuranBilim — Коран по словам'; }
}
addEventListener('hashchange', route);
loadReciters();
loadChapters();
}
