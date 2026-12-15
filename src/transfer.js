/* Board import / export as JSON files. */
import { board, commit, normaliseBoard, pushUndo, state, uid, undo } from './state.js';
import { esc } from './utils.js';
import { toast } from './toast.js';

export function exportBoard(){
  const data = JSON.stringify({ type:'flowlane-board', version:1, board: board() }, null, 2);
  const url = URL.createObjectURL(new Blob([data], { type:'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = board().name.toLowerCase().replace(/[^a-z0-9]+/g,'-') + '.json';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Board exported as JSON');
}
export function importBoard(file){
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const b = parsed.board || parsed;
      if (!Array.isArray(b.columns) || !Array.isArray(b.tasks)) throw new Error('shape');
      normaliseBoard(b);
      pushUndo();
      b.id = uid('b');
      state.boards.push(b);
      state.activeBoardId = b.id;
      commit('imported the board <b>' + esc(b.name) + '</b>');
      toast('Board imported', 'Undo', undo);
    } catch(err){
      toast('That file is not a Flowlane board export');
    }
  };
  reader.readAsText(file);
}
