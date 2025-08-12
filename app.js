// app.js (module) — provider-aware, tests-ready, events disabled, toasts, activity log, math force-bookdrop, confetti

/* ================= Config / Flags ================= */
const CFG = window.__CONFIG__ || { ENV:'dev', USE_EVENTS:false, ENABLE_TESTS:true, CATALOG_ENDPOINT:null };

/* ================= Constants ================= */
const STORAGE_KEYS = {
  inv: 'cbc.inv.v3',
  lastSeen: 'cbc.last.v1',
  bm: 'cbc.bookmarks.v1',
  up: 'cbc.upgrades.v1',
  theme: 'cbc.theme.v1',
  unique: 'cbc.unique.v1',
  log: 'cbc.log.v1'
};

const RARITY_WEIGHT_BASE = { common: 60, uncommon: 25, rare: 10, legendary: 3, seasonal: 2 };
const RARITY_LABEL = { common:'Common', uncommon:'Uncommon', rare:'Rare', legendary:'Legendary', seasonal:'Seasonal' };
const SPINE_COLORS = { common:'var(--c-common)', uncommon:'var(--c-uncommon)', rare:'var(--c-rare)', legendary:'var(--c-legendary)', seasonal:'var(--c-seasonal)' };

const supportsDialog = typeof HTMLDialogElement === 'function' && 'showModal' in HTMLDialogElement.prototype;

/* ================= State ================= */
export const state = {
  inventory: [],
  bookmarks: 0,
  idleIntervalSec: 3600,
  query: '',
  rarityFilter: 'all',
  sortKey: 'time',
  timer: null,
  viewingShare: null,
  upgrades: { nook:false, vault:false, boots:false },
  theme: 'auto',
  uniqueOnly: true,
  log: []
};

/* ================= UI helpers ================= */
export function showToast(msg){
  const host = document.getElementById('toastHost'); if (!host) return;
  const el = document.createElement('div'); el.className = 'toast'; el.textContent = `🍞 ${msg}`;
  host.appendChild(el); setTimeout(()=> el.remove(), 2400);
}
export function logEvent(text){
  const entry = `${new Date().toLocaleTimeString()} — ${text}`;
  state.log.unshift(entry);
  state.log = state.log.slice(0, 30);
  try { localStorage.setItem(STORAGE_KEYS.log, JSON.stringify(state.log)); } catch {}
  const ul = document.getElementById('logList'); if (!ul) return;
  ul.innerHTML = ''; state.log.forEach(line => { const li = document.createElement('li'); li.textContent = line; ul.appendChild(li); });
}
function confettiBurst(){
  const host = document.getElementById('confettiHost'); if (!host) return;
  const colors = ['#ffd166','#ef476f','#06d6a0','#118ab2','#ff9f1c','#c084fc'];
  for (let i=0;i<40;i++){
    const b = document.createElement('div'); b.className='confetti-bit';
    b.style.left = (Math.random()*100)+'vw';
    b.style.background = colors[Math.floor(Math.random()*colors.length)];
    b.style.transform = `translateY(-10px) rotate(${Math.random()*180}deg)`;
    b.style.animationDelay = (Math.random()*200)+'ms';
    host.appendChild(b);
    setTimeout(()=> b.remove(), 1200);
  }
}

/* ================= Core helpers ================= */
function uid(){ return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function rarityWeight(rarity){ return RARITY_WEIGHT_BASE[rarity] ?? 1; }

/* ----- Fallback pool if provider not ready ----- */
export const CATALOG_FALLBACK = [
  { title: "Billy Liar", rarity: "common" },
  { title: "The Stranger", rarity: "uncommon" },
  { title: "The Master and Margarita", rarity: "rare", boost:5 },
  { title: "A Clockwork Orange (Seasonal Edition)", rarity: "seasonal", boost:3 },
  { title: "The Lantern Keeper’s Almanac", rarity: "legendary", boost:10 },
  { title: "Pocket Field Guide to Clouds", rarity: "uncommon" },
];
export function weightedPick(items){
  const weights = items.map(i => RARITY_WEIGHT_BASE[i.rarity] ?? 1);
  const total = weights.reduce((a,b)=>a+b,0);
  let r = Math.random()*total;
  for (let i=0;i<items.length;i++){ r -= weights[i]; if (r<=0) return items[i]; }
  return items[items.length-1];
}

/* ================= Storage & Theme ================= */
function load(){
  try { const raw = localStorage.getItem(STORAGE_KEYS.inv); state.inventory = raw ? JSON.parse(raw) : []; } catch {}
  try { const bm = localStorage.getItem(STORAGE_KEYS.bm); state.bookmarks = bm ? Number(bm) : 0; } catch {}
  try { const up = localStorage.getItem(STORAGE_KEYS.up); state.upgrades = up ? JSON.parse(up) : state.upgrades; } catch {}
  try { const th = localStorage.getItem(STORAGE_KEYS.theme); if (th) state.theme = th; } catch {}
  try { const uq = localStorage.getItem(STORAGE_KEYS.unique); if (uq!==null) state.uniqueOnly = uq === 'true'; } catch {}
  try { const lg = localStorage.getItem(STORAGE_KEYS.log); state.log = lg ? JSON.parse(lg) : []; } catch {}
  applyTheme();
}
function save(){
  localStorage.setItem(STORAGE_KEYS.inv, JSON.stringify(state.inventory));
  localStorage.setItem(STORAGE_KEYS.bm, String(state.bookmarks));
  localStorage.setItem(STORAGE_KEYS.up, JSON.stringify(state.upgrades));
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);
  localStorage.setItem(STORAGE_KEYS.unique, String(state.uniqueOnly));
  localStorage.setItem(STORAGE_KEYS.log, JSON.stringify(state.log));
}
function applyTheme(){
  const root = document.documentElement;
  if (state.theme==='dark'){ root.classList.add('dark'); root.classList.remove('light'); }
  else if (state.theme==='light'){ root.classList.add('light'); root.classList.remove('dark'); }
  else { root.classList.remove('light'); root.classList.remove('dark'); }
}

/* ================= Provider bootstrap ================= */
let CATALOG_PROVIDER = null;

async function initCatalog(){
  try {
    if (CFG.CATALOG_ENDPOINT){
      const { RemoteProvider } = await import('./providers-remote.js');
      CATALOG_PROVIDER = new RemoteProvider(CFG.CATALOG_ENDPOINT);
    } else {
      const { LocalJsonlProvider } = await import('./providers-local-jsonl.js');
      CATALOG_PROVIDER = new LocalJsonlProvider('./catalog/catalog.jsonl', (item)=> rarityWeight(item.rarity));
    }
    await CATALOG_PROVIDER.init();
  } catch (e){
    console.warn('Catalog init failed, using fallback:', e);
    CATALOG_PROVIDER = null;
  }
}

async function spawnBookAsync(){
  let pick;
  try {
    if (CATALOG_PROVIDER) pick = await CATALOG_PROVIDER.sampleWeighted(state);
    else pick = weightedPick(CATALOG_FALLBACK);
  } catch {
    pick = weightedPick(CATALOG_FALLBACK);
  }
  const author = (pick.authors && pick.authors[0]) || pick.author || 'Unknown';
  return {
    id: pick.id || uid(),
    title: pick.title,
    author,
    rarity: pick.rarity,
    flavor: pick.notes || pick.flavor || '',
    boost: pick.boost || 0,
    seasonalTag: (pick.seasonalTags && pick.seasonalTags[0]) || pick.seasonalTag,
    discoveredAt: Date.now()
  };
}

/* ================= Game systems ================= */
function grantBookmarksFor(book){
  const per = { common:1, uncommon:2, rare:5, legendary:10, seasonal:3 }[book.rarity] || 1;
  state.bookmarks += per;
  showToast(`+${per} bookmarks`);
}
function boostPct(){ return state.inventory.reduce((s,b)=>s+(b.boost||0),0); }
function speedMultiplier(){ let m=1; if (state.upgrades.nook) m*=0.95; if (state.upgrades.boots) m*=0.90; return Math.max(0.25, m); }
export function effectiveInterval(){ return Math.round(state.idleIntervalSec * speedMultiplier() * Math.max(.25, 1 - boostPct()/100)); }

export function addDrop(b){
  const isDupe = state.inventory.some(x=>x.title===b.title);
  if (state.uniqueOnly && isDupe){
    grantBookmarksFor(b);
    logEvent(`Duplicate converted → +bookmarks (${b.title})`);
  } else {
    state.inventory.unshift(b);
    state.inventory = state.inventory.slice(0, 500);
    grantBookmarksFor(b);
    logEvent(`New bookdrop: ${b.title} (${RARITY_LABEL[b.rarity]})`);
    if (b.rarity==='legendary') confettiBurst();
  }
}

async function startTimers(){
  if (state.viewingShare) return;
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(async ()=>{
    const b = await spawnBookAsync();
    addDrop(b);
    localStorage.setItem(STORAGE_KEYS.lastSeen, String(Date.now()));
    save(); render();
  }, effectiveInterval()*1000);
}
async function offlineCatchup(){
  if (state.viewingShare) return;
  const now = Date.now();
  const last = Number(localStorage.getItem(STORAGE_KEYS.lastSeen) || now);
  const elapsed = Math.max(0, now - last);
  const dropsMissed = Math.min(50, Math.floor(elapsed / (effectiveInterval()*1000)));
  for (let i=0;i<dropsMissed;i++){
    const b = await spawnBookAsync();
    addDrop(b);
  }
  localStorage.setItem(STORAGE_KEYS.lastSeen, String(now));
}

/* ================= Rendering ================= */
function render(){
  // (Events disabled by flag) — ensure banner/badges are hidden
  const badge = document.getElementById('eventBadge'); if (badge) { badge.style.display='none'; }
  const banner = document.getElementById('nowBanner'); if (banner) { banner.style.display='none'; }

  const titleEl = document.getElementById('libraryTitle'); if (titleEl) titleEl.textContent = state.viewingShare ? 'Shared Library' : 'My Library';
  const hint = document.getElementById('intervalHint'); if (hint) hint.textContent = state.viewingShare ? '' : `New bookdrop in ~${effectiveInterval()}s`;
  const eff = document.getElementById('effectiveInterval'); if (eff) eff.textContent = effectiveInterval();

  const source = state.viewingShare || state.inventory; let list = source.slice();
  const rf = state.rarityFilter, q = state.query.trim().toLowerCase();
  if (rf !== 'all') list = list.filter(b=> b.rarity===rf);
  if (q) list = list.filter(b=> (b.title||'').toLowerCase().includes(q) || (b.author||'').toLowerCase().includes(q));
  if (state.sortKey==='title') list.sort((a,b)=>a.title.localeCompare(b.title));
  if (state.sortKey==='rarity'){ const order=['legendary','rare','seasonal','uncommon','common']; list.sort((a,b)=> order.indexOf(a.rarity)-order.indexOf(b.rarity)); }

  // shelves
  for (let row=0; row<3; row++){
    const el = document.getElementById('shelf'+row); if (!el) continue;
    el.innerHTML = '';
    const slice = list.slice(row*8, row*8+8);
    const emptyMsg = document.getElementById('emptyMsg');
    if (emptyMsg){ if (slice.length===0 && row===0) emptyMsg.style.display='block'; else if (row===0) emptyMsg.style.display='none'; }
    slice.forEach(b=>{
      const s = document.createElement('div'); s.className='spine'; s.style.background = SPINE_COLORS[b.rarity];
      s.innerHTML = `<span>${b.title}</span>`; s.title = `${b.title} — ${RARITY_LABEL[b.rarity]}`;
      el.appendChild(s);
    });
  }

  // collection
  const ul = document.getElementById('collection');
  if (ul){ ul.innerHTML=''; list.slice(0,40).forEach(b=>{
    const li=document.createElement('li');
    li.innerHTML = `<div><span class="badge ${b.rarity}">${RARITY_LABEL[b.rarity]}</span> <b>${b.title}</b><div class="meta">${b.author||'Unknown'}</div></div><div class="meta">${b.boost?`+${b.boost}%`:''}</div>`;
    ul.appendChild(li);
  }); }

  // stats
  const stats = document.getElementById('stats');
  if (stats){ const bp = boostPct(); stats.textContent = `${source.length} books ${state.viewingShare?'in this library':'collected'} • 📑 ${state.bookmarks} bookmarks ${(!state.viewingShare && bp? '• Passive boost: +'+bp+'%':'' )}`; }

  // upgrades buttons
  setUpgrade('upgradeNook','nook',50);
  setUpgrade('upgradeVault','vault',80);
  setUpgrade('upgradeBoots','boots',120);

  // settings
  const uniqueToggle = document.getElementById('uniqueToggle');
  if (uniqueToggle){ uniqueToggle.checked = state.uniqueOnly; }
}
function setUpgrade(id,key,cost){
  const btn = document.getElementById(id); if (!btn) return;
  if (state.upgrades[key]){ btn.textContent='Owned'; btn.disabled=true; btn.classList.add('ghost'); return; }
  btn.textContent = `Buy (${cost} 📑)`; btn.disabled = state.bookmarks < cost; btn.classList.remove('ghost');
  btn.onclick = ()=>{ if (state.bookmarks>=cost){ state.bookmarks-=cost; state.upgrades[key]=true; logEvent(`Purchased ${prettyUpgrade(key)}`); showToast(`Purchased ${prettyUpgrade(key)}!`); save(); render(); startTimers(); } };
}
function prettyUpgrade(k){ return k==='nook'?'Reading Nook':k==='vault'?'Rare Vault':'Scout Boots'; }

/* ================= Force bookdrop (robust) ================= */
function setupForceDelivery(){
  const btn = document.getElementById('forceBtn'); if (!btn) return;
  btn.onclick = ()=>{
    try {
      if (supportsDialog){
        const dlg = document.getElementById('forceDialog'); dlg.showModal();
        const close = document.getElementById('forceClose'); if (close) close.onclick = ()=> dlg.close();
        const pay = document.getElementById('payBookmarks'); if (pay) pay.onclick = async ()=> {
          if (state.bookmarks>=10){ state.bookmarks-=10; await doForce(); dlg.close(); }
          else showToast('Need 10 📑 bookmarks');
        };
        const math = document.getElementById('playMath'); if (math) math.onclick = ()=> { dlg.close(); quickMath(); };
        return;
      }
    } catch {}
    // Fallback
    if (state.bookmarks>=10 && confirm('Spend 10 bookmarks to force a bookdrop?')){ state.bookmarks-=10; doForce(); }
    else quickMath();
  };
}
async function doForce(){
  const b = await spawnBookAsync(); addDrop(b); showToast('Bookdrop forced!'); save(); render();
}
function quickMath(){
  const a = 1 + Math.floor(Math.random()*9);
  const b = 1 + Math.floor(Math.random()*9);
  const op = Math.random() < 0.6 ? '+' : '×';
  const correct = op==='+' ? (a+b) : (a*b);
  const ans = prompt(`Quick Math: ${a} ${op} ${b} = ?`);
  if (ans!==null && Number(ans)===correct) doForce();
  else showToast('Try again!');
}

/* ================= Theme / Install / Share ================= */
function setupThemeToggle(){
  const btn = document.getElementById('themeBtn'); if (!btn) return;
  const cycle = ['auto','dark','light'];
  const label = ()=> btn.textContent = (state.theme==='dark'?'🌙':state.theme==='light'?'🌞':'☕');
  btn.onclick = ()=>{ const i=cycle.indexOf(state.theme); state.theme = cycle[(i+1)%cycle.length]; applyTheme(); save(); label(); };
  label();
}
async function shareMyLibrary(){
  const slim = state.inventory.map(({title,author,rarity,flavor,boost,seasonalTag,discoveredAt})=>({title,author,rarity,flavor,boost,seasonalTag,discoveredAt}));
  const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(slim))));
  const url = new URL(location.href); url.searchParams.set('lib', b64);
  const shareURL = url.toString();
  if (navigator.share){ try { await navigator.share({ title:'My Cozy Library', text:'Check out my library!', url:shareURL }); return; } catch{} }
  try { await navigator.clipboard.writeText(shareURL); showToast('Link copied!'); } catch { prompt('Copy this link:', shareURL); }
}
function setupInstall(){
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferred = e; });
  const btn = document.getElementById('installBtn');
  if (btn) btn.onclick = ()=>{
    if (deferred){ deferred.prompt(); deferred = null; }
    else alert('Tip: Install works best when hosted on HTTPS. iOS: Share → Add to Home Screen.');
  };
}

/* ================= Init ================= */
export const __APP_READY = new Promise((resolve) => {
  window.addEventListener('DOMContentLoaded', async ()=>{
    const lib = new URL(location.href).searchParams.get('lib');
    if (lib){ try{ const json = decodeURIComponent(escape(atob(lib))); const arr = JSON.parse(json); state.viewingShare = arr.map(x=>({...x, id: uid()})); }catch{} }

    load(); render();

    // initial log render
    const logUl = document.getElementById('logList');
    if (logUl){ logUl.innerHTML=''; state.log.forEach(line=>{ const li=document.createElement('li'); li.textContent=line; logUl.appendChild(li); }); }

    await initCatalog();
    await offlineCatchup();
    render();
    startTimers();
    setupInstall();
    setupForceDelivery();
    setupThemeToggle();

    const shareBtn = document.getElementById('shareBtn'); if (shareBtn) shareBtn.onclick = shareMyLibrary;
    const resetBtn = document.getElementById('resetBtn'); if (resetBtn) resetBtn.onclick = ()=>{ localStorage.clear(); location.href = location.pathname; };
    const rSel = document.getElementById('rarityFilter'); if (rSel) rSel.onchange = e=>{ state.rarityFilter = e.target.value; render(); };
    const sSel = document.getElementById('sortKey'); if (sSel) sSel.onchange = e=>{ state.sortKey = e.target.value; render(); };
    const q = document.getElementById('query'); if (q) q.oninput = e=>{ state.query = e.target.value; render(); };

    // SW (https only)
    if (location.protocol.startsWith('http') && 'serviceWorker' in navigator){
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
    }

    resolve(true);
  });
});
