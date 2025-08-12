// Cozy Book Collector — Vanilla JS with Espresso Dark Mode, Bookmarks, Upgrades, Events, Sudoku
const STORAGE_KEYS = { inv: 'cbc.inv.v2', lastSeen: 'cbc.last.v1', bm: 'cbc.bookmarks.v1', up: 'cbc.upgrades.v1', theme: 'cbc.theme.v1' };

const RARITY_WEIGHT_BASE = { common: 60, uncommon: 25, rare: 10, legendary: 3, seasonal: 2 };
const RARITY_LABEL = { common:'Common', uncommon:'Uncommon', rare:'Rare', legendary:'Legendary', seasonal:'Seasonal' };
const SPINE_COLORS = { common:'var(--c-common)', uncommon:'var(--c-uncommon)', rare:'var(--c-rare)', legendary:'var(--c-legendary)', seasonal:'var(--c-seasonal)' };

const AUTO_CONVERT_DUPES = true; // ✅ auto-convert duplicates into bookmarks

// Seasonal events (local dates)
const EVENTS = [
  { name: 'Spooky Season',    from: m=>({m:9,d:1}),  to: m=>({m:9,d:31}), seasonalBoost: 3 }, // Oct
  { name: 'Beach Reads',      from: m=>({m:5,d:1}),  to: m=>({m:7,d:31}), seasonalBoost: 2 }, // Jun–Aug
  { name: 'Fountain Pen Day', exactFn: date => isFirstFriday(date, 10), seasonalBoost: 2 },    // First Fri of Nov
  { name: 'Independence Day', exact: {m:6,d:4}, seasonalBoost: 4 },                            // Jul 4
  { name: 'Juneteenth',       exact: {m:5,d:19}, seasonalBoost: 4 },                           // Jun 19
];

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

function spawnBook(){
  const pick = weightedPick(CATALOG);
  return { ...pick, id: uid(), discoveredAt: Date.now() };
}
function grantBookmarksFor(book){
  const per = { common:1, uncommon:2, rare:5, legendary:10, seasonal:3 }[book.rarity] || 1;
  state.bookmarks += per;
}

function boostPct(){ return state.inventory.reduce((s,b)=>s+(b.boost||0),0); }
function speedMultiplier(){
  let mult = 1;
  if (state.upgrades.nook) mult *= 0.95;
  if (state.upgrades.boots) mult *= 0.90;
  return Math.max(0.25, mult);
}
function effectiveInterval(){ return Math.round(state.idleIntervalSec * speedMultiplier() * Math.max(.25, 1 - boostPct()/100)); }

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

  const ev = getActiveEvent();
  const eventBadge = document.getElementById('eventBadge');
  if (eventBadge){
    if (ev) { eventBadge.style.display = 'inline-block'; eventBadge.textContent = ev.name; }
    else { eventBadge.style.display = 'none'; }
  }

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
        save(); render(); startTimers();
      }
    };
  }
}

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

function startTimers(){
  if (state.viewingShare) return;
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(()=>{
    const b = spawnBook();
    if (AUTO_CONVERT_DUPES && state.inventory.some(x => x.title === b.title)){
      // convert duplicate into bookmarks
      grantBookmarksFor(b);
    } else {
      state.inventory.unshift(b);
      grantBookmarksFor(b);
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

// Force Delivery: pay or sudoku, with dialog fallback
function setupForceDelivery(){
  const forceBtn = document.getElementById('forceBtn');
  if (!forceBtn) return;

  if (!supportsDialog){
    // Fallback: quick confirm/prompt path
    forceBtn.onclick = ()=>{
      if (state.bookmarks >= 10 && confirm('Spend 10 bookmarks to force a delivery?')){
        state.bookmarks -= 10; doForceDelivery();
      } else {
        openSudokuFallback();
      }
      save(); render();
    };
    return;
  }

  const dialog = document.getElementById('forceDialog');
  const closeBtn = document.getElementById('forceClose');
  const payBtn = document.getElementById('payBookmarks');
  const sudokuBtn = document.getElementById('playSudoku');

  forceBtn.onclick = ()=> dialog.showModal();
  if (closeBtn) closeBtn.onclick = ()=> dialog.close();
  if (payBtn) payBtn.onclick = ()=>{
    if (state.bookmarks >= 10){
      state.bookmarks -= 10;
      doForceDelivery();
      dialog.close();
      save(); render();
    } else {
      alert('Not enough bookmarks (need 10). Try Sudoku!');
    }
  };
  if (sudokuBtn) sudokuBtn.onclick = ()=>{
    dialog.close();
    openSudoku();
  };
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
  save(); render();
}

// Minimal 4×4 Sudoku (valid Latin solution)
const SUDOKU = {
  puzzle: [
    [0, 0, 3, 4],
    [3, 4, 0, 0],
    [0, 0, 4, 2],
    [2, 1, 0, 0],
  ],
  solution: [
    [1, 2, 3, 4],
    [3, 4, 1, 2],
    [4, 3, 2, 1],
    [2, 1, 4, 3],
  ]
};

function openSudoku(){
  const d = document.getElementById('sudokuDialog');
  if (!supportsDialog || !d) return openSudokuFallback();

  const grid = document.getElementById('sudokuGrid');
  grid.innerHTML = '';
  for (let r=0;r<4;r++){
    for (let c=0;c<4;c++){
      const cell = document.createElement('input');
      cell.maxLength = 1;
      const val = SUDOKU.puzzle[r][c];
      if (val){ cell.value = String(val); cell.disabled = true; }
      grid.appendChild(cell);
    }
  }
  const msg = document.getElementById('sudokuMsg'); if (msg) msg.textContent = '';
  d.showModal();

  const cancel = document.getElementById('cancelSudoku');
  const check = document.getElementById('checkSudoku');
  if (cancel) cancel.onclick = ()=> d.close();
  if (check) check.onclick = ()=>{
    const cells = grid.querySelectorAll('input');
    const user = [[],[],[],[]];
    let k = 0;
    for (let r=0;r<4;r++) for (let c=0;c<4;c++) user[r][c] = Number(cells[k++].value || 0);
    if (isSolved4x4(user, SUDOKU.solution)){
      if (msg) msg.textContent = 'Great job! Delivery incoming.';
      setTimeout(()=>{ d.close(); doForceDelivery(); }, 400);
    } else {
      if (msg) msg.textContent = 'Not quite right yet. Try again!';
    }
  };
}
function openSudokuFallback(){
  const ans = prompt('Mini Sudoku fallback: Enter the sum of 1+2+3+4 to prove your puzzle prowess 🙂');
  if (ans && Number(ans) === 10){ doForceDelivery(); }
  else alert('Close! Try Force Delivery again.');
}
function isSolved4x4(user, sol){
  for (let r=0;r<4;r++) for (let c=0;c<4;c++) if (user[r][c] !== sol[r][c]) return false;
  return true;
}

// Share
async function shareMyLibrary(){
  const lib = encodeInventory(state.inventory);
  const url = new URL(location.href);
  url.searchParams.set('lib', lib);
  const shareURL = url.toString();
  if (navigator.share){
    try { await navigator.share({ title: 'My Cozy Library', text: 'Check out my library!', url: shareURL }); return; } catch {}
  }
  try { await navigator.clipboard.writeText(shareURL); alert('Link copied!'); } catch { prompt('Copy this link:', shareURL); }
}

// Install
function setupInstall(){
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e)=>{ e.preventDefault(); deferred = e; });
  const btn = document.getElementById('installBtn');
  if (btn) btn.onclick = ()=>{
    if (deferred){ deferred.prompt(); deferred = null; }
    else alert('Tip: Install works best when hosted on HTTPS. iOS: Share → Add to Home Screen.');
  };
}

// Theme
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

// Events
function getActiveEvent(date = new Date()){
  const m = date.getMonth(); // 0-11
  const d = date.getDate();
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
  const day = first.getDay();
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

  // SW registration (https only)
  if (location.protocol.startsWith('http') && 'serviceWorker' in navigator){
    navigator.serviceWorker.register('./sw.js').catch(()=>{});
  }
}
window.addEventListener('DOMContentLoaded', init);
