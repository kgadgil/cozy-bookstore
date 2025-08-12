// tests.js — tiny test harness. Loaded in dev or with ?test=1

const T = [];
function test(name, fn){ T.push({name, fn}); }
function assert(cond, msg='Assertion failed'){ if(!cond) throw new Error(msg); }

async function runAll(log=(...a)=>console.log(...a)){
  let pass=0, fail=0;
  for (const {name, fn} of T){
    try { await fn(); pass++; log(`✅ ${name}`); }
    catch(e){ fail++; log(`❌ ${name} — ${e.message}`); }
  }
  log(`${pass} passed, ${fail} failed`);
}

window.addEventListener('load', async ()=>{
  if (!(window.__CONFIG__?.ENV === 'dev' || window.__CONFIG__?.ENABLE_TESTS)) return;

  const app = await import('./app.js');
  await app.__APP_READY;

  const { state, addDrop, effectiveInterval, weightedPick, CATALOG_FALLBACK, logEvent } = app;

  test('encode/decode round-trip', ()=>{
    const inv = [{title:'A',rarity:'common',discoveredAt:1},{title:'B',rarity:'legendary',discoveredAt:2,boost:10}];
    const b64 = btoa(unescape(encodeURIComponent(JSON.stringify(inv))));
    const json = decodeURIComponent(escape(atob(b64)));
    const out = JSON.parse(json);
    assert(out.length===2 && out[1].rarity==='legendary', 'round-trip mismatch');
  });

  test('weightedPick common > uncommon > rare (fallback)', ()=>{
    const counts = {common:0,uncommon:0,rare:0,legendary:0,seasonal:0};
    for (let i=0;i<1000;i++) counts[weightedPick(CATALOG_FALLBACK).rarity]++;
    assert(counts.common > counts.uncommon, 'common not > uncommon');
    assert(counts.uncommon > counts.rare, 'uncommon not > rare');
  });

  test('unique-only converts duplicates to bookmarks', ()=>{
    const snap = JSON.parse(JSON.stringify(state));
    state.uniqueOnly = true; state.inventory = [{id:'x1', title:'Billy Liar', rarity:'common', discoveredAt:1}];
    const before = state.bookmarks;
    addDrop({id:'any', title:'Billy Liar', rarity:'common'});
    assert(state.inventory.length===1, 'dupe entered inventory');
    assert(state.bookmarks > before, 'no bookmarks granted');
    Object.assign(state, snap);
  });

  test('allow duplicates when uniqueOnly=false', ()=>{
    const snap = JSON.parse(JSON.stringify(state));
    state.uniqueOnly = false; state.inventory = [{id:'x1', title:'Billy Liar', rarity:'common', discoveredAt:1}];
    const lenBefore = state.inventory.length;
    addDrop({id:'any2', title:'Billy Liar', rarity:'common'});
    assert(state.inventory.length===lenBefore+1, 'duplicate not added');
    Object.assign(state, snap);
  });

  test('effectiveInterval sane', ()=>{
    const v = effectiveInterval();
    assert(Number.isFinite(v) && v >= 1, 'interval invalid');
  });

  await runAll((msg)=>{ console.log(msg); logEvent?.(msg.replace('✅','PASS').replace('❌','FAIL')); });
});
