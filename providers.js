// providers.js — provider interface + helper
export class CatalogProvider {
  async init() {}
  size() { return 0; }
  sampleWeighted(/* state */){ throw new Error('Not implemented'); }
  byId(id){ return null; }
  list(filter={}){ return []; }
}

export function weightedPickWith(items, weightFn){
  const weights = items.map(weightFn);
  const total = weights.reduce((a,b)=>a+b,0);
  let r = Math.random()*total;
  for (let i=0;i<items.length;i++){ r -= weights[i]; if (r<=0) return items[i]; }
  return items[items.length-1];
}
