// Cozy Book Collector — Toasts + Quick Math + Live “Happening Now” banner
const STORAGE_KEYS = { inv: 'cbc.inv.v2', lastSeen: 'cbc.last.v1', bm: 'cbc.bookmarks.v1', up: 'cbc.upgrades.v1', theme: 'cbc.theme.v1' };

const RARITY_WEIGHT_BASE = { common: 60, uncommon: 25, rare: 10, legendary: 3, seasonal: 2 };
const RARITY_LABEL = { common:'Common', uncommon:'Uncommon', rare:'Rare', legendary:'Legendary', seasonal:'Seasonal' };
const SPINE_COLORS = { common:'var(--c-common)', uncommon:'var(--c-uncommon)', rare:'var(--c-rare)', legendary:'var(--c-legendary)', seasonal:'var(--c-seasonal)' };

const AUTO_CONVERT_DUPES = true; // duplicates → bookmarks

// Seasonal events (always-on seasonal category boosts)
const EVENTS = [
  { name: 'Spooky Season',    from: m=>({m:9,d:1}),  to: m=>({m:9,d:31}), seasonalBoost: 3 }, // Oct
  { name: 'Beach Reads',      from: m=>({m:5,d:1}),  to: m=>({m:7,d:31}), seasonalBoost: 2 }, // Jun–Aug
  { name: 'Fountain Pen Day', exactFn: date => isFirstFriday(date, 10), seasonalBoost: 2 },    // First Fri of Nov
  { name: 'Independence Day', exact: {m:6,d:4}, seasonalBoost: 4 },                            // Jul 4
  { name: 'Juneteenth',       exact: {m:5,d:19}, seasonalBoost: 4 },                           // Jun 19
];

// “Happening Now” pop-up events (short windows)
// - Book Fair: 1 hour on Fridays at a deterministic pseudo-random hour (per week)
// - Second-Hand Bookstore Trip: Sundays 10–11am
function getHappeningNow(date = new Date()){
  const day = date.getDay(); // 0=Sun
  const hour = date.getHours();

  // Book Fair: Friday only (day=5)
  if (day === 5) {
    const weekSeed = getISOWeekSeed(date);
    const fairHour = weekSeed % 24; // deterministic hour this Friday
    if (hour === fairHour) return 'Book Fair';
  }
  // Second-Hand Bookstore Trip: Sunday 10–11
  if (day === 0 && hour === 10) return 'Second-Hand Bookstore Trip';

  return null;
}

// Small starter catalog
const CATALOG = [
  { title: "Billy Liar", author: "Keith Waterhouse", rarity: "common", flavor: "A daydreamer’s delight from Bowie’s list." },
  { title: "The Stranger", author: "Albert Camus", rarity: "uncommon", flavor: "Sun, sea, and unsettling questions." },
  { title: "The Master and Margarita", author: "Mikhail Bulgakov", rarity: "rare", flavor: "The devil visits Moscow; chaos ensues.", boost: 5 },
  { title: "A Clockwork Orange (Seasonal Edition)", author: "Anthony Burgess", rarity: "seasonal", seasonalTag: "Spooky Season", flavor: "Limited run with eerie endpapers.", boost: 3 },
  { title: "The Lantern Keeper’s Almanac", rarity: "legendary", flavor: "A luminous, lore-bound tome.", boost: 10 },
  { title: "Pocket Field Guide to Clouds", rarity: "uncommon", flavor: "Sketched cirrus and whispered weather." },
];

const supportsDialog = typeof HTMLDialogElement === 'function' && 'showModal' in HTMLDialogElement.prototype;

let state = {
  inventory: [],
  bookmarks: 0,
  idleIntervalSec: 20,
  query: '',
  rarityFilter: 'all',
  sortKey: 'time',
  timer: null,
  viewingShare: null,
  upgrades: { nook:false, vault:false, boots:false },
  theme: 'auto', // 'auto' | 'light' | 'dark'
};

// ------ Toasts ------
function showToast(msg){
  const host = document.getElementById('toastHost');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = `🍞 ${msg}`;
  host.appendChild(el);
  // remove after animation
  setTimeout(()=> { el.remove(); }, 2400);
}

// ------ Helpers ------
function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function rarityWeight(rarity){
  let w = RARITY_WEIGHT_BASE[rarity];
  if (rarity === 'rare' && state.upgrades.vault) w *= 1.05;
  const ev = getActiveEvent();
  if (rarity === 'seasonal' && ev) w *= ev.seasonalBoost || 2;
  return w;
}
function weightedPick(items) {
  const weights = items.map(i => rarityWeight(i.rarity));
  const total = weights.reduce((a,b)=>a+b,0);
  let r = Math.random()*total;
  for (let i=0;i<items.length;i++){ r -= weights[i]; if (r<=0) return items[i]; }
  return items[items.length-1];
}
function encodeInventory(inv){
  const slim = inv.map(({title,author,rarity,flavor,boost,seasonalTag,discoveredAt})=>({title,author,rarity,flavor,boost,seasonalTag,discoveredAt}));
  const json = JSON.stringify(slim);
  return btoa(unescape(encodeURIComponent(json)));
}
function decodeInventory(b64){
  try{
    const json = decodeURIComponent(escape(atob(b64)));
    const arr = JSON.parse(json);
    return arr.map(x => ({...x, id: uid()}));
  }catch{ return null; }
}
function getParam(name){ return new URL(location.href).searchParams.get(name); }
function getISOWeekSeed(d){
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (date.getUTCDay() + 6) % 7; // 0=Mon
  date.setUTCDate(date.getUTCDate() - dayNum + 3); // Thu of this week
  const firstThu = new Date(Date.UTC(date.getUTCFullYear(),0,4));
  const diff = date - firstThu;
  const week = 1 + Math.round(diff / 604800000); // ms in week
  return d.getFullYear() * 100 + week;
}

// Storage & theme
function load() {
  try { const raw = localStorage.getItem(STORAGE_KEYS.inv); state.inventory = raw ? JSON.parse(raw) : []; } catch { state.inventory = []; }
  try { const bm = localStorage.getItem(STORAGE_KEYS.bm); state.bookmarks = bm ? Number(bm) : 0; } catch { state.bookmarks = 0; }
  try { const up = localStorage.getItem(STORAGE_KEYS.up); state.upgrades = up ? JSON.parse(up) : state.upgrades; } catch {}
  try { const theme = localStorage.getItem(STORAGE_KEYS.theme); if (theme) state.theme = theme; } catch {}
  applyTheme();
}
function save() {
  localStorage.setItem(STORAGE_KEYS.inv, JSON.stringify(state.inventory));
  localStorage.setItem(STORAGE_KEYS.bm, String(state.bookmarks));
  localStorage.setItem(STORAGE_KEYS.up, JSON.stringify(state.upgrades));
  localStorage.setItem(STORAGE_KEYS.theme, state.theme);
}

// Books & economy
function spawnBook(){
  const pick = weightedPick(CATALOG);
  return { ...pick, id: uid(), discoveredAt: Date.now() };
}
function grantBookmarksFor(book){
  const per = { common:1, uncommon:2, rare:5, legendary:10, seasonal:3 }[book.rarity] || 1;
  state.bookmarks += per;
  showToast(`+${per} bookmarks`);
}

// Pace
function boostPct(){ return state.inventory.reduce((s,b)=>s+(b.boost||0),0); }
function speedMultiplier(){
  let mult = 1;
  if (state.upgrades.nook) mult *= 0.95;
  if (state.upgrades.boots) mult *= 0.90;
  return Math.max(0.25, mult);
}
function effectiveInterval(){ return Math.round(state.idleIntervalSec * speedMultiplier() * Math.max(.25, 1 - boostPct()/100)); }

// Render
function render(){
  const source = state.viewingShare || state.inventory;
  let list = source.slice();

  if (state.rarityFilter !== 'all') list = list.filter(b=> b.rarity === state.rarityFilter);
  if (state.query.trim()) {
    const q = state.query.toLowerCase();
    list = list.filter(b=> (b.title||'').toLowerCase().includes(q) || (b.author||'').toLowerCase().includes(q));
  }
  if (state.sortKey === 'title') list.sort((a,b)=> a.title.localeCompare(b.title));
  if (state.sortKey === 'rarity') {
    const order = ['legendary','rare','seasonal','uncommon','common'];
    list.sort((a,b)=> order.indexOf(a.rarity) - order.indexOf(b.rarity));
  }

  // seasonal badge (long-running category)
  const ev = getActiveEvent();
  const eventBadge = document.getElementById('eventBadge');
  if (eventBadge) { eventBadge.style.display = ev ? 'inline-block' : 'none'; if (ev) eventBadge.textContent = ev.name; }

  // HAPPENING NOW banner (short windows)
  const live = getHappeningNow();
  const nowBanner = document.getElementById('nowBanner');
  if (nowBanner) { nowBanner.style.display = live ? 'block' : 'none'; if (live) nowBanner.textContent = `Happening Now: ${live}`; }

  const titleEl = document.getElementById('libraryTitle');
  if (titleEl) titleEl.textContent = state.viewingShare ? "Shared Library" : "My Library";
  const hint = document.getElementById('intervalHint');
  if (hint) hint.textContent = state.viewingShare ? "" : `New delivery every ~${effectiveInterval()}s`;
  const eff = document.getElementById('effectiveInterval');
  if (eff) eff.textContent = effectiveInterval();

  // shelves
  for (let row=0; row<3; row++){
    const el = document.getElementById('shelf'+row);
    if (!el) continue;
    el.innerHTML = '';
    const slice = list.slice(row*8, row*8+8);
    const emptyMsg = document.getElementById('emptyMsg');
    if (emptyMsg){
      if (slice.length === 0 && row===0) emptyMsg.style.display = 'block';
      else if (row===0) emptyMsg.style.display = 'none';
    }
    slice.forEach(b => {
      const spine = document.createElement('div');
      spine.className = 'spine';
      spine.style.background = SPINE_COLORS[b.rarity];
      spine.innerHTML = `<span>${b.title}</span>`;
      spine.title = `${b.title} — ${RARITY_LABEL[b.rarity]}`;
      spine.onclick = ()=> openBookDialog(b);
      el.appendChild(spine);
    });
  }

  // collection list
  const ul = document.getElementById('collection');
  if (ul){
    ul.innerHTML = '';
    list.slice(0, 40).forEach(b=>{
      const li = document.createElement('li');
      const left = document.createElement('div');
      const badge = `<span class="${'badge ' + b.rarity}">${RARITY_LABEL[b.rarity]}</span>`;
      left.innerHTML = `${badge} <b>${b.title}</b><div class="meta">${b.author || 'Unknown'}</div>`;
      const right = document.createElement('div');
      right.className = 'meta';
      right.textContent = b.boost ? `+${b.boost}%` : '';
      li.appendChild(left); li.appendChild(right);
      ul.appendChild(li);
    });
  }

  const stats = document.getElementById('stats');
  if (stats){
    const src = state.viewingShare ? 'in this library' : 'collected';
    const bp = boostPct();
    stats.textContent = `${source.length} books ${src} • 📑 ${state.bookmarks} bookmarks ${(!state.viewingShare && bp ? '• Passive boost: +' + bp + '%' : '')}`;
  }

  setUpgradeButton('upgradeNook', 'nook', 50);
  setUpgradeButton('upgradeVault', 'vault', 80);
  setUpgradeButton('upgradeBoots', 'boots', 120);
}
function setUpgradeButton(id, key, cost){
  const btn = document.getElementById(id);
  if (!btn) return;
  if (state.upgrades[key]) {
    btn.textContent = 'Owned';
    btn.disabled = true;
    btn.classList.add('ghost');
  } else {
    btn.textContent = `Buy (${cost} 📑)`;
    btn.disabled = state.bookmarks < cost;
    btn.classList.remove('ghost');
    btn.onclick = ()=>{
      if (state.bookmarks >= cost){
        state.bookmarks -= cost;
        state.upgrades[key] = true;
        showToast(`Purchased ${prettyUpgradeName(key)}!`);
        save(); render(); startTimers();
      }
    };
  }
}
function prettyUpgradeName(k){ return k==='nook'?'Reading Nook':k==='vault'?'Rare Vault':'Scout Boots'; }

// Book dialog (alerts on browsers without <dialog>)
function openBookDialog(b){
  const dlg = document.getElementById('bookDialog');
  if (!dlg || !supportsDialog){
    alert(`${b.title}\n${b.author || 'Unknown'}\n${b.flavor || ''}\n${b.boost ? `Boost: +${b.boost}%` : ''}`);
    return;
  }
  document.getElementById('dlgTitle').textContent = b.title;
  document.getElementById('dlgMeta').textContent = `${b.author || 'Unknown'} • ${new Date(b.discoveredAt).toLocaleString()}`;
  document.getElementById('dlgFlavor').textContent = b.flavor || '';
  const rb = document.getElementById('dlgRarity'); rb.className = 'rarity-badge ' + b.rarity; rb.textContent = RARITY_LABEL[b.rarity];
  const boost = document.getElementById('dlgBoost'); boost.textContent = b.boost ? `This book grants a passive speed boost of +${b.boost}%` : 'A pleasant addition to your shelves.';
  dlg.showModal();
}
const dlgCloseBtn = document.getElementById('dlgClose');
if (dlgCloseBtn) dlgCloseBtn.onclick = ()=> {
  const dlg = document.getElementById('bookDialog');
  if (dlg && dlg.close) dlg.close();
};

// Timers
function startTimers(){
  if (state.viewingShare) return;
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(()=>{
    const b = spawnBook();
    if (AUTO_CONVERT_DUPES && state.inventory.some(x => x.title === b.title)){
      grantBookmarksFor(b); // toast inside
    } else {
      state.inventory.unshift(b);
      grantBookmarksFor(b); // toast inside
      state.inventory = state.inventory.slice(0, 500);
    }
    localStorage.setItem(STORAGE_KEYS.lastSeen, String(Date.now()));
    save(); render();
  }, effectiveInterval()*1000);
}
function offlineCatchup(){
  if (state.viewingShare) return;
  const now = Date.now();
  const last = Number(localStorage.getItem(STORAGE_KEYS.lastSeen) || now);
  const elapsed = Math.max(0, now - last);
  const dropsMissed = Math.min(50, Math.floor(elapsed / (effectiveInterval()*1000)));
  if (dropsMissed > 0){
    for (let i=0;i<dropsMissed;i++) {
      const b = spawnBook();
      if (AUTO_CONVERT_DUPES && state.inventory.some(x => x.title === b.title)){
        grantBookmarksFor(b);
      } else {
        state.inventory.unshift(b);
        grantBookmarksFor(b);
      }
    }
    state.inventory = state.inventory.slice(0, 500);
  }
  localStorage.setItem(STORAGE_KEYS.lastSeen, String(now));
}

// Force Delivery: 10 bookmarks OR quick math
function setupForceDelivery(){
  const forceBtn = document.getElementById('forceBtn');
  if (!forceBtn) return;

  const handler = ()=>{
    if (supportsDialog){
      const dialog = document.getElementById('forceDialog');
      const closeBtn = document.getElementById('forceClose');
      const payBtn = document.getElementById('payBookmarks');
      const mathBtn = document.getElementById('playMath');
      dialog.showModal();
      if (closeBtn) closeBtn.onclick = ()=> dialog.close();
      if (payBtn) payBtn.onclick = ()=>{
        if (state.bookmarks >= 10){
          state.bookmarks -= 10; doForceDelivery(); dialog.close(); save(); render();
        } else showToast('Need 10 📑 bookmarks');
      };
      if (mathBtn) mathBtn.onclick = ()=> { dialog.close(); quickMathChallenge(); };
    } else {
      // Fallback path
      if (state.bookmarks >= 10 && confirm('Spend 10 bookmarks to force a delivery?')){
        state.bookmarks -= 10; doForceDelivery(); save(); render();
      } else {
        quickMathChallenge();
      }
    }
  };
  forceBtn.onclick = handler;
}

function doForceDelivery(){
  const b = spawnBook();
  if (AUTO_CONVERT_DUPES && state.inventory.some(x => x.title === b.title)){
    grantBookmarksFor(b);
  } else {
    state.inventory.unshift(b);
    grantBookmarksFor(b);
    state.inventory = state.inventory.slice(0, 500);
  }
  showToast('Delivery forced!');
  save(); render();
}

// ---- QUICK MATH (replaces sudoku) ----
// Commented out sudoku code intentionally.
// function openSudoku(){ ... }

function quickMathChallenge(){
  // random easy + or × with small numbers
  const a = 1 + Math.floor(Math.random()*9);
  const b = 1 + Math.floor(Math.random()*9);
  const op = Math.random() < 0.6 ? '+' : '×';
  const correct = op === '+' ? (a+b) : (a*b);
  const answer = prompt(`Quick Math: ${a} ${op} ${b} = ?`);
  if (answer !== null && Number(answer) === correct){
    doForceDelivery();
  } else {
    showToast('Try again!');
  }
}

// Theme & events
function applyTheme(){
  const root = document.documentElement;
  if (state.theme === 'dark') { root.classList.add('dark'); root.classList.remove('light'); }
  else if (state.theme === 'light') { root.classList.add('light'); root.classList.remove('dark'); }
  else { root.classList.remove('light'); root.classList.remove('dark'); }
}
function setupThemeToggle(){
  const btn = document.getElementById('themeBtn');
  if (!btn) return;
  btn.onclick = ()=>{
    const order = ['auto','dark','light'];
    const i = order.indexOf(state.theme);
    state.theme = order[(i+1)%order.length];
    applyTheme(); save();
    btn.textContent = (state.theme==='dark'?'🌙':state.theme==='light'?'🌞':'☕');
  };
  btn.textContent = (state.theme==='dark'?'🌙':state.theme==='light'?'🌞':'☕');
}
function getActiveEvent(date = new Date()){
  const m = date.getMonth(), d = date.getDate();
  for (const e of EVENTS){
    if (e.exact){ if (m===e.exact.m && d===e.exact.d) return e; continue; }
    if (e.exactFn && e.exactFn(date)) return e;
    if (e.from && e.to){
      const f = e.from(m), t = e.to(m);
      const afterStart = (m>f.m) || (m===f.m && d>=f.d);
      const beforeEnd  = (m<t.m) || (m===t.m && d<=t.d);
      if (afterStart && beforeEnd) return e;
    }
  }
  return null;
}
function isFirstFriday(date, monthIndex){
  const y = date.getFullYear();
  const first = new Date(y, monthIndex, 1);
  const day = first.getDay(); // 0..6
  const offset = (5 - day + 7) % 7; // Friday=5
  const firstFriday = 1 + offset;
  return date.getMonth()===monthIndex && date.getDate()===firstFriday;
}

function init(){
  const lib = getParam('lib');
  if (lib){ const dec = decodeInventory(lib); if (dec) state.viewingShare = dec; }

  load();
  offlineCatchup();
  render();
  startTimers();
  setupInstall();
  setupForceDelivery();
  setupThemeToggle();

  const shareBtn = document.getElementById('shareBtn');
  if (shareBtn) shareBtn.onclick = shareMyLibrary;
  const resetBtn = document.getElementById('resetBtn');
  if (resetBtn) resetBtn.onclick = ()=>{ localStorage.clear(); location.href = location.pathname; };
  const rf = document.getElementById('rarityFilter');
  if (rf) rf.onchange = (e)=>{ state.rarityFilter = e.target.value; render(); };
  const sk = document.getElementById('sortKey');
  if (sk) sk.onchange = (e)=>{ state.sortKey = e.target.value; render(); };
  const q = document.getElementById('query');
  if (q) q.oninput = (e)=>{ state.query = e.target.value; render(); };

  // refresh the “Happening Now” banner each minute
  setInterval(()=> render(), 60_000);

  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
}
window.addEventListener('DOMContentLoaded', init);
