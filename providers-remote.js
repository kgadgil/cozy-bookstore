// providers-remote.js — stub for future remote recommender
import { CatalogProvider } from './providers.js';

export class RemoteProvider extends CatalogProvider {
  constructor(endpoint){
    super();
    this.endpoint = endpoint.replace(/\/+$/,'');
  }
  async init() {}
  async sampleWeighted(state){
    const res = await fetch(this.endpoint + '/sample', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({
        uniqueOnly: state.uniqueOnly,
        boosts: state.inventory.reduce((s,b)=>s+(b.boost||0),0),
        have: state.inventory.map(b=>b.id).slice(0,200)
      })
    });
    if (!res.ok) throw new Error('Remote sample failed');
    return await res.json(); // must match catalog.jsonl schema fields
  }
}
