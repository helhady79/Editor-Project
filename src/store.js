/* Device storage: window.storage → localStorage → memory. */
export const KEY = 'flowlane:v1';
export let memoryFallback = null;
export const Store = {
  async load(){
    if (window.storage) {
      try { const r = await window.storage.get(KEY); if (r && r.value) return JSON.parse(r.value); }
      catch(e){ /* key missing or unavailable */ }
    }
    try { const v = localStorage.getItem(KEY); if (v) return JSON.parse(v); } catch(e){}
    return memoryFallback;
  },
  async save(data){
    const str = JSON.stringify(data);
    if (window.storage) {
      try { await window.storage.set(KEY, str); return; } catch(e){}
    }
    try { localStorage.setItem(KEY, str); } catch(e){ memoryFallback = JSON.parse(str); }
  }
};
