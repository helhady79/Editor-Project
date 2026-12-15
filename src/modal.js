/* Task dialog (create + edit). Edits live in `draft` until saveTaskModal(). */
import { $, LABELS, MEMBERS, member, initials } from './constants.js';
import { board, column, commit, pushUndo, state, task, uid } from './state.js';
import { esc, relTime } from './utils.js';
import { toast } from './toast.js';
import { archiveTask, deleteTask, duplicateTask } from './actions.js';
import { closeOverlays, openOverlay } from './overlays.js';

export let draft = null;        // working copy while a modal is open
export let draftIsNew = true;

export function blankTask(colId){
  return { id:uid('t'), colId: colId || board().columns[0]?.id, title:'', desc:'', priority:'medium',
           assignee:null, due:'', labels:[], checklist:[], comments:[], attachments:[],
           archived:false, createdAt:Date.now(), updatedAt:Date.now() };
}
export function openTaskModal(id, colId){
  const b = board();
  if (!b.columns.length){ toast('Add a column before creating tasks'); return; }
  const existing = id ? task(id) : null;
  draftIsNew = !existing;
  draft = existing ? JSON.parse(JSON.stringify(existing)) : blankTask(colId);

  $('#taskModalTitle').textContent = draftIsNew ? 'Create task' : 'Task details';
  $('#btnSaveTask').textContent = draftIsNew ? 'Create task' : 'Save changes';
  ['#btnDuplicate','#btnArchiveTask','#btnDeleteTask'].forEach(s => $(s).hidden = draftIsNew);
  $('#editOnly').hidden = draftIsNew;

  $('#tTitle').value = draft.title;
  $('#tDesc').value  = draft.desc;
  $('#tPriority').value = draft.priority;
  $('#tDue').value = draft.due || '';
  $('#tAssignee').innerHTML = '<option value="">Unassigned</option>' +
    MEMBERS.map(m => '<option value="'+m.id+'">'+esc(m.name)+'</option>').join('');
  $('#tAssignee').value = draft.assignee || '';
  $('#tColumn').innerHTML = b.columns.map(c => '<option value="'+c.id+'">'+esc(c.title)+'</option>').join('');
  $('#tColumn').value = draft.colId;

  renderLabelPicker(); renderChecklist(); renderAttachments(); renderComments();
  openOverlay('#taskOverlay');
  setTimeout(() => $('#tTitle').focus(), 60);
}
export function renderLabelPicker(){
  $('#tLabels').innerHTML = LABELS.map(l => {
    const on = draft.labels.includes(l.name);
    return '<button type="button" class="label-opt'+(on?' on':'')+'" data-label="'+l.name+'"'
      + (on ? ' style="background:'+l.bg+';color:'+l.color+'"' : '') + '>'+l.name+'</button>';
  }).join('');
}
export function renderChecklist(){
  const done = draft.checklist.filter(k=>k.done).length;
  $('#checkProgress').textContent = draft.checklist.length ? '· ' + done + ' of ' + draft.checklist.length + ' done' : '';
  $('#tChecklist').innerHTML = draft.checklist.map(k =>
    `<label class="check-item${k.done?' done':''}">
      <input type="checkbox" data-check="${k.id}"${k.done?' checked':''} />
      <span contenteditable="true" data-check-text="${k.id}" spellcheck="false">${esc(k.text)}</span>
      <button type="button" class="icon-btn plain" style="width:26px;height:26px" data-check-del="${k.id}"><svg class="icon icon-sm"><use href="#i-x"/></svg></button>
    </label>`).join('') || '<div class="col-empty" style="border-style:dashed">No checklist items yet.</div>';
}
export function renderAttachments(){
  $('#tAttachments').innerHTML = draft.attachments.map(a =>
    `<div class="attach"><svg class="icon icon-sm"><use href="#i-clip"/></svg>${esc(a.name)}
      <span style="color:var(--text-3)">${a.size ? Math.max(1,Math.round(a.size/1024))+' KB' : ''}</span>
      <button type="button" data-attach-del="${a.id}"><svg class="icon icon-sm"><use href="#i-trash"/></svg></button></div>`
  ).join('') || '<div class="col-empty" style="border-style:dashed">No files attached.</div>';
}
export function renderComments(){
  $('#commentCount').textContent = draft.comments.length ? '· ' + draft.comments.length : '';
  $('#tComments').innerHTML = draft.comments.map(c => {
    const m = member(c.author) || { name:'Someone', color:'#9096AB' };
    return `<div class="comment"><span class="avatar sm" style="background:${m.color}">${initials(m.name)}</span>
      <div class="body"><b>${esc(m.name)}</b><time>${relTime(c.at)}</time><div>${esc(c.text)}</div></div></div>`;
  }).join('') || '<div class="col-empty" style="border-style:dashed">No comments yet.</div>';
}
export function readDraft(){
  draft.title    = $('#tTitle').value.trim();
  draft.desc     = $('#tDesc').value.trim();
  draft.priority = $('#tPriority').value;
  draft.assignee = $('#tAssignee').value || null;
  draft.due      = $('#tDue').value;
  draft.colId    = $('#tColumn').value;
}
export function saveTaskModal(){
  readDraft();
  if (!draft.title){ $('#tTitle').focus(); toast('Give the task a title first'); return; }
  pushUndo();
  const b = board();
  draft.updatedAt = Date.now();
  if (draftIsNew){
    b.tasks.push(draft);
    commit('created <b>' + esc(draft.title) + '</b>');
    toast('Task created');
  } else {
    const i = b.tasks.findIndex(t => t.id === draft.id);
    const before = b.tasks[i];
    const movedTo = before.colId !== draft.colId ? column(draft.colId) : null;
    b.tasks[i] = draft;
    commit(movedTo ? 'moved <b>'+esc(draft.title)+'</b> to <b>'+esc(movedTo.title)+'</b>'
                   : 'edited <b>'+esc(draft.title)+'</b>');
    toast('Changes saved');
  }
  closeOverlays();
}

/* task modal wiring */
$('#tLabels').addEventListener('click', e => {
  const b = e.target.closest('[data-label]'); if (!b) return;
  const n = b.dataset.label;
  const i = draft.labels.indexOf(n);
  i > -1 ? draft.labels.splice(i,1) : draft.labels.push(n);
  renderLabelPicker();
});
$('#btnAddCheck').onclick = addCheckItem;
$('#checkInput').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); addCheckItem(); } });
export function addCheckItem(){
  const v = $('#checkInput').value.trim(); if (!v) return;
  draft.checklist.push({ id:uid('k'), text:v, done:false });
  $('#checkInput').value = '';
  renderChecklist(); $('#checkInput').focus();
}
$('#tChecklist').addEventListener('change', e => {
  const c = e.target.closest('[data-check]'); if (!c) return;
  const k = draft.checklist.find(k => k.id === c.dataset.check);
  k.done = c.checked; renderChecklist();
});
$('#tChecklist').addEventListener('click', e => {
  const d = e.target.closest('[data-check-del]'); if (!d) return;
  e.preventDefault();
  draft.checklist = draft.checklist.filter(k => k.id !== d.dataset.checkDel);
  renderChecklist();
});
$('#tChecklist').addEventListener('blur', e => {
  const s = e.target.closest?.('[data-check-text]'); if (!s) return;
  const k = draft.checklist.find(k => k.id === s.dataset.checkText);
  if (k) k.text = s.textContent.trim() || k.text;
}, true);
$('#btnAttach').onclick = () => $('#fileAttach').click();
$('#fileAttach').onchange = e => {
  [...e.target.files].forEach(f => draft.attachments.push({ id:uid('a'), name:f.name, size:f.size }));
  e.target.value = ''; renderAttachments();
  toast('Files are linked by name — nothing is uploaded');
};
$('#tAttachments').addEventListener('click', e => {
  const d = e.target.closest('[data-attach-del]'); if (!d) return;
  draft.attachments = draft.attachments.filter(a => a.id !== d.dataset.attachDel);
  renderAttachments();
});
$('#btnAddComment').onclick = addComment;
$('#commentInput').addEventListener('keydown', e => { if (e.key === 'Enter'){ e.preventDefault(); addComment(); } });
export function addComment(){
  const v = $('#commentInput').value.trim(); if (!v) return;
  draft.comments.push({ id:uid('m'), author:state.me, text:v, at:Date.now() });
  $('#commentInput').value = ''; renderComments();
}
$('#btnSaveTask').onclick = saveTaskModal;
$('#btnDuplicate').onclick   = () => { const id = draft.id; closeOverlays(); duplicateTask(id); };
$('#btnArchiveTask').onclick = () => { const id = draft.id; closeOverlays(); archiveTask(id, true); };
$('#btnDeleteTask').onclick  = () => { const id = draft.id; closeOverlays(); deleteTask(id); };
