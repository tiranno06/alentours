// Mes endroits : les lieux où l'on revient, sur la page d'accueil avec leur météo, et le téléchargement d'une zone pour la retrouver sans réseau.
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, HEURE } from './reseau.js';
import { dire } from './vue.js';
import { lireReglage, garderReglage } from './reglages.js';

const { esc } = C,
  $ = id => document.getElementById(id),
  MAX = 8,
  ZONES = 'alentours-zones';
export const favoris = () => {
  try {
    return JSON.parse(lireReglage('endroits', '[]')).filter(x => Number.isFinite(x.la) && Number.isFinite(x.lo));
  } catch {
    return [];
  }
};
const garder = L => {
    garderReglage('endroits', JSON.stringify(L));
    peindre();
  },
  meme = (a, b) => Math.abs(a.la - b.la) < 0.002 && Math.abs(a.lo - b.lo) < 0.002;
let ici = null,
  contexte = null,
  occupe = false;

export function brancher(c) {
  contexte = c;
  peindre();
}
export function endroitChoisi(e) {
  ici = e;
  peindreBoutons();
}
function peindreBoutons() {
  if (!ici) return;
  const f = favoris().find(x => meme(x, ici));
  $('garder-endroit').setAttribute('aria-pressed', !!f);
  $('garder-endroit').textContent = f ? 'Dans mes endroits' : 'Garder cet endroit';
  if (!occupe) $('garder-zone').textContent = f?.zone ? 'Disponible sans réseau' : 'Emporter sans réseau';
}
export function peindre() {
  peindreBoutons();
  const L = favoris(),
    z = $('mes-endroits');
  z.hidden = !L.length;
  if (!L.length) return;
  z.innerHTML = `<h2>Mes endroits</h2><div class="departs">${L.map((x, i) => `<button type="button" data-favori="${i}">${esc(x.nom)}<small>${x.zone ? 'sans réseau' : ' '}</small></button>`).join('')}</div>`;
  L.forEach(async (x, i) => {
    try {
      const { donnees, ancienne } = await lire(S.meteo(x.la, x.lo), { duree: 2 * HEURE, attente: 9000 }),
        J = ancienne ? [] : C.joursMeteo(donnees, new Date()),
        d = J[0],
        b = z.querySelector(`[data-favori="${i}"] small`);
      if (d && b)
        b.textContent = `${d.jour === new Date().toLocaleDateString('sv-SE') ? 'aujourd’hui' : 'demain'} : ${C.ciel(d)}, ${d.temperature}°${x.zone ? ' · sans réseau' : ''}`;
    } catch {
      /* la météo n'est qu'un confort */
    }
  });
}
$('mes-endroits').addEventListener('click', e => {
  const x = favoris()[e.target.closest('[data-favori]')?.dataset.favori];
  if (x) contexte.choisir({ la: x.la, lo: x.lo, nom: x.nom });
});
$('garder-endroit').addEventListener('click', () => {
  if (!ici) return;
  const L = favoris(),
    i = L.findIndex(x => meme(x, ici));
  if (i >= 0) {
    if (L[i].zone)
      oublierZone(
        L[i],
        L.filter((_, k) => k !== i),
      );
    L.splice(i, 1);
    garder(L);
    return dire('Retiré de tes endroits.', 4000);
  }
  if (L.length >= MAX) return dire(`${MAX} endroits au plus : retires-en un d’abord.`, 6000);
  garder([...L, { la: ici.la, lo: ici.lo, nom: ici.nom }]);
  dire('Gardé : tu le retrouveras sur la page d’accueil.', 5000);
});

// ── emporter une zone : le plan à 5 km, la vue en relief déjà chargée, et les textes des plus beaux lieux ──
export function tuiles(la, lo, km = 5, Z = [11, 12, 13, 14, 15]) {
  const [o, s, e, n] = C.cadre(la, lo, km),
    U = [],
    x = (l, z) => Math.floor(((l + 180) / 360) * 2 ** z),
    y = (l, z) => Math.floor(((1 - Math.asinh(Math.tan((l * Math.PI) / 180)) / Math.PI) / 2) * 2 ** z);
  for (const z of Z)
    for (let i = x(o, z); i <= x(e, z); i++)
      for (let j = y(n, z); j <= y(s, z); j++) U.push(S.FONDS.plan.replace('{z}', z).replace('{y}', j).replace('{x}', i));
  return U;
}
const centre = u => {
  const b = new URL(u).searchParams.get('BBOX')?.split(',').map(Number);
  if (!b) return null;
  const R = 6378137;
  return [((2 * Math.atan(Math.exp((b[1] + b[3]) / 2 / R)) - Math.PI / 2) * 180) / Math.PI, (((b[0] + b[2]) / 2 / R) * 180) / Math.PI];
};
async function enFile(L, n, f) {
  const F = [...L];
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (F.length) await f(F.shift());
    }),
  );
}
$('garder-zone').addEventListener('click', async () => {
  if (!ici || occupe) return;
  const e = ici,
    deja = favoris().find(x => meme(x, e));
  if (deja?.zone) return dire('Cette zone est déjà sur ton appareil. Retire l’endroit pour libérer la place.', 6000);
  if (!deja && favoris().length >= MAX) return dire(`${MAX} endroits au plus : retires-en un d’abord.`, 6000);
  if (!window.caches || !navigator.serviceWorker?.controller)
    return dire('Ce navigateur ne permet pas de garder une zone. Recharge la page, puis réessaie.', 7000);
  occupe = true;
  const b = $('garder-zone');
  let fait = 0,
    rate = 0;
  try {
    const c = await caches.open(ZONES),
      U = tuiles(e.la, e.lo),
      L = contexte
        .lieux()
        .filter(x => x.article || x.notice)
        .sort((a, b) => C.interet(b) - C.interet(a))
        .slice(0, 60),
      total = U.length + L.length,
      un = () => {
        b.textContent = `${Math.round((++fait / total) * 100)} %`;
      };
    await enFile(U, 6, async u => {
      try {
        if (!(await c.match(u))) {
          const r = await fetch(u);
          if (!r.ok) throw new Error('tuile');
          await c.put(u, r);
        }
      } catch {
        rate++;
      }
      un();
    });
    const fin = Date.now() + 25000;
    await enFile(L, 4, async x => {
      if (Date.now() < fin)
        await Promise.allSettled([x.article ? lire(S.resume(x.article)) : null, x.notice ? lire(S.notice(x.notice)) : null]);
      un();
    });
    const V = await caches.open('alentours-vues');
    for (const q of await V.keys()) {
      const p = centre(q.url);
      if (p && C.distance(p[0], p[1], e.la, e.lo) < 12000 && !(await c.match(q.url))) {
        const r = await V.match(q);
        if (r) await c.put(q.url, r);
      }
    }
    if (rate > U.length * 0.1) throw new Error('incomplet');
    garder([...favoris().filter(x => !meme(x, e)), { la: e.la, lo: e.lo, nom: e.nom, zone: true }]);
    navigator.storage?.persist?.().catch(() => {});
    dire('Zone gardée : plan à 5 km, relief déjà vu et histoire des plus beaux lieux, même sans réseau.', 8000);
  } catch (x) {
    dire(
      x.name === 'QuotaExceededError'
        ? 'Plus assez de place sur l’appareil.'
        : 'Téléchargement incomplet : vérifie ta connexion, puis réessaie.',
      8000,
    );
  }
  occupe = false;
  peindre();
});
async function oublierZone(x, restent) {
  try {
    const c = await caches.open(ZONES),
      G = new Set(restent.filter(y => y.zone).flatMap(y => tuiles(y.la, y.lo))),
      P = new Set(tuiles(x.la, x.lo).filter(u => !G.has(u)));
    for (const q of await c.keys()) {
      const p = q.url.includes('/wms-r') ? centre(q.url) : null;
      if (
        P.has(q.url) ||
        (p && C.distance(p[0], p[1], x.la, x.lo) < 12000 && !restent.some(y => y.zone && C.distance(p[0], p[1], y.la, y.lo) < 12000))
      )
        await c.delete(q);
    }
  } catch {
    /* la place sera libérée plus tard */
  }
}
