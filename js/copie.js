// Une copie du carnet hors du navigateur : l'application Android la range dans un petit dossier que la sauvegarde Google du téléphone emporte (25 Mo au plus).
// Les notes partent à chaque changement ; les photos à part, les plus récentes d'abord, car elles prennent de la place.
import { verifierSauvegarde } from './calculs.js';
export const enTexte = b =>
  new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(r.result);
    r.onerror = ko;
    r.readAsDataURL(b);
  });
export function enImage(t) {
  const [tete, corps] = t.split(','),
    o = Uint8Array.from(atob(corps), c => c.charCodeAt(0));
  return new Blob([o], { type: tete.slice(5).split(';')[0] });
}

const PLACE = 16e6,
  A = () => (window.AppAlentours?.garder ? window.AppAlentours : null); // une application plus ancienne n'a pas « garder »
let minuterie,
  enAttente = null,
  signature = null;
export const possible = () => !!A();
export function confier(carnet) {
  if (!A()) return;
  enAttente = carnet;
  clearTimeout(minuterie);
  minuterie = setTimeout(envoyer, 3000);
}
async function envoyer() {
  clearTimeout(minuterie);
  const carnet = enAttente,
    app = A();
  enAttente = null;
  if (!carnet || !app) return;
  const X = Object.values(carnet);
  let ok = app.garder('carnet', JSON.stringify({ site: 'alentours', version: 1, carnet: X.map(x => ({ ...x, photos: [] })) }));
  const s = X.map(x => x.id + ':' + (x.photos || []).map(p => p.size).join('+'))
    .sort()
    .join('|');
  if (s !== signature)
    try {
      const P = [];
      let place = PLACE;
      for (const x of X.filter(x => x.photos?.length).sort((a, b) => String(b.date).localeCompare(String(a.date)))) {
        const L = [];
        for (const p of x.photos) {
          const t = await enTexte(p);
          if (t.length > place) break;
          place -= t.length;
          L.push(t);
        }
        if (L.length) P.push([x.id, L]);
        if (place < 2e5) break;
      }
      ok = app.garder('photos', JSON.stringify(P)) && ok;
      signature = s;
    } catch {
      ok = false;
    }
  if (ok)
    try {
      localStorage.setItem('alentours_copie', Date.now());
    } catch {
      /* navigation privée */
    }
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden && enAttente) envoyer();
});
// Téléphone neuf ou application réinstallée : le carnet est vide, mais la copie est revenue avec la sauvegarde du téléphone.
export function reprendre() {
  const app = A(),
    t = app?.garde('carnet');
  if (!t) return [];
  const P = new Map(
    (() => {
      try {
        return JSON.parse(app.garde('photos') || '[]');
      } catch {
        return [];
      }
    })(),
  );
  const j = JSON.parse(t);
  if (!j.carnet?.length) return [];
  for (const x of j.carnet) x.photos = P.get(x.id) || [];
  return verifierSauvegarde(j).map(x => ({ ...x, photos: x.photos.map(enImage) }));
}
