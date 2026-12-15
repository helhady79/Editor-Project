import test from 'node:test';
import assert from 'node:assert/strict';
import { createSync, mergeStates } from '../src/sync.js';

const clone = v => JSON.parse(JSON.stringify(v));
const st = (...ids) => ({ boards: ids.map(id => ({ id, name: id })), activeBoardId: ids[0] });
const ids = s => s.boards.map(b => b.id);

/** A shared fake server; call device() for each browser using it. */
function server(rows = {}){
  const s = { rows, down: false };
  const guard = () => { if (s.down) throw new Error('offline'); };
  s.backend = {
    async load(u){ guard(); return rows[u] ? clone(rows[u]) : null; },
    async create(u, data){ guard(); if (rows[u]) return null; rows[u] = { data: clone(data), revision: 1 }; return 1; },
    async update(u, data, rev){ guard(); if (rows[u]?.revision !== rev) return null; rows[u] = { data: clone(data), revision: rev + 1 }; return rev + 1; }
  };
  return s;
}
function device(srv, initial){
  const d = { state: initial, meta: null, backups: [], busy: false };
  d.sync = createSync({
    backend: srv.backend, delay: 1e6, // tests trigger syncs themselves
    app: { getState: () => d.state, replaceState: s => { d.state = s; }, freshState: () => ({ demo: true, ...st('demo') }), canReplace: () => !d.busy },
    meta: { get: () => d.meta, set: v => { d.meta = v; }, backup: x => d.backups.push(clone(x)) }
  });
  d.edit = name => { d.state.boards[0].name = name; d.sync.changed(); };
  return d;
}

test('first sign-in uploads the local boards', async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  assert.deepEqual(ids(srv.rows.u.data), ['b1']);
  assert.equal(a.sync.status, 'synced');
});

test('signing in on a second device keeps boards from both', async () => {
  const srv = server({ u: { data: st('b1'), revision: 4 } }), b = device(srv, st('b2'));
  await b.sync.signedIn('u');
  assert.deepEqual(ids(b.state), ['b1', 'b2']);
  assert.deepEqual(ids(srv.rows.u.data), ['b1', 'b2']);
});

test('untouched demo data is not merged into an account', () => {
  assert.deepEqual(mergeStates(st('b1'), { demo: true, ...st('demo') }), { state: st('b1'), changed: false });
});

test('edits reach the other device on its next pull', async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  const b = device(srv, { demo: true, ...st('demo') });
  await b.sync.signedIn('u');
  a.edit('renamed'); await a.sync.sync();
  await b.sync.sync({ pull: true });
  assert.equal(b.state.boards[0].name, 'renamed');
});

for (const keep of ['cloud', 'local']) test('conflicting edits wait for a choice: keep ' + keep, async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  const b = device(srv, { demo: true, ...st('demo') });
  await b.sync.signedIn('u');
  a.edit('from A'); await a.sync.sync();
  b.edit('from B'); await b.sync.sync();
  assert.equal(b.sync.status, 'conflict');
  assert.equal(srv.rows.u.data.boards[0].name, 'from A');
  await b.sync.resolve(keep);
  const [won, lost] = keep === 'cloud' ? ['from A', 'from B'] : ['from B', 'from A'];
  assert.equal(b.sync.status, 'synced');
  assert.equal(b.state.boards[0].name, won);
  assert.equal(srv.rows.u.data.boards[0].name, won);
  assert.equal(b.backups.at(-1).boards[0].name, lost);
});

test('an offline edit is kept and uploaded later', async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  srv.down = true; a.edit('offline'); await a.sync.sync();
  assert.equal(a.sync.status, 'error');
  assert.equal(await a.sync.prepareSignOut(), false);
  srv.down = false; await a.sync.sync();
  assert.equal(srv.rows.u.data.boards[0].name, 'offline');
});

test('an edit made during an upload is uploaded too', async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  const update = srv.backend.update; let once = true;
  srv.backend.update = async (...args) => { if (once){ once = false; a.edit('second'); } return update(...args); };
  a.edit('first'); await a.sync.sync();
  assert.equal(srv.rows.u.data.boards[0].name, 'second');
  assert.equal(a.meta.dirty, false);
  a.sync.sessionEnded(); // clears the pending timer
});

test('cloud data never replaces the board while the user is editing', async () => {
  const srv = server({ u: { data: st('cloud'), revision: 1 } }), a = device(srv, st('b1'));
  a.busy = true; await a.sync.signedIn('u');
  assert.deepEqual(ids(a.state), ['b1']);
  a.busy = false; await a.sync.sync();
  assert.deepEqual(ids(a.state), ['cloud', 'b1']);
  a.sync.sessionEnded();
});

test('a different user never receives the previous user’s boards', async () => {
  const srv = server(), a = device(srv, st('private'));
  await a.sync.signedIn('u1');
  a.sync.sessionEnded();
  await a.sync.signedIn('u2');
  assert.deepEqual(ids(srv.rows.u2.data), ['demo']);
  assert.deepEqual(ids(a.backups[0]), ['private']);
});

test('signing out clears this device but not the account', async () => {
  const srv = server(), a = device(srv, st('b1'));
  await a.sync.signedIn('u');
  assert.equal(await a.sync.prepareSignOut(), true);
  assert.deepEqual(ids(a.state), ['demo']);
  assert.deepEqual(ids(srv.rows.u.data), ['b1']);
});
