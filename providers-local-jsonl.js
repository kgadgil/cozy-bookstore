// providers-local-jsonl.js — local JSONL provider
import { CatalogProvider, weightedPickWith } from './providers.js';

export class LocalJsonlProvider extends CatalogProvider {
  constructor(url, rarityWeightFn){
    super();
    this.url = url;
    this.items = [];
    this.rarityWeightFn = rarityWeightFn; // (item) => weight number
  }
  async init(){
    const txt = await fetch(this.url, { cache: 'no-cache' }).then(r=>r.text());
    this.items = txt.trim().split('\n').filter(Boolean).map(line => JSON.parse(line));
  }
  size(){ return this.items.length; }
  byId(id){ return this.items.find(x=>x.id===id) || null; }
  list(f={}){
    return this.items.filter(x=>{
      if (f.tag && !(x.tags||[]).includes(f.tag)) return false;
      if (f.rarity && x.rarity !== f.rarity) return false;
      return true;
    });
  }
  sampleWeighted(/* state */){
    if (!this.items.length) throw new Error('Catalog not loaded');
    return weightedPickWith(this.items, (it)=> this.rarityWeightFn(it.rarity));
  }
}
