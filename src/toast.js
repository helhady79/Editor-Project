/* Toast notifications. `msg` is inserted as HTML: escape user text with esc(). */
import { $ } from './constants.js';

export function toast(msg, actionLabel, onAction, ms = 5000){
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = '<span class="msg">' + msg + '</span>';
  if (actionLabel){
    const b = document.createElement('button');
    b.textContent = actionLabel;
    b.onclick = () => { onAction(); close(); };
    el.appendChild(b);
  }
  const x = document.createElement('button');
  x.innerHTML = '<svg class="icon icon-sm" style="color:#fff;opacity:.6"><use href="#i-x"/></svg>';
  x.onclick = close;
  el.appendChild(x);
  $('#toasts').appendChild(el);
  const timer = setTimeout(close, ms);
  function close(){ clearTimeout(timer); el.classList.add('out'); setTimeout(()=>el.remove(), 240); }
  return close;
}
