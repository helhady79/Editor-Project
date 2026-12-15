/* Task and column actions. Each one is undoable: pushUndo() → mutate → commit(). */
import { $ } from './constants.js';
import { board, column, commit, pushUndo, task, uid, undo, undoStack } from './state.js';
import { esc } from './utils.js';
import { toast } from './toast.js';

/* ============================================================
   11. TASK ACTIONS
   ============================================================ */
export function deleteTask(id){
  const t = task(id); if (!t) return;
  pushUndo();
  const b = board(), i = b.tasks.indexOf(t);
  b.tasks.splice(i, 1);
  commit('deleted <b>' + esc(t.title) + '</b>');
  toast('Deleted “' + esc(t.title) + '”', 'Undo', () => { undoStack.pop(); b.tasks.splice(i, 0, t); commit(); });
}
export function duplicateTask(id){
  const t = task(id); if (!t) return;
  pushUndo();
  const copy = JSON.parse(JSON.stringify(t));
  copy.id = uid('t'); copy.title = t.title + ' (copy)'; copy.createdAt = copy.updatedAt = Date.now();
  copy.checklist.forEach(k => k.id = uid('k'));
  board().tasks.splice(board().tasks.indexOf(t) + 1, 0, copy);
  commit('duplicated <b>' + esc(t.title) + '</b>');
  toast('Task duplicated');
}
export function archiveTask(id, on = true){
  const t = task(id); if (!t) return;
  pushUndo(); t.archived = on; t.updatedAt = Date.now();
  commit((on ? 'archived ' : 'restored ') + '<b>' + esc(t.title) + '</b>');
  toast(on ? 'Task archived' : 'Task restored', 'Undo', undo);
}
export function setField(id, key, value, label){
  const t = task(id); if (!t) return;
  pushUndo(); t[key] = value; t.updatedAt = Date.now();
  commit('changed ' + label + ' on <b>' + esc(t.title) + '</b>');
}
export function moveTask(id, toColId, index){
  const b = board(), t = task(id); if (!t) return;
  pushUndo();
  const from = column(t.colId), to = column(toColId);
  const arr = b.tasks;
  arr.splice(arr.indexOf(t), 1);
  const colTasks = arr.filter(x => x.colId === toColId && !x.archived);
  t.colId = toColId; t.updatedAt = Date.now();
  const ref = (index === null || index === undefined) ? null : colTasks[index];
  if (ref) arr.splice(arr.indexOf(ref), 0, t);
  else if (colTasks.length) arr.splice(arr.indexOf(colTasks[colTasks.length-1]) + 1, 0, t);
  else arr.push(t);
  if (from && to && from.id !== to.id) commit('moved <b>'+esc(t.title)+'</b> to <b>'+esc(to.title)+'</b>');
  else commit();
}

/* ============================================================
   12. COLUMN ACTIONS
   ============================================================ */
export function addColumn(){
  pushUndo();
  const c = { id:uid('c'), title:'New column', collapsed:false };
  board().columns.push(c);
  commit('added the column <b>New column</b>');
  const el = $('.column[data-id="'+c.id+'"] [data-col-title]');
  if (el){ el.focus(); document.getSelection().selectAllChildren(el); el.scrollIntoView({behavior:'smooth',inline:'center'}); }
}
export function deleteColumn(id){
  const b = board(), c = column(id); if (!c) return;
  pushUndo();
  const idx = b.columns.indexOf(c);
  const removed = b.tasks.filter(t => t.colId === id);
  b.columns.splice(idx, 1);
  b.tasks = b.tasks.filter(t => t.colId !== id);
  commit('deleted the column <b>' + esc(c.title) + '</b>');
  toast('Column “'+esc(c.title)+'” deleted with ' + removed.length + ' task' + (removed.length===1?'':'s'), 'Undo', undo);
}
export function moveColumn(id, dir){
  const b = board(), i = b.columns.findIndex(c => c.id === id), j = i + dir;
  if (j < 0 || j >= b.columns.length) return;
  pushUndo();
  const [c] = b.columns.splice(i, 1);
  b.columns.splice(j, 0, c);
  commit();
}
