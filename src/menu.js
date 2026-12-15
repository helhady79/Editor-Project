/* Floating menu, used for dropdowns and the card context menu. */
import { $ } from './constants.js';
import { esc } from './utils.js';

export const menuEl = $('#menu');
export function openMenu(x, y, items){
  menuEl.innerHTML = items.map((it, i) => {
    if (it.sep) return '<div class="sep"></div>';
    if (it.header) return '<div class="menu-label">'+esc(it.header)+'</div>';
    if (it.note)   return '<div class="menu-note">'+esc(it.note)+'</div>';
    return '<button data-i="'+i+'"'+(it.danger?' class="danger"':'')+'>'
      + (it.icon ? '<svg class="icon icon-sm"><use href="#'+it.icon+'"/></svg>' : '<span style="width:15px"></span>')
      + esc(it.label) + (it.check ? '<svg class="icon icon-sm" style="margin-left:auto;color:var(--purple)"><use href="#i-check"/></svg>' : '') + '</button>';
  }).join('');
  menuEl.classList.add('open');
  const r = menuEl.getBoundingClientRect();
  menuEl.style.left = Math.max(12, Math.min(x, innerWidth - r.width - 12)) + 'px';
  menuEl.style.top  = Math.max(12, Math.min(y, innerHeight - r.height - 12)) + 'px';
  menuEl.onclick = e => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    closeMenu();
    items[+b.dataset.i].onClick?.();
  };
}
export const closeMenu = () => menuEl.classList.remove('open');
document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) closeMenu(); }, true);
addEventListener('resize', closeMenu);
