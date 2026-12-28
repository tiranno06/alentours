import { lireCopie, garderCopie } from './reserve.js';

const enCours = new Map();
export const HEURE = 36e5,
  JOUR = 864e5;

async function demander(url, attente) {
  for (let essai = 0; ; essai++) {
    const arret = new AbortController(),
      minuterie = setTimeout(() => arret.abort(), attente);
    try {
      const r = await fetch(url, { signal: arret.signal, credentials: 'omit' });
      if (!r.ok) throw Object.assign(new Error('réponse ' + r.status), { definitif: r.status >= 400 && r.status < 500 });
      return await r.json();
    } catch (e) {
      if (essai >= 1 || e.definitif || e.name === 'AbortError') throw e;
    } finally {
      clearTimeout(minuterie);
    }
    await new Promise(r => setTimeout(r, 1000));
  }
}

// Copie récente, sinon réseau, sinon ancienne copie. Rend { donnees, ancienne: date ou null }.
export function lire(url, { duree = 30 * JOUR, attente = 15000 } = {}) {
  if (enCours.has(url)) return enCours.get(url);
  const p = (async () => {
    const copie = await lireCopie(url);
    if (copie && Date.now() - copie.quand < duree) return { donnees: copie.donnees, ancienne: null };
    try {
      const donnees = await demander(url, attente);
      garderCopie(url, donnees);
      return { donnees, ancienne: null };
    } catch (e) {
      if (copie) return { donnees: copie.donnees, ancienne: new Date(copie.quand) };
      throw e;
    }
  })().finally(() => enCours.delete(url));
  enCours.set(url, p);
  return p;
}
