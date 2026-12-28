// Onglet « Remonter le temps » : photos et cartes d'autrefois, rideau avant / après, film, âge des bâtiments et météo d'un jour passé.
import { ages, tempsPasse, evenementsAutour, occupation, SOLS, esc, enKm } from './calculs.js';
import { dansPolygone } from './terrain.js';
import * as S from './sources.js';
import { lire, JOUR } from './reseau.js';
import { V, changerVue } from './vue.js';
import { points } from './points.js';

const $ = id => document.getElementById(id),
  nombre = n => n.toLocaleString('fr-FR');
let ici = null,
  actif = false,
  demande = 0,
  montree = 0,
  film = 0,
  vu = '';

$('epoques').innerHTML = S.EPOQUES.map(
  ([nom, , , detail], i) => `<button type="button" data-epoque="${i}">${nom}<small>${detail}</small></button>`,
).join('');
$('t-date').max = new Date(Date.now() - 6 * JOUR).toLocaleDateString('sv-SE');

export function montrer(endroit) {
  actif = true;
  const cle = endroit ? endroit.la + ',' + endroit.lo : '';
  if (cle !== vu) {
    vu = cle;
    ici = endroit;
    $('t-meteo').innerHTML = '';
    arreter();
    poserRideau(false);
    peindre(0);
    if (endroit) {
      lireAges();
      lireFaits();
      lireSols();
    }
  }
}
export function quitter() {
  actif = false;
  demande++;
  arreter();
  poserRideau(false);
  peindre(0);
}

function peindre(i, texte = '') {
  montree = i;
  document.querySelectorAll('[data-epoque]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.epoque === i));
  $('epoque-etat').textContent = texte;
  $('rideau').querySelector('.g').textContent = S.EPOQUES[i][0];
}
async function choisir(i) {
  const moi = ++demande;
  if (!V.scene) {
    peindre(0, 'Les époques ont besoin de la vue en relief, que cet appareil n’affiche pas.');
    return 'sans';
  }
  if (V.mode !== 'relief') changerVue('relief');
  const avant = V.scene.etat().epoque;
  peindre(i, 'Chargement…');
  const r = await V.scene.epoque(i);
  if (moi !== demande || r === 'ancien' || !actif) return 'ancien';
  peindre(
    r === 'ok' ? i : avant,
    {
      ok: '',
      attente: 'Le relief arrive. Réessaie dans un instant.',
      vide: 'L’IGN n’a pas d’image de cette époque ici.',
      panne: 'L’IGN ne répond pas. Réessaie dans un instant.',
    }[r],
  );
  return r;
}
$('epoques').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (b) {
    arreter();
    choisir(+b.dataset.epoque);
  }
});

// ── rideau ──
const curseur = $('rideau').querySelector('input');
function placer() {
  const v = +curseur.value;
  $('rideau').style.setProperty('--x', v + '%');
  V.scene?.rideau(v / 100);
}
function poserRideau(oui) {
  if ($('rideau').hidden === !oui) return;
  $('rideau').hidden = !oui;
  $('avant-apres').setAttribute('aria-pressed', oui);
  if (oui) placer();
  else V.scene?.rideau(null);
}
curseur.addEventListener('input', placer);
$('avant-apres').addEventListener('click', async () => {
  if (!$('rideau').hidden) return poserRideau(false);
  arreter();
  if (!montree)
    for (const i of [4, 3, 1, 6]) {
      const r = await choisir(i);
      if (r === 'ok') break;
      if (r !== 'vide') return;
    } // la première époque disponible, en commençant par 1950
  if (montree && actif) poserRideau(true);
});

// ── film : du plus ancien à aujourd'hui ──
function arreter() {
  film++;
  $('film').setAttribute('aria-pressed', false);
  $('film').textContent = 'Voir le film';
}
$('film').addEventListener('click', async () => {
  if ($('film').getAttribute('aria-pressed') === 'true') return arreter();
  poserRideau(false);
  const moi = ++film;
  $('film').setAttribute('aria-pressed', true);
  $('film').textContent = 'Arrêter';
  for (let i = S.EPOQUES.length - 1; i >= 0; i--) {
    const r = await choisir(i);
    if (moi !== film) return;
    if (r === 'ok') {
      $('epoque-etat').textContent = S.EPOQUES[i][0];
      await new Promise(f => setTimeout(f, 3200));
    } else if (r !== 'vide') break;
    if (moi !== film) return;
  }
  const dernier = $('epoque-etat').textContent;
  arreter();
  if (montree === 0 && dernier === S.EPOQUES[0][0]) $('epoque-etat').textContent = '';
});

// ── l'âge des bâtiments ──
async function lireAges() {
  const moi = ici,
    z = $('t-ages');
  z.innerHTML = '<p class="doux">Lecture…</p>';
  let html;
  try {
    const { donnees } = await lire(S.agesBatiments(moi.la, moi.lo, 1), { duree: 30 * JOUR, attente: 25000 }),
      A = ages(donnees.features || []),
      max = Math.max(1, ...A.tranches.map(t => t.n));
    html =
      A.dates < 20
        ? '<p>Trop peu de bâtiments datés ici pour en dire quelque chose.</p>'
        : `<p>Autour de ce point, la moitié des bâtiments datés a été construite avant ${A.milieu}.</p><ul class="barres">${A.tranches.map((t, i) => `<li class="moi" style="--v:${t.n / max};--i:${i}"><span>${t.nom}</span><b>${nombre(t.n)}</b></li>`).join('')}</ul>
      <p class="source">${nombre(A.dates)} bâtiments datés sur ${nombre(A.total)}${A.total >= 5000 ? ' (les 5 000 premiers)' : ''}, dans un carré de 2 km. Ce sont ceux encore debout : les maisons démolies n’y sont pas. Les dates anciennes sont souvent approximatives. Source : IGN.</p>`;
  } catch {
    html = '<p class="panne">L’IGN ne répond pas. <button type="button" class="lien" data-ages>Réessayer</button></p>';
  }
  if (moi === ici) z.innerHTML = html;
}
$('t-ages').addEventListener('click', e => {
  if (e.target.closest('[data-ages]')) lireAges();
});

// ── ce qui s'est passé autour ──
let faits = null;
async function lireFaits() {
  const moi = ici,
    z = $('t-faits');
  let html;
  try {
    faits ||= fetch('donnees/evenements.json')
      .then(r => {
        if (!r.ok) throw new Error('liste');
        return r.json();
      })
      .catch(e => {
        faits = null;
        throw e;
      });
    const E = await faits;
    let km = 10,
      L = evenementsAutour(E, moi.la, moi.lo, km);
    if (L.length < 3) L = evenementsAutour(E, moi.la, moi.lo, (km = 30));
    const quand = d =>
      d.includes('-')
        ? new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/^1 /, '1er ')
        : d;
    html = L.length
      ? `<p>À moins de ${km} km :</p><ul class="lignes">${L.slice(0, 40)
          .map(
            x =>
              `<li><a href="https://fr.wikipedia.org/wiki/${encodeURIComponent(x.article)}" target="_blank" rel="noopener">${esc(x.nom)}</a><span>${esc(quand(x.date))}${x.sorte && !/^(bataille|siège|combat|massacre|traité|accident|incendie|inondation|attentat|séisme|catastrophe|naufrage|émeute|raid|opération)/i.test(x.nom) ? ', ' + x.sorte.toLowerCase() : ''}, à ${enKm(x.distance)}</span></li>`,
          )
          .join('')}</ul>`
      : '<p>Aucune bataille, catastrophe ou traité connu à moins de 30 km.</p>';
    html += '<p class="source">Événements ayant un article sur Wikipédia. L’endroit exact est parfois approximatif. Source : Wikidata.</p>';
  } catch {
    html = '<p class="panne">La liste des événements ne se charge pas.</p>';
  }
  try {
    const M = (await points(moi.la, moi.lo, 3))
      .filter(p => p.sorte === 'morts')
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 3);
    if (M.length)
      html += `<h3>Se souvenir</h3><ul class="lignes">${M.map(p => `<li><a href="https://www.openstreetmap.org/?mlat=${p.la}&amp;mlon=${p.lo}#map=18/${p.la}/${p.lo}" target="_blank" rel="noopener">${esc(p.nom || 'Monument aux morts')}</a><span>À ${enKm(p.distance)}</span></li>`).join('')}</ul>`;
  } catch {
    /* la liste des points manque : le reste s'affiche */
  }
  if (moi === ici) z.innerHTML = html;
}
// ── villes, champs, forêts : 1990 et 2018 ──
async function lireSols() {
  const moi = ici,
    z = $('t-change');
  z.innerHTML = '<p class="doux">Lecture…</p>';
  let html;
  try {
    const c = (await lire(S.contour(moi.la, moi.lo), { duree: 90 * JOUR })).donnees[0];
    if (!c?.contour) throw new Error('commune');
    const polys = c.contour.type === 'Polygon' ? [c.contour.coordinates] : c.contour.coordinates,
      R = 6378137,
      m = ([o, a]) => [((o * Math.PI) / 180) * R, Math.log(Math.tan(Math.PI / 4 + (a * Math.PI) / 360)) * R],
      M = polys.map(p => p.map(a => a.map(m))),
      X = M.flat(2).map(p => p[0]),
      Y = M.flat(2).map(p => p[1]),
      mini = T => T.reduce((a, b) => Math.min(a, b)),
      maxi = T => T.reduce((a, b) => Math.max(a, b)),
      B = [mini(X), mini(Y), maxi(X), maxi(Y)],
      pas = Math.max(10, Math.max(B[2] - B[0], B[3] - B[1]) / 420),
      l = Math.max(2, Math.round((B[2] - B[0]) / pas)),
      h = Math.max(2, Math.round((B[3] - B[1]) / pas));
    const dedans = new Uint8Array(l * h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < l; i++) {
        const x = B[0] + ((i + 0.5) / l) * (B[2] - B[0]),
          y = B[3] - ((j + 0.5) / h) * (B[3] - B[1]);
        if (M.some(p => dansPolygone(x, y, p))) dedans[j * l + i] = 1;
      }
    const image = async a => {
      const r = await fetch(S.imageSol(a, B, l, h));
      if (!r.ok || !/image/.test(r.headers.get('content-type'))) throw new Error('image');
      const im = await createImageBitmap(await r.blob()),
        t = document.createElement('canvas');
      t.width = l;
      t.height = h;
      const g = t.getContext('2d');
      g.drawImage(im, 0, 0);
      return occupation(g.getImageData(0, 0, l, h).data, dedans);
    };
    const [A, Z] = await Promise.all([image(90), image(18)]),
      surface = (dedans.reduce((a, b) => a + b, 0) * pas * pas * Math.cos((moi.la * Math.PI) / 180) ** 2) / 1e4;
    if (!A || !Z) html = '<p>Pas de relevé des sols ici. Il ne couvre que la métropole.</p>';
    else {
      const L = SOLS.map((nom, i) => ({ nom, a: A[i], z: Z[i], ha: (Z[i] - A[i]) * surface })).filter(x => x.a > 0.004 || x.z > 0.004),
        dire = x =>
          Math.abs(x.ha) < Math.max(5, surface * 0.003) ? 'stable' : `${x.ha > 0 ? '+' : '−'} ${nombre(Math.round(Math.abs(x.ha)))} ha`;
      html = `<p>${esc(c.nom)}, de 1990 à 2018 :</p><ul class="barres">${L.map((x, i) => `<li class="moi" style="--v:${x.z};--i:${i}"><span>${x.nom}<small class="doux"> ${Math.round(x.a * 100)} % puis ${Math.round(x.z * 100)} %</small></span><b>${dire(x)}</b></li>`).join('')}</ul><p class="source">Un hectare (ha), c’est 100 m sur 100 m. Relevé européen par satellite, qui ignore les zones de moins de 25 hectares : une petite construction n’y apparaît pas, et la méthode a un peu changé entre les deux dates. Source : CORINE Land Cover, ministère de l’Écologie.</p>`;
    }
  } catch {
    html = '<p class="panne">L’IGN ne répond pas. <button type="button" class="lien" data-sols>Réessayer</button></p>';
  }
  if (moi === ici) z.innerHTML = html;
}
$('t-change').addEventListener('click', e => {
  if (e.target.closest('[data-sols]')) lireSols();
});

// ── la météo d'un jour passé ──
$('t-meteo-form').addEventListener('submit', async e => {
  e.preventDefault();
  const jour = $('t-date').value,
    z = $('t-meteo'),
    moi = ici;
  if (!jour || !ici) {
    z.innerHTML = '<p>Choisis d’abord une date.</p>';
    return;
  }
  z.innerHTML = '<p class="doux">Lecture…</p>';
  let html;
  try {
    const t = tempsPasse((await lire(S.meteoPassee(ici.la, ici.lo, jour), { duree: 365 * JOUR })).donnees),
      date = new Date(jour + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    html = t
      ? `<p class="verdict"><b>${t.mot}</b><span>${date.replace(/^./, c => c.toUpperCase())} : de ${t.min}° à ${t.max}°${t.pluie ? `, ${nombre(t.pluie)} mm d’eau` : ', sans pluie'}${t.neige ? `, ${nombre(t.neige)} cm de neige` : ''}.</span></p><p class="source">Estimation recalculée à partir des mesures de l’époque, pour une zone d’une dizaine de kilomètres ou plus. Source : Open-Meteo, données Copernicus.</p>`
      : '<p>Pas de données pour ce jour.</p>';
  } catch (x) {
    html = `<p class="panne">${/429/.test(x.message) ? 'Trop de demandes aujourd’hui pour cette source gratuite. Réessaie demain.' : 'Open-Meteo ne répond pas. Réessaie dans un instant.'}</p>`;
  }
  if (moi === ici) z.innerHTML = html;
});
