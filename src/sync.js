/* Cloud sync engine. No DOM or Supabase code here, so it can be tested with a fake backend.

   backend.load(userId)                 → { data, revision } | null
   backend.create(userId, data)         → revision, or null if a row already exists
   backend.update(userId, data, rev)    → new revision, or null if `rev` is out of date
   app.getState() / app.replaceState(data) / app.freshState()
   app.canReplace()                     → false while the user is in the middle of an edit
   meta.get() / meta.set(value)         → persisted { userId, revision, dirty } | null
   meta.backup(data)                    → keeps a copy of data that is about to be replaced */

/** Adds the local boards the cloud copy doesn't have. Untouched demo data is ignored. */
export function mergeStates(remote, local){
  if (local.demo) return { state: remote, changed: false };
  const known = new Set(remote.boards.map(b => b.id));
  const extra = local.boards.filter(b => !known.has(b.id));
  return { state: { ...remote, boards: [...remote.boards, ...extra] }, changed: extra.length > 0 };
}

export function createSync({ backend, app, meta, onStatus = () => {}, delay = 800 }){
  let userId = null;       // signed-in user, or null
  let ready = false;       // true once local and cloud copies have been reconciled
  let status = 'local';    // local | syncing | synced | error | conflict
  let timer = null;
  let running = null;      // the sync in progress, so calls never overlap
  let changes = 0;         // counts local edits, to spot edits made during an upload

  const setStatus = s => { status = s; onStatus(s); };
  const patch = p => meta.set({ ...meta.get(), ...p });

  async function reconcile(){
    if (!app.canReplace()) return false;
    const id = userId, seen = changes;
    const remote = await backend.load(id);
    // the user signed out, edited or opened a dialog while we were loading: try again later
    if (id !== userId || seen !== changes || !app.canReplace()) return false;

    const m = meta.get();
    if (!m || m.userId !== id){
      const local = app.getState();
      let next = local, dirty = true;
      if (m){ // this device holds someone else's data: never mix it in
        meta.backup(local);
        next = remote ? remote.data : app.freshState();
        dirty = !remote;
      } else if (remote){
        const merged = mergeStates(remote.data, local);
        next = merged.state; dirty = merged.changed;
      }
      if (next !== local) app.replaceState(next);
      meta.set({ userId: id, revision: remote ? remote.revision : 0, dirty });
    } else if (!remote){
      patch({ revision: 0, dirty: true });
    } else if (remote.revision !== m.revision){
      if (m.dirty){ setStatus('conflict'); return false; }
      app.replaceState(remote.data);
      patch({ revision: remote.revision });
    }
    ready = true;
    return true;
  }

  async function upload(){
    while (userId && meta.get()?.dirty){
      const id = userId, seen = changes, { revision } = meta.get();
      const data = JSON.parse(JSON.stringify(app.getState()));
      const next = revision ? await backend.update(id, data, revision) : await backend.create(id, data);
      if (id !== userId) return;
      if (next === null){ ready = false; setStatus('conflict'); return; }
      patch({ revision: next, dirty: seen !== changes });
    }
  }

  /** Brings both copies up to date. Safe to call at any time. */
  function sync({ pull = false } = {}){
    if (!userId || status === 'conflict') return Promise.resolve();
    if (running) return running;
    clearTimeout(timer);
    running = (async () => {
      setStatus('syncing');
      try {
        if (!ready || (pull && !meta.get()?.dirty)){
          const ok = await reconcile();
          if (!ok && !ready){ if (status !== 'conflict') schedule(3000); return; }
        }
        await upload();
        if (userId && status !== 'conflict') setStatus('synced');
      } catch (err){
        console.warn('Flowlane sync failed:', err?.message || err);
        if (userId){ setStatus('error'); schedule(30000); }
      }
    })().finally(() => { running = null; });
    return running;
  }
  function schedule(ms = delay){ clearTimeout(timer); timer = setTimeout(sync, ms); }

  return {
    sync,
    get status(){ return status; },
    /** Call after every local save. */
    changed(){
      changes++;
      if (meta.get()) patch({ dirty: true });
      if (userId && status !== 'conflict') schedule();
    },
    signedIn(id){
      if (id === userId) return Promise.resolve();
      userId = id; ready = false; status = 'syncing';
      return sync();
    },
    /** The session ended without the user asking (e.g. it expired): keep the local copy. */
    sessionEnded(){ userId = null; ready = false; clearTimeout(timer); setStatus('local'); },
    /** Uploads what is left, then clears this device. Returns false if something couldn't be saved. */
    async prepareSignOut(){
      if (running) await running;
      await sync();
      if (status !== 'synced' || meta.get()?.dirty) return false;
      userId = null; ready = false; clearTimeout(timer);
      meta.set(null);
      app.replaceState(app.freshState());
      setStatus('local');
      return true;
    },
    /** Ends a conflict. The copy that loses is kept as a backup on this device. */
    async resolve(keep){
      if (status !== 'conflict') return;
      try {
        const remote = await backend.load(userId);
        if (keep === 'cloud' && remote){
          meta.backup(app.getState());
          app.replaceState(remote.data);
          patch({ revision: remote.revision, dirty: false });
        } else {
          if (remote) meta.backup(remote.data);
          patch({ revision: remote ? remote.revision : 0, dirty: true });
        }
        ready = true; status = 'syncing';
      } catch (err){
        console.warn('Flowlane sync failed:', err?.message || err);
        return;
      }
      await sync();
    }
  };
}
