/* Rendering: every function rebuilds its part of the page from state. */
import { $, $$, PRIORITIES, LABELS, MEMBERS, COL_DOTS, labelStyle, member, initials } from './constants.js';
import { board, column, state, ui } from './state.js';
import { dueState, esc, fmtDate, isDone, kindOf, progressOf, relTime, todayStr } from './utils.js';
import { filtersActive, tasksIn } from './filters.js';

export function renderAll(){
  renderChrome();
  renderDashboard();
  renderBoard();
}

/** Narrow screens have no room in the header, so the switcher moves into the page. */
export const NARROW = window.matchMedia('(max-width:860px)');
export function placeSwitcher(){
  const sw = $('#boardSwitcher');
  if (!sw) return;
  if (NARROW.matches){
    const slot = $('#page-' + ui.page + ' [data-slot]');
    if (slot && sw.parentElement !== slot) slot.appendChild(sw);
  } else {
    const bar = $('.top-actions');
    if (sw.parentElement !== bar) bar.insertBefore(sw, bar.firstElementChild);
  }
}
NARROW.addEventListener('change', placeSwitcher);

export function renderChrome(){
  const b = board();
  $('#navCount').textContent = b.tasks.filter(t => !t.archived).length;
  $$('.nav-item[data-page]').forEach(n => n.classList.toggle('active', n.dataset.page === ui.page));
  $('#page-home').classList.toggle('active', ui.page === 'home');
  $('#page-board').classList.toggle('active', ui.page === 'board');

  const sw = $('#boardSwitcher');
  sw.innerHTML = state.boards.map(x => '<option value="'+x.id+'"'+(x.id===b.id?' selected':'')+'>'+esc(x.name)+'</option>').join('')
               + '<option value="__new">+ New board</option>';

  $('#teamAvatars').innerHTML = MEMBERS.map(m =>
    '<span class="avatar" title="'+esc(m.name)+'" style="background:'+m.color+'">'+initials(m.name)+'</span>').join('');

  const me = member(state.me);
  $('#meAvatar').textContent = initials(me.name);
  $('#meAvatar').style.background = me.color;
  $('#meName').textContent = me.name;
  $('#dashGreeting').textContent = 'Hello, ' + me.name.split(' ')[0];
  $('#themeLabel').textContent = state.theme === 'dark' ? 'Light mode' : 'Dark mode';
  $('#btnTheme').querySelector('use').setAttribute('href', state.theme === 'dark' ? '#i-sun' : '#i-moon');

  const arch = b.tasks.filter(t => t.archived).length;
  $('#archiveCount').textContent = arch ? ' · ' + arch : '';

  // filter dropdown options that depend on data
  const keep = (sel, v) => { sel.value = v; };
  const fa = $('#fAssignee');
  fa.innerHTML = '<option value="">Anyone</option>' + MEMBERS.map(m => '<option value="'+m.id+'">'+esc(m.name)+'</option>').join('') + '<option value="none">Unassigned</option>';
  keep(fa, ui.assignee);
  const fl = $('#fLabel');
  fl.innerHTML = '<option value="">Any label</option>' + LABELS.map(l => '<option value="'+l.name+'">'+l.name+'</option>').join('');
  keep(fl, ui.label);
  const fs = $('#fStatus');
  fs.innerHTML = '<option value="">Any status</option>' + b.columns.map(c => '<option value="'+c.id+'">'+esc(c.title)+'</option>').join('');
  keep(fs, ui.status);
  [['#fPriority','priority'],['#fDue','due'],['#fSort','sort']].forEach(([s,k]) => $(s).value = ui[k]);
  $$('.toolbar .select').forEach(s => s.classList.toggle('on', !!s.value && s.value !== 'manual'));
  $('#btnClearFilters').hidden = !filtersActive();
  placeSwitcher();
}

export function renderDashboard(){
  const b = board();
  const live = b.tasks.filter(t => !t.archived);
  const counts = { todo:0, progress:0, done:0 };
  live.forEach(t => { const c = column(t.colId); if (c) counts[kindOf(c)]++; });
  const overdue = live.filter(t => t.due && !isDone(t) && t.due < todayStr()).length;
  const week = Date.now() - 7*864e5;
  const doneWeek = live.filter(t => isDone(t) && t.updatedAt >= week).length;

  const cards = [
    { t:'Total tasks',        n:live.length,     i:'i-layers',   c:'var(--purple)', bg:'var(--purple-soft)', f:b.columns.length + ' columns' },
    { t:'To Do',              n:counts.todo,     i:'i-board',    c:'var(--text-2)', bg:'var(--gray)',        f:'waiting to start' },
    { t:'In Progress',        n:counts.progress, i:'i-clock',    c:'var(--blue)',   bg:'var(--blue-soft)',   f:'being worked on' },
    { t:'Done',               n:counts.done,     i:'i-check',    c:'var(--green)',  bg:'var(--green-soft)',  f:'finished' },
    { t:'Overdue tasks',      n:overdue,         i:'i-alert',    c:'var(--red)',    bg:'var(--red-soft)',    f:overdue ? 'needs attention' : 'nothing late' },
    { t:'Completed this week',n:doneWeek,        i:'i-trend',    c:'var(--amber)',  bg:'var(--amber-soft)',  f:'last 7 days' }
  ];
  $('#statGrid').innerHTML = cards.map(c => `
    <div class="stat">
      <div class="top"><span class="badge" style="background:${c.bg};color:${c.c}"><svg class="icon icon-sm"><use href="#${c.i}"/></svg></span>${c.t}</div>
      <div class="num">${c.n}</div>
      <div class="foot">${c.f}</div>
    </div>`).join('');

  $('#dashSub').textContent = live.length
    ? overdue ? overdue + (overdue === 1 ? ' task is overdue.' : ' tasks are overdue.') + ' The rest is on track.'
              : 'Everything is on schedule across ' + b.columns.length + ' columns.'
    : 'The board is empty. Create your first task to get started.';

  const acts = b.activity.slice(0, 8);
  $('#activityHint').textContent = acts.length ? 'last ' + acts.length : '';
  $('#activityList').innerHTML = acts.length ? acts.map(a => {
    const m = member(a.who) || { name:'Someone', color:'#9096AB' };
    return `<li>
      <span class="avatar sm" style="background:${m.color}">${initials(m.name)}</span>
      <span class="txt"><b>${esc(m.name.split(' ')[0])}</b> ${a.text}<time>${relTime(a.at)}</time></span>
    </li>`;
  }).join('') : '<div class="empty"><h4>No activity yet</h4>Changes you make to the board show up here.</div>';

  const total = counts.todo + counts.progress + counts.done || 1;
  const rows = [
    { n:'To Do', v:counts.todo, c:'#9096AB' },
    { n:'In Progress', v:counts.progress, c:'var(--blue)' },
    { n:'Done', v:counts.done, c:'var(--green)' }
  ];
  $('#distribution').innerHTML = rows.map(r => `
    <div class="dist-row">
      <div class="lab"><span>${r.n}</span><span>${r.v} · ${Math.round(r.v/total*100)}%</span></div>
      <div class="track"><div class="fill" style="width:${r.v/total*100}%;background:${r.c}"></div></div>
    </div>`).join('');
}

export function taskHTML(t){
  const m = member(t.assignee);
  const done = t.checklist.filter(k=>k.done).length;
  const ds = dueState(t);
  return `<article class="task" draggable="true" data-id="${t.id}" tabindex="0">
    ${t.labels.length ? '<div class="labels">' + t.labels.map(l => {
        const s = labelStyle(l);
        return '<span class="tag" style="background:'+s.bg+';color:'+s.color+'">'+esc(l)+'</span>';
      }).join('') + '</div>' : ''}
    <h4 data-title spellcheck="false">${esc(t.title)}</h4>
    ${t.desc ? '<p class="desc">'+esc(t.desc)+'</p>' : ''}
    ${t.checklist.length ? '<div class="mini-track" title="'+done+' of '+t.checklist.length+' done"><i style="width:'+progressOf(t)+'%"></i></div>' : ''}
    <div class="task-foot">
      <span class="prio p-${t.priority}"><i></i>${PRIORITIES[t.priority]}</span>
      ${t.due ? '<span class="meta '+ds+'"><svg class="icon icon-sm" style="width:13px;height:13px"><use href="#i-calendar"/></svg>'+fmtDate(t.due)+'</span>' : ''}
      <span class="right">
        ${t.checklist.length ? '<span class="meta"><svg class="icon icon-sm" style="width:13px;height:13px"><use href="#i-check"/></svg>'+done+'/'+t.checklist.length+'</span>' : ''}
        ${t.comments.length ? '<span class="meta"><svg class="icon icon-sm" style="width:13px;height:13px"><use href="#i-msg"/></svg>'+t.comments.length+'</span>' : ''}
        ${t.attachments.length ? '<span class="meta"><svg class="icon icon-sm" style="width:13px;height:13px"><use href="#i-clip"/></svg>'+t.attachments.length+'</span>' : ''}
        ${m ? '<span class="avatar sm" title="'+esc(m.name)+'" style="background:'+m.color+'">'+initials(m.name)+'</span>'
            : '<span class="avatar sm" title="Unassigned" style="background:var(--gray);color:var(--text-3)"><svg class="icon" style="width:12px;height:12px"><use href="#i-user"/></svg></span>'}
      </span>
    </div>
  </article>`;
}

export function renderBoard(){
  const b = board();
  $('#boardTitle').textContent = b.name;
  const shown = b.columns.reduce((n,c) => n + tasksIn(c.id).length, 0);
  const live = b.tasks.filter(t => !t.archived).length;
  $('#boardSub').textContent = filtersActive()
    ? 'Showing ' + shown + ' of ' + live + ' tasks'
    : live + (live === 1 ? ' task' : ' tasks') + ' across ' + b.columns.length + ' columns';

  $('#board').innerHTML = b.columns.map((c, i) => {
    const list = tasksIn(c.id);
    const all = b.tasks.filter(t => t.colId === c.id && !t.archived).length;
    return `<section class="column${c.collapsed ? ' collapsed' : ''}" data-id="${c.id}">
      <header class="col-head">
        <span class="col-title-wrap">
          <span class="col-dot" style="background:${COL_DOTS[i % COL_DOTS.length]}"></span>
          <span class="col-title" contenteditable="true" spellcheck="false" data-col-title>${esc(c.title)}</span>
          <span class="col-count">${all}</span>
        </span>
        <span class="col-actions">
          <button class="icon-btn" data-col-add title="Add task"><svg class="icon icon-sm"><use href="#i-plus"/></svg></button>
          <button class="icon-btn" data-col-menu title="Column options"><svg class="icon icon-sm"><use href="#i-dots"/></svg></button>
        </span>
        ${c.collapsed ? '<button class="icon-btn" data-col-expand title="Expand"><svg class="icon icon-sm"><use href="#i-chev-r"/></svg></button>' : ''}
      </header>
      <div class="col-body" data-col-body>
        ${list.map(taskHTML).join('') || '<div class="col-empty">'+(all ? 'No tasks match the current filters.' : 'Drop a task here or add one below.')+'</div>'}
      </div>
      <div class="col-add"><button class="btn" data-col-add><svg class="icon icon-sm"><use href="#i-plus"/></svg>Add task</button></div>
    </section>`;
  }).join('') + '<button class="add-column" id="btnAddColumn"><svg class="icon icon-sm"><use href="#i-plus"/></svg>Add column</button>';
}

export function applyTheme(){
  document.documentElement.dataset.theme = state.theme;
}
