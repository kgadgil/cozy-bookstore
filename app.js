// Cozy Book Collector — Vanilla JS
const STORAGE_KEYS = { inv: 'cbc.inv.v1', lastSeen: 'cbc.last.v1' };

const RARITY_WEIGHT = { common: 60, uncommon: 25, rare: 10, legendary: 3, seasonal: 2 };
const RARITY_LABEL = { common:'Common', uncommon:'Uncommon', rare:'Rare', legendary:'Legendary', seasonal:'Seasonal' };
const RARITY_CLASS = { common:'badge common', uncommon:'badge uncommon', rare:'badge rare', legendary:'badge legendary', seasonal:'badge seasonal' };
const SPINE_CLASS = { common:'spine' , uncommon:'spine', rare:'spine', legendary:'spine', seasonal:'spine' };
const SPINE_COLORS = { common:'#e7e5e4', uncommon:'#86efac', rare:'#a5b4fc', legendary:'#fde68a', seasonal:'#fecaca' };

const CATALOG = [
  { title: "Billy Liar", author: "Keith Waterhouse", rarity: "common", flavor: "A daydreamer’s delight from Bowie’s list." },
  { title: "The Stranger", author: "Albert Camus", rarity: "uncommon", flavor: "Sun, sea, and unsettling questions." },
  { title: "The Master and Margarita", author: "Mikhail Bulgakov", rarity: "rare", flavor: "The devil visits Moscow; chaos ensues.", boost: 5 },
  { title: "A Clockwork Orange (Seasonal Edition)", author: "Anthony Burgess", rarity: "seasonal", seasonalTag: "Spooky Season", flavor: "Limited run with eerie endpapers.", boost: 3 },
  { title: "The Lantern Keeper’s Almanac", rarity: "legendary", flavor: "A luminous, lore-bound tome.", boost: 10 },
  { title: "Pocket Field Guide to Clouds", rarity: "uncommon", flavor: "Sketched cirrus and whispered weather." },
];

let state = {
  inventory: [],
  idleIntervalSec: 20,
  query: '',
  rarityFilter: 'all',
  sortKey: 'time',
  timer: null,
  viewingShare: null,
};

function uid() { return Math.random().toString(36).slice(2) + Date.now().toString(36); }
function weightedPick(items) {
  const weights = items.map(i => RARITY_WEIGHT[i.rarity]);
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
}
function save() {
  localStorage.setItem(STORAGE_KEYS.inv, JSON.stringify(state.inventory));
}

function spawnBook(){
  const pick = weightedPick(CATALOG);
  return { ...pick, id: uid(), discoveredAt: Date.now() };
}

function boostPct(){ return state.inventory.reduce((s,b)=>s+(b.boost||0),0); }
function effectiveInterval(){ return Math.round(Math.max(.25, 1 - boostPct()/100) * state.idleIntervalSec); }

function render(){
  const source = state.viewingShare || state.inventory;
  let list = source.slice(); // copy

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

  document.getElementById('libraryTitle').textContent = state.viewingShare ? "Shared Library" : "My Library";
  document.getElementById('intervalHint').textContent = state.viewingShare ? "" : `New delivery every ~${effectiveInterval()}s`;
  document.getElementById('effectiveInterval').textContent = effectiveInterval();

  // Shelves
  for (let row=0; row<3; row++){
    const el = document.getElementById('shelf'+row);
    el.innerHTML = '';
    const slice = list.slice(row*8, row*8+8);
    if (slice.length === 0 && row===0) document.getElementById('emptyMsg').style.display = 'block';
    else if (row===0) document.getElementById('emptyMsg').style.display = 'none';
    slice.forEach(b => {
      const spine = document.createElement('div');
      spine.className = SPINE_CLASS[b.rarity];
      spine.style.background = SPINE_COLORS[b.rarity];
      spine.innerHTML = `<span>${b.title}</span>`;
      spine.title = `${b.title} — ${RARITY_LABEL[b.rarity]}`;
      spine.onclick = ()=> openDialog(b);
      el.appendChild(spine);
    });
  }

  // Collection list
  const ul = document.getElementById('collection');
  ul.innerHTML = '';
  list.slice(0, 40).forEach(b=>{
    const li = document.createElement('li');
    const left = document.createElement('div');
    const badge = `<span class="${RARITY_CLASS[b.rarity]}">${RARITY_LABEL[b.rarity]}</span>`;
    left.innerHTML = `${badge} <b>${b.title}</b><div class="meta">${b.author || 'Unknown'}</div>`;
    const right = document.createElement('div');
    right.className = 'meta';
    right.textContent = b.boost ? `+${b.boost}%` : '';
    li.appendChild(left); li.appendChild(right);
    ul.appendChild(li);
  });

  // Stats
  const stats = document.getElementById('stats');
  stats.textContent = `${source.length} books ${state.viewingShare ? 'in this library' : 'collected'} ${!state.viewingShare && boostPct() ? '• Passive boost: +' + boostPct() + '%' : ''}`;
}

function openDialog(b){
  const dlg = document.getElementById('bookDialog');
  document.getElementById('dlgTitle').textContent = b.title;
  document.getElementById('dlgMeta').textContent = `${b.author || 'Unknown'} • ${new Date(b.discoveredAt).toLocaleString()}`;
  document.getElementById('dlgFlavor').textContent = b.flavor || '';
  const rb = document.getElementById('dlgRarity'); rb.className = 'rarity-badge ' + b.rarity; rb.textContent = RARITY_LABEL[b.rarity];
  const boost = document.getElementById('dlgBoost'); boost.textContent = b.boost ? `This book grants a passive speed boost of +${b.boost}%` : 'A pleasant addition to your shelves.';
  dlg.showModal();
}
document.getElementById('dlgClose').onclick = ()=> document.getElementById('bookDialog').close();

function startTimers(){
  if (state.viewingShare) return;
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(()=>{
    state.inventory.unshift(spawnBook());
    state.inventory = state.inventory.slice(0, 500);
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
    for (let i=0;i<dropsMissed;i++) state.inventory.unshift(spawnBook());
    state.inventory = state.inventory.slice(0, 500);
  }
  localStorage.setItem(STORAGE_KEYS.lastSeen, String(now));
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
  document.getElementById('installBtn').onclick = ()=>{
    if (deferred){ deferred.prompt(); deferred = null; }
    else alert('Tip: Install works best when hosted on HTTPS. iOS: Share → Add to Home Screen.');
  };
}

// Diagnostics / Tests
function runTests(){
  const out = document.getElementById('tests'); out.innerHTML='';
  function add(name, ok, extra=''){ const li = document.createElement('li'); li.textContent = (ok?'✅ ':'❌ ')+name+(extra?(' — '+extra):''); out.appendChild(li); }
  try {
    const sample = [{id:'a', title:'T1', rarity:'common', discoveredAt:1}, {id:'b', title:'T2', rarity:'legendary', discoveredAt:2, boost:10}];
    const enc = encodeInventory(sample);
    const dec = decodeInventory(enc);
    add('encode/decode round-trip', dec && dec.length===2 && dec[0].title==='T1' && dec[1].rarity==='legendary');
  } catch(e){ add('encode/decode round-trip', false, String(e)); }
  try {
    const counts = {common:0,uncommon:0,rare:0,legendary:0,seasonal:0};
    for (let i=0;i<2000;i++) counts[weightedPick(CATALOG).rarity]++;
    add('weightedPick distribution monotonic', counts.common>counts.uncommon && counts.uncommon>counts.rare, JSON.stringify(counts));
  } catch(e){ add('weightedPick distribution monotonic', false, String(e)); }
  try {
    const bad = decodeInventory('not-base64!');
    add('decode invalid input', bad===null);
  } catch(e){ add('decode invalid input', false, String(e)); }
}

function init(){
  // Shared view?
  const lib = getParam('lib');
  if (lib){ const dec = decodeInventory(lib); if (dec) state.viewingShare = dec; }

  load();
  offlineCatchup();
  render();
  startTimers();
  setupInstall();
  runTests();

  // UI bindings
  document.getElementById('shareBtn').onclick = shareMyLibrary;
  document.getElementById('forceBtn').onclick = ()=>{ state.inventory.unshift(spawnBook()); state.inventory = state.inventory.slice(0,500); save(); render(); };
  document.getElementById('resetBtn').onclick = ()=>{ localStorage.clear(); location.href = location.pathname; };
  document.getElementById('rarityFilter').onchange = (e)=>{ state.rarityFilter = e.target.value; render(); };
  document.getElementById('sortKey').onchange = (e)=>{ state.sortKey = e.target.value; render(); };
  document.getElementById('query').oninput = (e)=>{ state.query = e.target.value; render(); };

  // SW registration (safe only over https/localhost). Ignore errors silently.
  if (location.protocol.startsWith('http')){
    if ('serviceWorker' in navigator){
      navigator.serviceWorker.register('./sw.js').catch(()=>{});
    }
  }
}

window.addEventListener('DOMContentLoaded', init);
