// Arma el árbol en segundo plano para que la pantalla de inicio no se trabe mientras calcula.
import { buildTree } from './tree-gen.js';

self.onmessage = (e) => {
  const t = buildTree(e.data);
  self.postMessage(t, [t.pos.buffer, t.nrm.buffer, t.col.buffer, t.misc.buffer, t.emi.buffer, t.rnd.buffer, t.occ.buffer]);
};
