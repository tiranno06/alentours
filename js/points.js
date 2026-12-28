// Points pratiques livrés avec le site (OpenStreetMap, voir outils/points.py) : rien n'est demandé ailleurs.
import { carres, pointsAutour } from './calculs.js';
let index = null;
const lus = new Map();
const lire = async nom => {
  const r = await fetch('donnees/points/' + nom + '.json');
  if (!r.ok) throw new Error(nom);
  return r.json();
};
export async function points(la, lo, km) {
  index ||= await lire('index');
  const C = carres(la, lo, km).filter(k => index.cases.includes(k));
  for (const k of C)
    if (!lus.has(k))
      lus.set(
        k,
        lire(k).catch(e => {
          lus.delete(k);
          throw e;
        }),
      );
  if (lus.size > 8) for (const k of [...lus.keys()].slice(0, lus.size - 8)) if (!C.includes(k)) lus.delete(k);
  return pointsAutour(await Promise.all(C.map(k => lus.get(k))), la, lo, km);
}
