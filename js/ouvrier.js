// Fait les gros calculs du relief à côté de la page, pour que la vue ne se fige pas.
import { former } from './terrain.js';
self.onmessage = ({ data: { id, demande } }) => {
  try {
    const r = former(demande);
    self.postMessage(
      { id, r },
      [r.H, r.P, r.NO, r.UV, r.hp, r.mur, r.I].filter(Boolean).map(t => t.buffer),
    );
  } catch (e) {
    self.postMessage({ id, erreur: String(e) });
  }
};
