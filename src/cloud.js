/* Supabase connection, email sign-in and the account button. */
import { createClient } from '@supabase/supabase-js';
import { $ } from './constants.js';
import { onSave, replaceState, seed, state } from './state.js';
import { esc } from './utils.js';
import { toast } from './toast.js';
import { openMenu } from './menu.js';
import { closeOverlays, openOverlay } from './overlays.js';
import { createSync } from './sync.js';

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const PUBLIC_KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
// kept per project, so moving to another Supabase project uploads this device's boards to it
const META_KEY = 'flowlane:sync:' + URL_, BACKUP_KEY = 'flowlane:v1:backup';

const STATUS = {
  local:    ['Sign in to sync',  'Saved on this device only'],
  syncing:  ['Syncing…',         'Saving your boards'],
  synced:   ['Synced',           'Saved to your account'],
  error:    ['Sync paused',      'Saved on this device. Will retry.'],
  conflict: ['Choose a version', 'Boards changed on another device']
};

const editing = () => !!document.querySelector('.overlay.open, .task.dragging, .col-dragging')
  || document.activeElement?.isContentEditable;

const meta = {
  get(){ try { return JSON.parse(localStorage.getItem(META_KEY)); } catch { return null; } },
  set(v){ try { v ? localStorage.setItem(META_KEY, JSON.stringify(v)) : localStorage.removeItem(META_KEY); } catch {} },
  backup(data){ try { localStorage.setItem(BACKUP_KEY, JSON.stringify(data)); } catch {} }
};

/** Both database functions work on the signed-in user's rows only (see supabase/migrations). */
function supabaseBackend(db){
  const call = async (name, args) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw error;
    return data;
  };
  const save = (data, revision) => call('save_workspace', { p_data: data, p_revision: revision });
  return {
    load:   () => call('load_workspace'),
    create: (_userId, data) => save(data, 0),
    update: (_userId, data, revision) => save(data, revision)
  };
}

export function startCloud(){
  const button = $('#btnAccount');
  if (!URL_ || !PUBLIC_KEY){ button.hidden = true; return; }

  const db = createClient(URL_, PUBLIC_KEY);
  let user = null;

  const sync = createSync({
    backend: supabaseBackend(db),
    app: { getState: () => state, replaceState, freshState: seed, canReplace: () => !editing() },
    meta,
    onStatus(s){
      $('#accountLabel').textContent = STATUS[s][0];
      $('#accountSub').textContent = STATUS[s][1];
      button.dataset.status = s;
      if (s === 'conflict') toast('Your boards were also changed on another device', 'Choose', openAccountMenu, 12000);
    }
  });
  onSave(() => sync.changed());

  function openAccountMenu(){
    const r = button.getBoundingClientRect();
    const items = [{ header: user.email }, { note: STATUS[sync.status][1] }];
    if (sync.status === 'conflict') items.push(
      { label:'Use the cloud version', icon:'i-down', onClick: () => sync.resolve('cloud') },
      { label:'Keep this device’s version', icon:'i-up', onClick: () => sync.resolve('local') });
    else items.push({ label:'Sync now', icon:'i-cloud', onClick: () => sync.sync({ pull:true }) });
    items.push({ sep:true }, { label:'Sign out', icon:'i-x', onClick: signOut });
    openMenu(r.left, r.top - 190, items);
  }
  async function signOut(){
    if (!await sync.prepareSignOut()) return toast('Not signed out: some changes are not in the cloud yet. Sync first, then try again.');
    await db.auth.signOut({ scope:'local' });
    toast('Signed out. Your boards are safe in your account.');
  }

  button.onclick = () => {
    if (user) return openAccountMenu();
    $('#signInStatus').textContent = '';
    openOverlay('#signInOverlay');
    setTimeout(() => $('#signInEmail').focus(), 60);
  };
  $('#signInForm').onsubmit = async e => {
    e.preventDefault();
    const email = $('#signInEmail').value.trim(), send = $('#btnSendLink'), note = $('#signInStatus');
    send.disabled = true; note.textContent = 'Sending…';
    try {
      const { error } = await db.auth.signInWithOtp({ email, options:{ emailRedirectTo: location.origin } });
      note.textContent = error ? 'Could not send the link: ' + error.message
                               : 'Check your inbox and open the link in this browser.';
    } catch { note.textContent = 'Could not reach the server. Check your connection and try again.'; }
    send.disabled = false;
  };

  // an expired or already used link comes back with the reason in the address
  const linkError = new URLSearchParams(location.hash.slice(1)).get('error_description');
  if (linkError){
    history.replaceState(null, '', location.pathname);
    toast('Sign-in failed: ' + esc(linkError));
  }

  db.auth.onAuthStateChange((_event, session) => {
    // supabase-js must not be called from inside this callback, so step out of it first
    setTimeout(() => {
      const before = user;
      user = session?.user || null;
      if (user){ if (!before) closeOverlays(); sync.signedIn(user.id); }
      else if (before) sync.sessionEnded();
    }, 0);
  });
  addEventListener('online', () => sync.sync({ pull:true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync.sync({ pull:true }); });
}
