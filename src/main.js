/* Entry point: event wiring, keyboard shortcuts and start-up. */
import { $, $$, MEMBERS, PRIORITIES } from './constants.js';
import { board, column, commit, init, pushUndo, save, state, task, ui, uid, undo } from './state.js';
import { esc } from './utils.js';
import { toast } from './toast.js';
import { applyTheme, renderAll, renderBoard, renderChrome } from './render.js';
import { closeMenu, openMenu } from './menu.js';
import { openTaskModal, saveTaskModal } from './modal.js';
import { addColumn, archiveTask, deleteColumn, deleteTask, duplicateTask, moveColumn, moveTask, setField } from './actions.js';
import { boardEl } from './dnd.js';
import { exportBoard, importBoard } from './transfer.js';
import { startCloud } from './cloud.js';
import { closeOverlays, openArchive, openOverlay } from './overlays.js';

function go(page){ ui.page = page; renderChrome(); $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('open'); }

$$('.nav-item[data-page]').forEach(n => n.onclick = () => go(n.dataset.page));
$('#btnGoBoard').onclick = e => {
  // one board: go straight there. More than one: pick which board to open.
  if (state.boards.length < 2) return go('board');
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.right - 250, r.bottom + 8, [
    { header:'Open board' },
    ...state.boards.map(bd => {
      const n = bd.tasks.filter(t => !t.archived).length;
      return {
        label: bd.name + ' · ' + n + (n === 1 ? ' task' : ' tasks'),
        icon:'i-board',
        check: bd.id === state.activeBoardId,
        onClick: () => { state.activeBoardId = bd.id; save(); renderAll(); go('board'); }
      };
    })
  ]);
};
$('#btnMenu').onclick = () => { $('#sidebar').classList.toggle('open'); $('#scrim').classList.toggle('open'); };
$('#scrim').onclick = () => { $('#sidebar').classList.remove('open'); $('#scrim').classList.remove('open'); };
$('#btnNewTask').onclick = () => openTaskModal(null, null);
$('#btnNewTaskTop').onclick = () => { go('board'); openTaskModal(null, null); };
$('#btnArchive').onclick = openArchive;
$('#btnTheme').onclick = () => { state.theme = state.theme === 'dark' ? 'light' : 'dark'; applyTheme(); renderChrome(); save(); };

$('#btnWhoami').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(r.left, r.top - 8 - MEMBERS.length*36, MEMBERS.map(m => ({
    label:m.name, icon:'i-user', check: m.id === state.me,
    onClick: () => { state.me = m.id; save(); renderChrome(); }
  })).concat([{ header:'Activity is recorded under this name' }]));
};

$('#search').addEventListener('input', e => { ui.search = e.target.value; renderBoard(); renderChrome(); });
[['#fPriority','priority'],['#fAssignee','assignee'],['#fLabel','label'],['#fDue','due'],['#fStatus','status'],['#fSort','sort']]
  .forEach(([sel,key]) => $(sel).addEventListener('change', e => { ui[key] = e.target.value; renderBoard(); renderChrome(); }));
$('#btnClearFilters').onclick = () => {
  Object.assign(ui, { search:'', priority:'', assignee:'', label:'', due:'', status:'' });
  $('#search').value = '';
  renderBoard(); renderChrome();
};
function renameBoardInline(){
  go('board');
  const t = $('#boardTitle');
  t.focus(); document.getSelection().selectAllChildren(t);
  t.scrollIntoView({ behavior:'smooth', block:'center' });
}
function newBoard(){
  pushUndo();
  const nb = { id:uid('b'), name:'Untitled board', activity:[],
    columns:[{id:uid('c'),title:'To Do',collapsed:false},{id:uid('c'),title:'In Progress',collapsed:false},{id:uid('c'),title:'Done',collapsed:false}], tasks:[] };
  state.boards.push(nb); state.activeBoardId = nb.id;
  commit(); go('board'); renameBoardInline();
  toast('Board created — name it above');
}
function deleteBoard(){
  if (state.boards.length < 2){
    toast('This is your only board. Create another one before deleting it.');
    return;
  }
  pushUndo();
  const b = board(), i = state.boards.indexOf(b);
  state.boards.splice(i, 1);
  state.activeBoardId = state.boards[Math.max(0, i-1)].id;
  commit('deleted the board <b>' + esc(b.name) + '</b>');
  toast('Board “' + esc(b.name) + '” deleted', 'Undo', undo, 9000);
}
$('#btnBoardMenu').onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  const b = board();
  const n = b.tasks.length;
  const short = b.name.length > 22 ? b.name.slice(0,22) + '…' : b.name;
  openMenu(r.right - 190, r.bottom + 8, [
    { label:'Export board', icon:'i-down', onClick: exportBoard },
    { label:'Import board…', icon:'i-up', onClick: () => $('#fileImport').click() },
    { sep:true },
    { label:'Delete board…', icon:'i-trash', danger:true, onClick: () => {
        if (state.boards.length < 2) return deleteBoard();
        openMenu(r.right - 250, r.bottom + 8, [
          { note:'Delete “'+short+'” and its '+n+' task'+(n===1?'':'s')+'? You can undo this straight after.' },
          { label:'Yes, delete this board', icon:'i-trash', danger:true, onClick: deleteBoard },
          { label:'Keep the board', icon:'i-x' }
        ]);
      } }
  ]);
};
$('#fileImport').onchange = e => {
  if (e.target.files[0]) importBoard(e.target.files[0]);
  e.target.value = '';
};
$('#boardSwitcher').onchange = e => {
  if (e.target.value === '__new') return newBoard();
  state.activeBoardId = e.target.value;
  save(); renderAll();
};

/* board name inline edit */
const btitle = $('#boardTitle');
btitle.addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); btitle.blur(); } });
btitle.addEventListener('blur', () => {
  const v = btitle.textContent.trim();
  if (!v){ btitle.textContent = board().name; return; }
  if (v !== board().name){ pushUndo(); board().name = v; commit('renamed the board to <b>'+esc(v)+'</b>'); }
});

/* board delegation: clicks */
boardEl.addEventListener('click', e => {
  const col = e.target.closest('.column');
  if (e.target.closest('#btnAddColumn')) return addColumn();
  if (e.target.closest('[data-col-add]')) return openTaskModal(null, col.dataset.id);
  if (e.target.closest('[data-col-expand]')){ pushUndo(); column(col.dataset.id).collapsed = false; return commit(); }
  if (e.target.closest('[data-col-menu]')){
    const r = e.target.closest('[data-col-menu]').getBoundingClientRect();
    const c = column(col.dataset.id);
    return openMenu(r.left - 150, r.bottom + 6, [
      { label:'Rename column', icon:'i-pencil', onClick: () => {
          const el = col.querySelector('[data-col-title]'); el.focus(); document.getSelection().selectAllChildren(el); } },
      { label:'Add task', icon:'i-plus', onClick: () => openTaskModal(null, c.id) },
      { label:c.collapsed ? 'Expand column' : 'Collapse column', icon:c.collapsed ? 'i-chev-r' : 'i-chev-l',
        onClick: () => { pushUndo(); c.collapsed = !c.collapsed; commit(); } },
      { sep:true },
      { label:'Move left',  icon:'i-chev-l', onClick: () => moveColumn(c.id, -1) },
      { label:'Move right', icon:'i-chev-r', onClick: () => moveColumn(c.id, 1) },
      { sep:true },
      { label:'Delete column', icon:'i-trash', danger:true, onClick: () => deleteColumn(c.id) }
    ]);
  }
  const card = e.target.closest('.task');
  if (!card || e.target.closest('[contenteditable="true"]')) return;
  // a click on the title waits a beat: a second click means "rename" instead of "open"
  if (e.target.closest('[data-title]')){
    clearTimeout(openTimer);
    openTimer = setTimeout(() => openTaskModal(card.dataset.id), 200);
  } else openTaskModal(card.dataset.id);
});
let openTimer = null;

/* board delegation: right-click context menu on a card */
boardEl.addEventListener('contextmenu', e => {
  const card = e.target.closest('.task');
  if (!card) return;
  e.preventDefault();
  const id = card.dataset.id, t = task(id);
  openMenu(e.clientX, e.clientY, [
    { label:'Open details', icon:'i-board', onClick: () => openTaskModal(id) },
    { label:'Rename', icon:'i-pencil', onClick: () => startInlineTitle(card) },
    { label:'Duplicate', icon:'i-copy', onClick: () => duplicateTask(id) },
    { sep:true },
    { header:'Priority' },
    ...Object.entries(PRIORITIES).map(([k,v]) => ({ label:v, icon:'i-flag', check:t.priority===k, onClick: () => setField(id,'priority',k,'priority') })),
    { sep:true },
    { header:'Assignee' },
    ...MEMBERS.map(m => ({ label:m.name, icon:'i-user', check:t.assignee===m.id, onClick: () => setField(id,'assignee',m.id,'the assignee') })),
    { label:'Unassigned', icon:'i-user', check:!t.assignee, onClick: () => setField(id,'assignee',null,'the assignee') },
    { sep:true },
    { header:'Move to' },
    ...board().columns.filter(c => c.id !== t.colId).map(c => ({ label:c.title, icon:'i-board', onClick: () => moveTask(id, c.id, null) })),
    { sep:true },
    { label:'Archive', icon:'i-archive', onClick: () => archiveTask(id) },
    { label:'Delete task', icon:'i-trash', danger:true, onClick: () => deleteTask(id) }
  ]);
});

/* inline title editing on cards */
function startInlineTitle(card){
  const h = card.querySelector('[data-title]');
  card.draggable = false;
  h.setAttribute('contenteditable','true');
  h.focus();
  document.getSelection().selectAllChildren(h);
}
boardEl.addEventListener('dblclick', e => {
  const h = e.target.closest('[data-title]');
  if (!h) return;
  clearTimeout(openTimer);
  startInlineTitle(h.closest('.task'));
});
boardEl.addEventListener('keydown', e => {
  const h = e.target.closest('[data-title], [data-col-title]');
  if (!h) return;
  if (e.key === 'Enter'){ e.preventDefault(); h.blur(); }
  if (e.key === 'Escape'){ // put the old name back first, because blur saves whatever is there
    e.preventDefault();
    h.textContent = h.matches('[data-title]') ? task(h.closest('.task').dataset.id).title : column(h.closest('.column').dataset.id).title;
    h.blur();
  }
}, true);
boardEl.addEventListener('blur', e => {
  const h = e.target;
  if (h.matches?.('[data-title]')){
    const card = h.closest('.task'), t = task(card.dataset.id);
    const v = h.textContent.trim();
    h.setAttribute('contenteditable','false'); card.draggable = true;
    if (v && t && v !== t.title){ pushUndo(); t.title = v; t.updatedAt = Date.now(); commit('renamed a task to <b>'+esc(v)+'</b>'); }
    else h.textContent = t ? t.title : v;
  }
  if (h.matches?.('[data-col-title]')){
    const c = column(h.closest('.column').dataset.id);
    const v = h.textContent.trim();
    if (v && c && v !== c.title){ pushUndo(); c.title = v; commit('renamed a column to <b>'+esc(v)+'</b>'); }
    else if (c) h.textContent = c.title;
  }
}, true);

/* ============================================================
   17. KEYBOARD SHORTCUTS
   ============================================================ */
addEventListener('keydown', e => {
  const typing = e.target.matches('input, textarea, select, [contenteditable="true"]');
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && $('#taskOverlay').classList.contains('open')){
    e.preventDefault(); return saveTaskModal();
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typing){ e.preventDefault(); return undo(); }
  if (e.key === 'Escape'){ closeMenu(); closeOverlays(); if (typing) e.target.blur(); return; }
  if (typing) return;
  if (e.key === '/'){ e.preventDefault(); $('#search').focus(); return; }
  if (e.key === '?'){ openOverlay('#kbdOverlay'); return; }
  const k = e.key.toLowerCase();
  if (k === 'n'){ e.preventDefault(); go('board'); openTaskModal(null, null); }
  if (k === 'c' && ui.page === 'board') addColumn();
  if (k === 'd') $('#btnTheme').click();
  if (e.key === '1') go('home');
  if (e.key === '2') go('board');
});

init().then(startCloud);
