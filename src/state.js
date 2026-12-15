/* App state, persistence and undo. `state` is only ever reassigned in this module. */
import { PRIORITIES, member } from './constants.js';
import { Store } from './store.js';
import { toast } from './toast.js';
import { applyTheme, renderAll } from './render.js';

export let state = null;
export let ui = { page:'home', search:'', priority:'', assignee:'', label:'', due:'', status:'', sort:'manual' };
export let undoStack = [];
export let saveTimer = null;

export const board  = () => state.boards.find(b => b.id === state.activeBoardId) || state.boards[0];
export const uid    = p => (p||'id') + '_' + Math.random().toString(36).slice(2,9) + Date.now().toString(36).slice(-3);
export const task   = id => board().tasks.find(t => t.id === id);
export const column = id => board().columns.find(c => c.id === id);

export function seed(){
  const bId = uid('b');
  const c1 = uid('c'), c2 = uid('c'), c3 = uid('c');
  const now = Date.now(), day = 864e5;
  const d = off => new Date(now + off*day).toISOString().slice(0,10);
  const mk = (o) => Object.assign({
    id: uid('t'), colId:c1, title:'', desc:'', priority:'medium', assignee:null, due:'',
    labels:[], checklist:[], comments:[], attachments:[], archived:false,
    createdAt: now, updatedAt: now
  }, o);
  return {
    demo: true, // untouched sample data: never merged into an account
    activeBoardId: bId,
    theme: 'light',
    me: 'u1',
    boards: [{
      id: bId, name: 'Product Launch',
      columns: [ {id:c1,title:'To Do',collapsed:false}, {id:c2,title:'In Progress',collapsed:false}, {id:c3,title:'Done',collapsed:false} ],
      tasks: [
        mk({ colId:c1, title:'Design the empty states', desc:'Cover boards with no tasks and search with no results.', priority:'high', assignee:'u2', due:d(3), labels:['Design'],
             checklist:[{id:uid('k'),text:'Sketch three variants',done:true},{id:uid('k'),text:'Pick copy for each',done:false}] }),
        mk({ colId:c1, title:'Write the launch announcement', desc:'Short post for the changelog plus an email version.', priority:'medium', assignee:'u4', due:d(9), labels:['Content'] }),
        mk({ colId:c1, title:'Fix overflow on long task titles', priority:'urgent', assignee:'u3', due:d(-2), labels:['Bug','Frontend'],
             comments:[{id:uid('m'),author:'u1',text:'Reproduced on Safari 17 as well.',at:now-36e5}] }),
        mk({ colId:c2, title:'Build the drag-and-drop engine', desc:'Reorder inside a column and move across columns with a live drop indicator.', priority:'high', assignee:'u1', due:d(1), labels:['Frontend'],
             checklist:[{id:uid('k'),text:'Card reorder',done:true},{id:uid('k'),text:'Cross-column move',done:true},{id:uid('k'),text:'Column reorder',done:false}],
             attachments:[{id:uid('a'),name:'dnd-spec.pdf',size:184320}] }),
        mk({ colId:c2, title:'Interview five beta customers', priority:'medium', assignee:'u5', due:d(5), labels:['Research'] }),
        mk({ colId:c3, title:'Set up the design tokens', desc:'Colour, spacing and radius scale shared across the app.', priority:'low', assignee:'u2', due:d(-6), labels:['Design','Frontend'], updatedAt: now - 2*day }),
        mk({ colId:c3, title:'Ship the dashboard statistics', priority:'medium', assignee:'u1', due:d(-1), labels:['Backend'], updatedAt: now - day })
      ],
      activity: [
        { id:uid('a'), who:'u1', text:'moved <b>Ship the dashboard statistics</b> to <b>Done</b>', at: now - 36e5 },
        { id:uid('a'), who:'u2', text:'created <b>Design the empty states</b>', at: now - 7*36e5 },
        { id:uid('a'), who:'u3', text:'edited <b>Fix overflow on long task titles</b>', at: now - 26*36e5 }
      ]
    }]
  };
}

let saveListener = () => {};
/** Registers the cloud sync, which is told about every local save. */
export const onSave = fn => { saveListener = fn; };
export function save(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 250);
}
function saveNow(){
  clearTimeout(saveTimer); saveTimer = null;
  Store.save(state);
  saveListener();
}
// don't lose the last edit when the tab closes within the 250 ms delay
addEventListener('pagehide', () => { if (saveTimer) saveNow(); });
export function pushUndo(){
  undoStack.push(JSON.stringify(state));
  if (undoStack.length > 30) undoStack.shift();
  delete state.demo; // the user is changing something, so this is now real data
}
export function undo(){
  if (!undoStack.length) return toast('Nothing left to undo');
  state = JSON.parse(undoStack.pop());
  applyTheme(); renderAll(); save();
  toast('Change undone');
}
export function log(text){
  const b = board();
  b.activity.unshift({ id:uid('a'), who:state.me, text, at:Date.now() });
  b.activity = b.activity.slice(0, 40);
}
/** Log, persist and repaint. Call pushUndo() before mutating: commit() takes no snapshot. */
export function commit(activityText){
  if (activityText) log(activityText);
  save(); renderAll();
}

/** Activity text is shown as HTML: allow <b> and nothing else. */
const onlyBold = html => String(html ?? '').replace(/<(?!\/?b>)/gi, '&lt;');
const safeId = v => String(v ?? '').replace(/[^\w-]/g, '_') || uid();
const list = v => Array.isArray(v) ? v : [];
const validDate = v => /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toJSON()?.slice(0,10) === v ? v : '';

/** Makes a board from storage, a file or the cloud safe to render. */
export function normaliseBoard(b){
  const now = Date.now();
  b.id = safeId(b.id);
  b.name = String(b.name || 'Untitled board');
  b.columns = list(b.columns).map(c => ({ ...c, id:safeId(c.id), title:String(c.title || 'Column'), collapsed:!!c.collapsed }));
  b.activity = list(b.activity).map(a => ({ ...a, id:safeId(a.id), text:onlyBold(a.text), at:Number(a.at) || now }));
  // a task whose column is missing would be invisible, so it goes to the first column
  const colOf = id => b.columns.some(c => c.id === id) ? id : b.columns[0]?.id ?? id;
  b.tasks = list(b.tasks).map(t => ({
    desc:'', assignee:null, ...t,
    id: safeId(t.id), colId: colOf(safeId(t.colId)), title: String(t.title ?? ''),
    due: validDate(t.due), archived: !!t.archived,
    createdAt: Number(t.createdAt) || now, updatedAt: Number(t.updatedAt) || now,
    priority: Object.hasOwn(PRIORITIES, t.priority) ? t.priority : 'medium',
    labels: list(t.labels).map(String),
    checklist: list(t.checklist).map(k => ({ ...k, id:safeId(k.id) })),
    comments: list(t.comments).map(c => ({ ...c, id:safeId(c.id), at:Number(c.at) || now })),
    attachments: list(t.attachments).map(a => ({ ...a, id:safeId(a.id), size:Number(a.size) || 0 }))
  }));
  return b;
}
export function normalise(s){
  if (!s || !Array.isArray(s.boards) || !s.boards.length) return seed();
  s.theme = s.theme === 'dark' ? 'dark' : 'light';
  s.me = member(s.me) ? s.me : 'u1';
  s.boards.forEach(normaliseBoard);
  if (!s.boards.some(b => b.id === s.activeBoardId)) s.activeBoardId = s.boards[0].id;
  return s;
}

/** Swaps in a whole new state (from the cloud). Not undoable. */
export function replaceState(next){
  clearTimeout(saveTimer); saveTimer = null;
  state = normalise(next);
  undoStack = [];
  ui.status = '';
  Store.save(state);
  applyTheme(); renderAll();
}
export async function init(){
  state = normalise(await Store.load());
  applyTheme(); renderAll();
  await Store.save(state);
}
