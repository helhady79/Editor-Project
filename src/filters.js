/* Filtering and sorting of the tasks shown on the board. */
import { PRIORITY_RANK, member } from './constants.js';
import { board, ui } from './state.js';
import { todayStr } from './utils.js';

export function matchesFilters(t){
  const q = ui.search.trim().toLowerCase();
  if (q){
    const who = member(t.assignee)?.name.toLowerCase() || '';
    const hay = [t.title, t.desc, who, t.labels.join(' ')].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (ui.priority && t.priority !== ui.priority) return false;
  if (ui.assignee && (t.assignee || 'none') !== ui.assignee) return false;
  if (ui.label && !t.labels.includes(ui.label)) return false;
  if (ui.status && t.colId !== ui.status) return false;
  if (ui.due){
    const today = todayStr();
    if (ui.due === 'none' && t.due) return false;
    if (ui.due !== 'none'){
      if (!t.due) return false;
      const diff = (new Date(t.due+'T00:00:00') - new Date(today+'T00:00:00')) / 864e5;
      if (ui.due === 'overdue' && !(diff < 0)) return false;
      if (ui.due === 'today'   && diff !== 0)  return false;
      if (ui.due === 'week'    && !(diff >= 0 && diff <= 7)) return false;
    }
  }
  return true;
}
export function tasksIn(colId){
  let list = board().tasks.filter(t => t.colId === colId && !t.archived && matchesFilters(t));
  const s = ui.sort;
  if (s === 'due')      list = [...list].sort((a,b) => (a.due||'9999').localeCompare(b.due||'9999'));
  if (s === 'priority') list = [...list].sort((a,b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
  if (s === 'created')  list = [...list].sort((a,b) => b.createdAt - a.createdAt);
  if (s === 'alpha')    list = [...list].sort((a,b) => a.title.localeCompare(b.title));
  return list;
}
export const filtersActive = () => !!(ui.search || ui.priority || ui.assignee || ui.label || ui.due || ui.status);
