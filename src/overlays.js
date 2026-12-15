/* Dialog overlays and the archive. */
import { $, $$ } from './constants.js';
import { board } from './state.js';
import { esc } from './utils.js';
import { archiveTask, deleteTask } from './actions.js';

export function openOverlay(sel){ closeOverlays(); $(sel).classList.add('open'); document.body.style.overflow = 'hidden'; }
export function closeOverlays(){ $$('.overlay.open').forEach(o => o.classList.remove('open')); document.body.style.overflow = ''; }
$$('.overlay').forEach(o => {
  o.addEventListener('click', e => { if (e.target === o || e.target.closest('[data-close]')) closeOverlays(); });
});

export function openArchive(){
  const items = board().tasks.filter(t => t.archived);
  $('#archiveBody').innerHTML = items.length ? items.map(t =>
    `<div class="attach" style="padding:12px"><svg class="icon icon-sm"><use href="#i-archive"/></svg>
      <span style="flex:1">${esc(t.title)}</span>
      <button class="btn btn-ghost" data-restore="${t.id}">Restore</button>
      <button class="icon-btn plain" data-purge="${t.id}"><svg class="icon icon-sm"><use href="#i-trash"/></svg></button></div>`
  ).join('') : '<div class="empty"><h4>The archive is empty</h4>Archived tasks are kept here until you restore or delete them.</div>';
  openOverlay('#archiveOverlay');
}
$('#archiveBody').addEventListener('click', e => {
  const r = e.target.closest('[data-restore]'), p = e.target.closest('[data-purge]');
  if (r){ archiveTask(r.dataset.restore, false); openArchive(); }
  if (p){ deleteTask(p.dataset.purge); openArchive(); }
});
