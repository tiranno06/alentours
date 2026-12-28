import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import * as C from './calculs.js';
import * as S from './sources.js';
import * as R from './reserve.js';
import { lire, HEURE } from './reseau.js';
import { V as Vue, mesurer, donnerFichier } from './vue.js';
import * as balade from './balade.js';
import { duree, enregistrer, marches, nomMarche } from './guide.js';
import { points as lirePoints } from './points.js';
import { album, annees, filmAnnee, envoyerListe } from './album.js';
import * as favoris from './favoris.js';
import { horairesFr } from './sorties.js';
import { confier, reprendre, possible as copiePossible, enTexte, enImage } from './copie.js';
import { imageSouvenir, partagerImage } from './souvenir.js';

const { esc, FAMILLES } = C,
  $ = id => document.getElementById(id);
const E = {
  endroit: null,
  km: 10,
  lieux: [],
  carnet: {},
  masquees: new Set(),
  quoi: 'tous',
  limite: 40,
  demande: 0,
  attente: 0,
  pannes: [],
  anciennes: [],
  jours: null,
  idee: 0,
  ouvert: null,
  pratiques: null,
  nom: '',
  tri: 'tout',
  ordre: '',
  liste: '',
};
let carte,
  fond,
  points,
  rond,
  ligne = null,
  photosVues = [];

const enLieux = n => n.toLocaleString('fr-FR') + (n > 1 ? ' lieux' : ' lieu');
const nomDe = x => x.nom || x.type || 'Lieu sans nom',
  sousTitre = x => (x.nom ? x.type : x.voisin ? 'À côté : ' + x.voisin : 'Sans nom connu');
const changees = () => {
  try {
    return JSON.parse(localStorage.getItem('alentours_sauvegarde')) || {};
  } catch {
    return {};
  }
};
function noterChangement(remise) {
  const s = remise ? { n: 0, quand: Date.now() } : { quand: Date.now(), ...changees(), n: (changees().n || 0) + 1 };
  try {
    localStorage.setItem('alentours_sauvegarde', JSON.stringify(s));
  } catch {
    /* navigation privée */
  }
}
const nomJour = j => {
  const d = new Date(j + 'T12:00:00'),
    n = Math.round((d - new Date().setHours(12, 0, 0, 0)) / 864e5);
  return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : d.toLocaleDateString('fr-FR', { weekday: 'long' });
};

export { preparer as pret };
let promesse = null;
const jourCourt = j =>
  nomJour(j) === 'aujourd’hui'
    ? 'Auj.'
    : new Date(j + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace(/^./, c => c.toUpperCase());
function preparer() {
  return (promesse ||= (async () => {
    carte = L.map('carte', { preferCanvas: true, zoomControl: false }).setView([46.6, 2.4], 6);
    carte.attributionControl.setPrefix('');
    points = L.layerGroup().addTo(carte);
    carte.on('moveend', () => {
      $('chercher-ici').hidden =
        !E.endroit || E.quoi === 'carnet' || L.latLng(E.endroit.la, E.endroit.lo).distanceTo(carte.getCenter()) < E.km * 700;
    });
    carte.on('zoomend', () => {
      if (Vue.mode !== 'relief') peindrePoints(visibles());
    });
    new ResizeObserver(() => carte.invalidateSize()).observe($('carte'));
    try {
      for (const x of await R.lireCarnet()) E.carnet[x.id] = x;
      if (!Object.keys(E.carnet).length) await retrouver();
      else confier(E.carnet);
    } catch {
      $('alerte').textContent = 'Cet appareil n’autorise pas l’enregistrement : tes visites et tes notes ne seront pas gardées.';
    }
    $('ouvrir-carnet').hidden = !Object.keys(E.carnet).length;
    $('ouvrir-carnet').lastChild.textContent = enLieux(Object.keys(E.carnet).length);
    if (Vue.mode !== 'relief') changerFond(Vue.mode);
  })());
}
async function retrouver() {
  try {
    const X = reprendre();
    if (!X.length) return;
    await R.noterTout(X);
    for (const x of X) E.carnet[x.id] = x;
    $('alerte').textContent = `Ton carnet est revenu : ${enLieux(X.length)}.`;
  } catch {
    /* copie illisible : le carnet reste vide */
  }
}
function changerFond(k) {
  if (fond) fond.remove();
  fond = L.tileLayer(S.FONDS[k], { maxZoom: 19, minZoom: 5, attribution: '© IGN' }).addTo(carte);
}

let moiIci = null;
document.addEventListener('ma-position', e => {
  moiIci?.remove();
  const p = e.detail;
  moiIci =
    p && carte
      ? L.circleMarker([p.la, p.lo], {
          radius: 9,
          color: '#fff',
          weight: 3,
          fillColor: '#2f7bff',
          fillOpacity: 1,
          interactive: false,
        }).addTo(carte)
      : null;
  if (p && carte && Vue.mode !== 'relief' && !carte.getBounds().pad(-0.15).contains([p.la, p.lo])) carte.panTo([p.la, p.lo]);
});
document.addEventListener('trace', async e => {
  await preparer();
  ligne?.remove();
  ligne = e.detail
    ? L.polyline(
        e.detail.map(p => [p[1], p[0]]),
        { color: '#111', weight: 6, interactive: false },
      ).addTo(carte)
    : null;
  if (ligne && Vue.mode !== 'relief') carte.fitBounds(ligne.getBounds(), { padding: [30, 30], animate: false });
});
document.addEventListener('vue', async e => {
  await preparer();
  if (e.detail === 'relief') return peindre();
  changerFond(e.detail);
  carte.invalidateSize();
  recadrer();
  peindre();
});
function recadrer() {
  // la carte à plat montre le carnet, ou les environs de l'endroit
  const V = E.quoi === 'carnet' ? visibles() : [];
  if (V.length)
    carte.fitBounds(
      V.map(x => [x.la, x.lo]),
      { padding: [40, 40], maxZoom: 13, animate: false },
    );
  else if (E.endroit) cadrer();
}
export const dansLeCarnet = () => E.quoi === 'carnet',
  rayon = () => E.km;
export const fermerCarnet = () => {
  E.quoi = 'tous';
};
// Une liste reçue par un lien : on la montre, et la personne décide de la garder ou non.
export function recevoirListe(r) {
  const z = $('recue');
  z.innerHTML = `<h2>${esc(r.nom)}</h2><p>On t’a envoyé ${enLieux(r.lieux.length)} :</p><ul class="lignes serres">${r.lieux.map(x => `<li><b>${esc(nomDe(x))}</b></li>`).join('')}</ul><p class="boutons"><button type="button" data-r="garder">Garder dans mon carnet</button> <button type="button" data-r="fermer">Non merci</button></p>`;
  z.showModal();
  z.onclick = async e => {
    const k = e.target.dataset.r;
    if (!k) return;
    if (k === 'garder') {
      e.target.disabled = true;
      let n = 0;
      for (const x of r.lieux) {
        if (E.carnet[x.id]) continue;
        let entier = x;
        try {
          entier = (await monumentsDes(C.carres(x.la, x.lo, 0.2))).find(m => m.id === x.id) || x;
        } catch {
          /* le nom suffit */
        }
        route.set(x.id, entier);
        await ecrire(x.id, { statut: 'avoir', liste: r.nom });
        n++;
      }
      E.quoi = 'carnet';
      E.liste = r.nom;
      location.hash = 'explorer';
      peindre();
      document.dispatchEvent(new Event('carnet-ouvert'));
      $('alerte').textContent = n
        ? `${enLieux(n)} dans ton carnet, marqué${n > 1 ? 's' : ''} « À voir ».`
        : 'Ces lieux étaient déjà dans ton carnet.';
    }
    z.close();
  };
}
export function quitter() {
  E.demande++;
  Object.assign(E, { endroit: null, quoi: 'tous', lieux: [], jours: null, attente: 0, pannes: [] });
  if (carte) {
    carte.setView([46.6, 2.4], 6);
    $('chercher-ici').hidden = true;
    peindre();
  }
}

export async function montrer(endroit) {
  await preparer();
  carte.invalidateSize();
  if (!endroit) return peindre();
  if (E.endroit && E.endroit.la === endroit.la && E.endroit.lo === endroit.lo) return;
  E.endroit = endroit;
  favoris.endroitChoisi(endroit);
  E.idee = 0;
  E.pratiques = null;
  balade.effacer();
  E.quoi = E.quoi === 'carnet' ? 'tous' : E.quoi;
  chercher();
  chercherMeteo();
}

// La liste des monuments est livrée avec le site (voir outils/monuments.py) : rien à demander ailleurs.
let index = null;
const carres = new Map();
async function fichier(nom) {
  const r = await fetch('donnees/monuments/' + nom + '.json');
  if (!r.ok) throw new Error(nom);
  return r.json();
}
const monuments = (la, lo) => monumentsDes(C.carres(la, lo, E.km));
async function monumentsDes(K) {
  index ||= await fichier('index');
  const L2 = await Promise.all(
    K.filter(k => index.cases.includes(k)).map(async k => {
      if (!carres.has(k)) carres.set(k, C.lireMonuments(await fichier(k)));
      return carres.get(k);
    }),
  );
  return L2.flat();
}

async function chercher() {
  const { la, lo } = E.endroit,
    moi = ++E.demande,
    brut = [];
  Object.assign(E, { lieux: [], pannes: [], anciennes: [], limite: 40 });
  recadrer();
  $('chercher-ici').hidden = true;
  const prendre = (nom, lecture) => ({ nom, lecture });
  const T = [
    prendre(
      'les monuments historiques',
      monuments(la, lo).then(l => [{ ancienne: null }, l]),
    ),
    prendre(
      'les cascades, moulins et lavoirs',
      lirePoints(la, lo, E.km).then(l => [{ ancienne: null }, C.lieuxDePoints(l)]),
    ),
    ...S.ign(la, lo, E.km).map(u =>
      prendre(
        'les lieux de l’IGN',
        lire(u, { attente: 25000 }).then(r => [r, C.lireIgn(r.donnees)]),
      ),
    ),
  ];
  E.attente = T.length;
  peindre();
  // Chaque source s'affiche dès qu'elle arrive.
  await Promise.all(
    T.map(async t => {
      let L2 = [],
        ancienne = null,
        panne = false;
      try {
        const [r, l] = await t.lecture;
        L2 = l;
        ancienne = r.ancienne;
      } catch {
        panne = true;
      }
      if (moi !== E.demande) return;
      if (panne && !E.pannes.includes(t.nom)) E.pannes.push(t.nom);
      if (ancienne) E.anciennes.push(ancienne);
      brut.push(...L2);
      E.attente--;
      E.lieux = C.fusionner(brut, la, lo, E.km);
      peindre();
      if (!E.attente) document.dispatchEvent(new CustomEvent('lieux-prets', { detail: { lieux: E.lieux, endroit: E.endroit } }));
    }),
  );
}
async function chercherMeteo() {
  const moi = E.endroit;
  E.jours = null;
  peindreMeteo();
  let J = 'panne';
  try {
    const { donnees, ancienne } = await lire(S.meteo(moi.la, moi.lo), { duree: HEURE });
    if (!ancienne || Date.now() - ancienne < 12 * HEURE) J = C.joursMeteo(donnees, new Date());
  } catch {
    /* dit à l'écran */
  }
  if (moi === E.endroit) {
    E.jours = J;
    peindreMeteo();
  }
}
function cadrer() {
  const [o, s, e, n] = C.cadre(E.endroit.la, E.endroit.lo, E.km);
  carte.fitBounds(
    [
      [s, o],
      [n, e],
    ],
    { animate: false },
  );
}

favoris.brancher({ choisir: e => document.dispatchEvent(new CustomEvent('chercher-ici', { detail: e })), lieux: () => E.lieux });
balade.brancher({
  endroit: () => E.endroit,
  lieux: () => E.lieux,
  meteo: () => E.jours,
  statut: x => statut(x),
  noter: async x => {
    route.set(x.id, x);
    await ecrire(x.id, { statut: 'avoir' });
  },
  alentour: async km => {
    const { la, lo } = E.endroit,
      [M, P] = await Promise.all([monumentsDes(C.carres(la, lo, km)), lirePoints(la, lo, km).catch(() => [])]),
      L2 = C.fusionner([...M, ...C.lieuxDePoints(P), ...E.lieux], la, lo, km);
    for (const x of L2) route.set(x.id, x);
    return L2;
  },
  monumentsDes: async K => {
    const L2 = await monumentsDes(K);
    for (const x of L2) route.set(x.id, x);
    return L2;
  },
});
const route = new Map(); // lieux vus au bord d'un trajet : leur fiche doit pouvoir s'ouvrir même s'ils sont loin
// Un beau lieu au hasard, n'importe où en France.
export async function surprise() {
  index ||= await fichier('index');
  for (let i = 0; i < 12; i++) {
    const L2 = (await monumentsDes([index.cases[Math.floor(Math.random() * index.cases.length)]])).filter(
      x => x.photo && x.article && ['chateau', 'fort', 'ruine', 'pierre', 'religieux', 'grotte'].includes(x.famille),
    );
    if (!L2.length) continue;
    const x = L2[Math.floor(Math.random() * L2.length)];
    route.set(x.id, x);
    document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: x.la, lo: x.lo, nom: nomDe(x), fiche: x.id } }));
    return;
  }
}
export const ouvrirFiche = id => ouvrir(id);
export async function ouvrirLieu(x) {
  // un lieu dont on ne connaît que la position : sa fiche complète si on la retrouve
  const y =
    trouver(x.id) ||
    (await monumentsDes(C.carres(x.la, x.lo, 0.1)).catch(() => [])).find(m => m.id === x.id) ||
    C.lieuxDePoints(await lirePoints(x.la, x.lo, 0.5).catch(() => [])).find(m => m.id === x.id);
  route.set(x.id, y || x);
  ouvrir(x.id);
}
export async function pourBalade() {
  const { la, lo } = E.endroit,
    [M, P] = await Promise.all([monumentsDes(C.carres(la, lo, 25)), lirePoints(la, lo, 25).catch(() => [])]);
  return C.aSignaler([...M, ...C.lieuxDePoints(P), ...E.lieux], E.carnet, la, lo);
}

const couleur = x => FAMILLES[x.famille]?.[1] || '#e8eef5';
const statut = x => E.carnet[x.id]?.statut || '';
function visibles() {
  const base =
    E.quoi === 'carnet'
      ? Object.values(E.carnet)
          .map(x => ({ ...x, distance: E.endroit ? C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) : null }))
          .sort((a, b) => a.distance - b.distance)
      : E.ordre === 'pres'
        ? E.lieux
        : C.parInteret(E.lieux, E.km);
  const n = C.sansAccent(E.nom),
    L2 = base.filter(
      x =>
        !E.masquees.has(x.famille) &&
        (!n || C.sansAccent(nomDe(x) + ' ' + x.type).includes(n)) &&
        (E.tri === 'photo'
          ? x.photo || x.photos?.length
          : E.tri === 'texte'
            ? x.article || x.notice
            : E.tri === 'nouveau'
              ? !statut(x)
              : C.ENVIES[E.tri]
                ? C.convient(x, E.tri)
                : true) &&
        (E.quoi !== 'carnet' || !E.liste || x.liste === E.liste),
    );
  if (!E.pratiques || E.quoi === 'carnet') return L2;
  return [...L2, ...E.pratiques.filter(x => !n || C.sansAccent(x.nom + ' ' + x.type).includes(n))].sort((a, b) => a.distance - b.distance);
}

function peindreMeteo() {
  const z = $('sortie'),
    J = E.jours;
  z.hidden = !E.endroit;
  if (!E.endroit) return;
  if (J === null) {
    z.innerHTML = '<p class="doux">Lecture de la météo…</p>';
    return;
  }
  if (J === 'panne' || !J.length) {
    z.innerHTML = '<p>La météo ne répond pas. <button type="button" class="lien" data-fait="meteo">Réessayer</button></p>';
    return;
  }
  const m = C.meilleurJour(J),
    I = C.idees(E.lieux, E.carnet).slice(0, 12),
    x = I.length ? I[E.idee % I.length] : null;
  z.innerHTML = `<h2>${m.beau ? 'Le bon jour pour sortir : ' + nomJour(m.jour) : m.correct ? 'Pas de grand soleil, mais du temps sec' : 'Pas de beau temps en vue'}</h2>
    <p>${m.beau ? '' : (m.correct ? 'Le meilleur jour est ' : 'Le moins mauvais jour est ') + nomJour(m.jour) + ' : '}${C.ciel(m)}, ${m.temperature}°, vent ${m.vent} km/h${m.pluie ? ', ' + m.pluie.toLocaleString('fr-FR') + ' mm de pluie' : ''}.</p>
    ${x ? `<p class="idee">Une idée, à ${C.enKm(x.distance)} : <button type="button" class="lien" data-lieu="${esc(x.id)}">${esc(x.nom)}</button>${I.length > 1 ? ' <button type="button" class="petit" data-fait="autre">Autre idée</button>' : ''}</p>` : ''}
    <ol class="jours">${J.map(d => `<li${d.jour === m.jour ? ' class="choisi"' : ''}><b>${esc(jourCourt(d.jour))}</b><span>${d.temperature}°</span><span>${C.ciel(d)}</span></li>`).join('')}</ol>`;
}

function peindre() {
  peindreMeteo();
  const V = visibles(),
    nCarnet = Object.keys(E.carnet).length,
    N = {};
  for (const x of E.quoi === 'carnet' ? Object.values(E.carnet) : E.lieux) N[x.famille] = (N[x.famille] || 0) + 1;
  $('ouvrir-carnet').hidden = !nCarnet;
  $('ouvrir-carnet').lastChild.textContent = enLieux(nCarnet);
  montrerLieux(V);
  document.querySelectorAll('[data-quoi]').forEach(b => b.setAttribute('aria-pressed', b.dataset.quoi === E.quoi));
  $('nb-carnet').textContent = nCarnet;
  $('rayon').value = E.km;
  const etat = [];
  if (E.quoi === 'carnet') etat.push(nCarnet ? '' : 'Ton carnet est vide. Ouvre un lieu et choisis « À voir » ou « Visité ».');
  else {
    etat.push(
      E.attente
        ? 'Recherche en cours…'
        : E.endroit
          ? `${enLieux(E.lieux.length)} à ${E.km} km autour ${esc(C.de(E.endroit.nom))}.`
          : 'Choisis un endroit pour voir ce qu’il y a autour.',
    );
    if (['poussette', 'chien'].includes(E.tri))
      etat.push('Seuls les lieux où c’est précisé sont montrés : les autres le sont peut-être aussi.');
    if (E.pannes.length)
      etat.push(
        `<span class="panne">Sans réponse pour l’instant : ${E.pannes.join(' et ')}.</span> <button type="button" class="lien" data-fait="relancer">Réessayer</button>`,
      );
    if (E.anciennes.length)
      etat.push('Source injoignable : liste enregistrée le ' + E.anciennes.sort((a, b) => a - b)[0].toLocaleDateString('fr-FR') + '.');
  }
  $('etat').innerHTML = etat.filter(Boolean).join(' ');
  $('familles').innerHTML =
    Object.entries(FAMILLES)
      .filter(([k]) => N[k])
      .map(
        ([k, [nom, c]]) =>
          `<button type="button" data-famille="${k}" aria-pressed="${!E.masquees.has(k)}"><i style="background:${c}"></i>${nom} <span>${N[k]}</span></button>`,
      )
      .join('') +
    (E.quoi !== 'carnet' && E.endroit
      ? `<button type="button" data-pratique aria-pressed="${!!E.pratiques}">Eau, toilettes, pique-nique, jeux, parkings</button>`
      : '');
  $('filtres').hidden = E.quoi !== 'carnet' && !E.lieux.length;
  $('actions').hidden = E.quoi === 'carnet' || !E.endroit;
  peindreBilan();
  $('liste').innerHTML = V.slice(0, E.limite)
    .map(
      x =>
        `<li><button type="button" data-lieu="${esc(x.id)}"><i style="background:${couleur(x)}"></i><span><b>${esc(nomDe(x))}</b><small>${esc(sousTitre(x))}${x.distance == null ? '' : ', à ' + C.enKm(x.distance)}</small></span>${statut(x) ? `<em class="${statut(x)}">${statut(x) === 'visite' ? 'Visité' : 'À voir'}</em>` : ''}</button></li>`,
    )
    .join('');
  $('plus').hidden = V.length <= E.limite;
  $('plus').textContent = `Afficher la suite (${V.length - E.limite})`;
  $('sauvegarde').hidden = E.quoi !== 'carnet';
  $('ordre').hidden = E.quoi === 'carnet';
  if (Vue.mode !== 'relief') peindrePoints(V);
}
function peindrePoints(V) {
  points.clearLayers();
  if (rond) {
    rond.remove();
    rond = null;
  }
  if (E.endroit && E.quoi !== 'carnet')
    rond = L.circle([E.endroit.la, E.endroit.lo], {
      radius: E.km * 1000,
      color: '#07090b',
      weight: 2,
      dashArray: '10 7',
      fill: false,
      interactive: false,
    }).addTo(carte);
  for (const x of regrouper(V).reverse()) {
    if (x.groupe) {
      L.marker([x.la, x.lo], { icon: L.divIcon({ className: 'groupe', html: String(x.groupe), iconSize: [36, 36] }), keyboard: false })
        .bindTooltip(enLieux(x.groupe))
        .on('click', () => carte.setView([x.la, x.lo], Math.min(19, carte.getZoom() + 2)))
        .addTo(points);
      continue;
    }
    const s = statut(x);
    L.circleMarker([x.la, x.lo], {
      radius: s ? 9 : 6,
      color: s === 'visite' ? '#07090b' : s ? '#ffd23f' : '#fff',
      weight: s ? 3.5 : 1.5,
      fillColor: couleur(x),
      fillOpacity: 1,
    })
      .bindTooltip(esc(nomDe(x)))
      .on('click', () => ouvrir(x.id))
      .addTo(points);
  }
}

// Sur la carte à plat, les points qui se toucheraient sont réunis en un seul rond avec leur nombre. Ceux du carnet restent toujours visibles.
function regrouper(V) {
  if (carte.getZoom() >= 15) return [...V];
  const K = new Map(),
    R2 = [];
  for (const x of V) {
    if (statut(x)) {
      R2.push(x);
      continue;
    }
    const p = carte.project([x.la, x.lo]),
      k = Math.floor(p.x / 46) + '/' + Math.floor(p.y / 46);
    K.has(k) ? K.get(k).push(x) : K.set(k, [x]);
  }
  for (const G of K.values())
    if (G.length < 4) R2.push(...G);
    else R2.push({ groupe: G.length, la: G.reduce((s, x) => s + x.la, 0) / G.length, lo: G.reduce((s, x) => s + x.lo, 0) / G.length });
  return R2;
}

// Dans la vue en relief : un point par lieu, et une étiquette pour les plus connus.
let montres = '';
const rang = x => x.distance / 1000 - C.interet(x);
function montrerLieux(V) {
  if (!Vue.scene || !E.endroit) return;
  const tous = V.filter(x => C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) < E.km * 1200),
    L2 =
      tous.length > 180
        ? [...tous]
            .sort(
              (a, b) =>
                (statut(b) ? 9 : 0) + (b.famille === 'pratique' ? 9 : 0) - (statut(a) ? 9 : 0) - (a.famille === 'pratique' ? 9 : 0) ||
                rang(a) - rang(b),
            )
            .slice(0, 180)
        : tous /* au-delà, les points se couvrent */,
    cle = L2.map(x => x.id).join() + E.endroit.la;
  if (cle === montres && !E.attente) {
    if (Vue.scene.nbLieux() === L2.length) return;
  }
  montres = cle;
  const noms = [...L2]
    .filter(x => x.nom)
    .sort((a, b) => rang(a) - rang(b))
    .slice(0, 14)
    .map(x => x.id);
  Vue.scene.lieux(
    L2.map(x => ({ id: x.id, la: x.la, lo: x.lo, nom: nomDe(x), couleur: couleur(x) })),
    noms,
  );
}
document.addEventListener('ouvrir-lieu', e => ouvrir(e.detail));

// ── la fiche d'un lieu ──
function trouver(id) {
  return E.lieux.find(x => x.id === id) || E.pratiques?.find(x => x.id === id) || E.carnet[id] || route.get(id);
}
async function ouvrir(id) {
  const x = trouver(id);
  if (!x) return;
  const loin = !E.endroit || C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) > E.km * 1200;
  E.ouvert = id;
  $('fiche-alerte').textContent = '';
  const credit = x.photo
    ? `<figure><img src="${esc(S.photo(x.photo, 800))}" alt="${esc(nomDe(x))}" referrerpolicy="no-referrer"><figcaption><a href="${esc(S.pagePhoto(x.photo))}" target="_blank" rel="noopener">Auteur et licence de la photo (Wikimedia Commons)</a></figcaption></figure>`
    : '';
  const prudence = ['ruine', 'fort', 'mine', 'grotte'].includes(x.famille)
    ? '<p class="prudence">Regarde depuis l’extérieur : ce type de lieu peut s’effondrer, et il est souvent privé.</p>'
    : '';
  $('fiche-corps').innerHTML = `${credit}<h2 id="fiche-titre">${esc(nomDe(x))}</h2>
    <p class="doux"><i style="background:${couleur(x)}"></i>${esc(x.type)}${E.endroit ? ', à ' + C.enKm(C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo)) + ' ' + esc(C.de(E.endroit.nom)) : ''}</p>
    ${prudence}<div id="infos">${infosDe(x.infos)}</div><div id="histoire">${x.article || x.notice ? '<p class="doux">Recherche de son histoire…</p>' : `<p>Aucun texte n’accompagne ce lieu. Il vient de ${x.source === 'OpenStreetMap' ? 'la carte des contributeurs OpenStreetMap' : x.source === 'Moi' ? 'tes photos' : 'la carte de l’IGN'}.</p>`}</div>
    <p><a class="bouton" href="https://www.google.com/maps/dir/?api=1&amp;destination=${x.la.toFixed(6)},${x.lo.toFixed(6)}" target="_blank" rel="noopener">Itinéraire</a>${E.endroit && C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) < 25000 && C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) > 60 ? ' <button type="button" data-fait="pied">Y aller à pied</button>' : ''}${loin ? ' <button type="button" data-fait="aller">Y voler</button>' : ''}</p>`;
  $('fiche-corps')
    .querySelector('img')
    ?.addEventListener('error', e => e.target.closest('figure').remove());
  peindreCarnet();
  if (!$('fiche').open) $('fiche').showModal();
  $('fiche').scrollTop = 0;
  if (Vue.mode !== 'relief') carte.panTo([x.la, x.lo]);
  else if (!loin) Vue.scene.viser(x);
  mesurer();
  if (x.article || x.notice) histoire(x);
  if (!x.infos) chercherInfos(x);
}
function infosDe(i) {
  if (!i) return '';
  const h = horairesFr(i.h),
    L = [
      i.g === 1 ? 'Gratuit' : i.g === 0 ? 'Entrée payante' : '',
      i.r === 1 ? 'accessible en fauteuil ou en poussette' : i.r === 0 ? 'difficile en fauteuil ou en poussette' : '',
      i.c === 1 ? 'chiens acceptés' : i.c === 0 ? 'chiens refusés' : '',
    ].filter(Boolean);
  return (
    (h ? `<p><b>Horaires :</b> ${esc(h)}.</p>` : '') +
    (L.length ? `<p>${C.majuscule(L.join(', '))}.</p>` : '') +
    (h || L.length ? '<p class="source">Noté par des contributeurs d’OpenStreetMap : vérifie avant de partir.</p>' : '')
  );
}
// Un château ou une abbaye n'a pas d'horaires dans sa fiche officielle : on les cherche sur la carte, tout près et avec un nom qui se ressemble.
async function chercherInfos(x) {
  const mots = t =>
      C.sansAccent(t)
        .split(/[^a-z]+/)
        .filter(m => m.length > 4 && !/^(chateau|eglise|abbaye|musee|ancien|ancienne|saint|sainte|notre)$/.test(m)),
    M = mots(x.nom || '');
  if (!M.length) return;
  try {
    const P = (await lirePoints(x.la, x.lo, 0.25)).find(p => p.infos && mots(p.nom).some(m => M.includes(m)));
    if (P && E.ouvert === x.id) $('infos').innerHTML = infosDe(P.infos);
  } catch {
    /* un confort */
  }
}
async function histoire(x) {
  const [w, m] = await Promise.allSettled([x.article ? lire(S.resume(x.article)) : null, x.notice ? lire(S.notice(x.notice)) : null]);
  if (E.ouvert !== x.id) return;
  const H = [],
    n = m.value?.donnees?.data?.[0],
    a = w.value?.donnees?.extract;
  if (a)
    H.push(
      `<p>${esc(a)}</p><p class="source"><a href="https://fr.wikipedia.org/wiki/${encodeURIComponent(x.article)}" target="_blank" rel="noopener">Lire l’article sur Wikipédia</a></p>`,
    );
  if (n) {
    const faits = [
      ['Époque', n.Siecle_de_la_campagne_principale_de_construction],
      ['Protection', n.Date_et_typologie_de_la_protection],
      ['Ce qui est protégé', n.Precision_de_la_protection],
      ['Propriétaire', n.Statut_juridique_de_l_edifice],
    ].filter(f => f[1]);
    H.push(
      (n.Historique ? `<p>${esc(n.Historique)}</p>` : '') +
        `<dl>${faits.map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v).replace(/;/g, ', '))}</dd>`).join('')}</dl>
      <p class="source"><a href="https://www.pop.culture.gouv.fr/notice/merimee/${encodeURIComponent(x.notice)}" target="_blank" rel="noopener">Fiche du ministère de la Culture</a></p>`,
    );
  }
  const panne = w.status === 'rejected' || m.status === 'rejected';
  if (panne)
    H.push(
      '<p class="panne">Une des sources ne répond pas. <button type="button" class="lien" data-fait="histoire">Réessayer</button></p>',
    );
  $('histoire').innerHTML =
    (H.join('') || '<p>Aucun texte trouvé pour ce lieu.</p>') +
    (H.length > (panne ? 1 : 0) && voix() ? '<p><button type="button" data-fait="ecouter">Écouter</button></p>' : '');
  parle = false;
}
function peindreCarnet() {
  const c = E.carnet[E.ouvert] || {};
  $('avis').hidden = c.statut !== 'visite';
  $('souvenir').hidden = !c.statut;
  $('meteo-jour').textContent = c.statut === 'visite' && c.meteo ? 'Ce jour-là : ' + c.meteo + '.' : '';
  document.querySelectorAll('[data-etoile]').forEach(b => {
    b.textContent = +b.dataset.etoile <= (c.etoiles || 0) ? '★' : '☆';
    b.setAttribute('aria-pressed', +b.dataset.etoile === c.etoiles);
  });
  if (document.activeElement !== $('liste-nom')) $('liste-nom').value = c.liste || '';
  $('listes').innerHTML = [
    ...new Set(
      Object.values(E.carnet)
        .map(x => x.liste)
        .filter(Boolean),
    ),
  ]
    .map(l => `<option value="${esc(l)}">`)
    .join('');
  document.querySelectorAll('[data-statut]').forEach(b => b.setAttribute('aria-pressed', b.dataset.statut === c.statut));
  $('quand').hidden = c.statut !== 'visite';
  $('date').value = c.date || '';
  if (document.activeElement !== $('note')) $('note').value = c.note || '';
  photosVues.forEach(URL.revokeObjectURL);
  photosVues = [];
  $('photos').replaceChildren(
    ...(c.photos || []).map((p, i) => {
      const u = URL.createObjectURL(p);
      photosVues.push(u);
      const li = document.createElement('li');
      li.innerHTML = `<a href="${u}" target="_blank"><img src="${u}" alt="Ma photo ${i + 1}"></a><button type="button" data-retirer="${i}" aria-label="Retirer la photo ${i + 1}">Retirer</button>`;
      return li;
    }),
  );
}
// Les écritures passent l'une après l'autre : chacune part de la fiche laissée par la précédente, donc rien ne s'écrase.
let file = Promise.resolve();
const aSonTour = f => (file = file.then(f, f));
function ecrire(id, change) {
  const x = trouver(id); // tout de suite : la liste peut changer pendant l'attente
  return x ? aSonTour(() => ranger(id, x, change)) : Promise.resolve(false);
}
async function ranger(id, x, change) {
  const { distance: _, le: _1, detour: _2, ...base } = x,
    avant = E.carnet[id],
    c = { ...base, statut: '', date: '', note: '', photos: [], ...avant, ...change };
  if (!FAMILLES[c.famille]) c.famille = 'monument';
  const vide = !c.statut && !c.note && !c.photos.length && !c.liste;
  try {
    if (vide) {
      await R.oublier(id);
      delete E.carnet[id];
    } else {
      await R.noter(c);
      E.carnet[id] = c;
    }
    $('fiche-alerte').textContent = '';
    noterChangement();
    confier(E.carnet);
    if (!vide && (!c.dep || (c.statut === 'visite' && c.date && c.date !== c.meteoDu))) completer(id);
    navigator.storage?.persist?.().catch(() => {}); // demande au navigateur de ne pas effacer le carnet
  } catch {
    $('fiche-alerte').textContent = 'Non enregistré : l’appareil refuse ou manque de place.';
  }
  if (E.ouvert === id) peindreCarnet();
  peindre();
}
// Complète en silence une visite : le département, et le temps qu'il faisait.
async function completer(id) {
  const c = E.carnet[id];
  if (!c) return;
  const plus = {};
  if (!c.dep)
    try {
      plus.dep = (await lire(S.departement(c.la, c.lo), { attente: 8000 })).donnees[0]?.codeDepartement || '';
    } catch {
      /* plus tard */
    }
  if (c.statut === 'visite' && c.date && c.date !== c.meteoDu)
    try {
      const age = (Date.now() - new Date(c.date + 'T12:00:00')) / 864e5,
        t =
          age < 0
            ? null
            : C.tempsPasse((await lire((age < 60 ? S.meteoRecente : S.meteoPassee)(c.la, c.lo, c.date), { attente: 8000 })).donnees);
      if (t) {
        plus.meteo = `${t.mot.toLowerCase().replace('il faisait beau', 'beau temps').replace('il faisait gris', 'temps gris').replace('il a plu', 'de la pluie').replace('il pleuvait beaucoup', 'beaucoup de pluie').replace('il neigeait', 'de la neige')}, ${t.max}° au plus chaud`;
        plus.meteoDu = c.date;
      }
    } catch {
      /* la météo n'est qu'un confort */
    }
  if (!Object.keys(plus).length) return;
  try {
    await aSonTour(async () => {
      if (!E.carnet[id]) return;
      const n = { ...E.carnet[id], ...plus };
      await R.noter(n);
      E.carnet[id] = n;
    });
    confier(E.carnet);
    if (E.ouvert === id) peindreCarnet();
    peindreBilan();
  } catch {
    /* déjà signalé ailleurs */
  }
}
let departements = null;
function peindreBilan() {
  // badges, carte des départements, listes
  const z = $('bilan'),
    oui = E.quoi === 'carnet' && (Object.keys(E.carnet).length > 0 || marches().length > 0);
  z.hidden = !oui;
  if (!oui) return;
  const X = Object.values(E.carnet),
    visites = X.some(x => x.statut === 'visite'),
    D = {};
  for (const x of X) if (x.statut === 'visite' && x.dep) D[x.dep] = (D[x.dep] || 0) + 1;
  const listes = [...new Set(X.map(x => x.liste).filter(Boolean))].sort(),
    s = changees(),
    vieux = (Date.now() - (s.quand || Date.now())) / 864e5;
  if (E.liste && !listes.includes(E.liste)) E.liste = '';
  if (!departements) {
    departements = [];
    fetch('donnees/departements.json')
      .then(r => r.json())
      .then(j => {
        departements = j;
        peindreBilan();
      })
      .catch(() => {
        departements = null;
      });
  }
  z.innerHTML = `${copiePossible() ? '' : s.n >= 5 || (s.n && vieux > 30) ? '<p class="prudence">Ton carnet a changé depuis la dernière sauvegarde. Enregistre un fichier : bouton tout en bas.</p>' : ''}
    ${listes.length ? `<div class="puces"><button type="button" data-liste="" aria-pressed="${!E.liste}">Toutes les listes</button>${listes.map(l => `<button type="button" data-liste="${esc(l)}" aria-pressed="${l === E.liste}">${esc(l)}</button>`).join('')}</div>` : ''}
    <ul class="badges">${C.badges(E.carnet)
      .filter(b => b.n || b.nom === 'Lieux visités')
      .map(
        b =>
          `<li class="${b.gagne ? 'gagne' : ''}" style="--v:${Math.min(1, b.n / b.but)}"><span>${b.nom}</span><b>${b.n}<small> sur ${b.but}</small></b></li>`,
      )
      .join('')}</ul>
    ${
      departements.length
        ? `<svg class="departements" viewBox="0 0 412 398" role="img" aria-label="${Object.keys(D).length} départements visités">${departements.map(([c, nom, d]) => `<path d="${d}"${D[c] ? ' class="vu"' : ''}><title>${esc(nom)}${D[c] ? ' : ' + enLieux(D[c]) : ''}</title></path>`).join('')}</svg>${
            Object.keys(D).some(c => c.startsWith('97'))
              ? `<p class="doux">Et outre-mer : ${Object.keys(D)
                  .filter(c => c.startsWith('97'))
                  .map(c => ({ 971: 'Guadeloupe', 972: 'Martinique', 973: 'Guyane', 974: 'La Réunion', 976: 'Mayotte' })[c])
                  .join(', ')}.</p>`
              : ''
          }`
        : ''
    }
    ${
      marches().length
        ? `<h2>Mes marches</h2><ul class="lignes">${marches()
            .map(
              m =>
                `<li><button type="button" class="lien" data-marche="${m.debut}">${nomMarche(m)}</button><span>${C.enKm(m.metres)}, ${duree(m.minutes)}</span></li>`,
            )
            .join('')}</ul>`
        : ''
    }
    <p class="boutons">${
      visites
        ? `<button type="button" data-carnet="album">Mon album à imprimer</button> ${annees(E.carnet)
            .slice(0, 4)
            .map(a => `<button type="button" data-carnet="film" data-an="${a}">Le film de ${a}</button>`)
            .join(' ')}`
        : ''
    } ${X.length ? `<button type="button" data-carnet="envoyer">Envoyer ${E.liste ? 'cette liste' : 'mes « À voir »'}</button>` : ''}</p>
    <p><label class="bouton">Ranger mes photos de balade<input type="file" id="photos-balade" class="cache" accept="image/jpeg" multiple></label></p>`;
}
// Des photos prises en balade rejoignent le lieu le plus proche, grâce à la position qu'elles contiennent. Tout reste sur l'appareil.
async function rangerPhotos(F) {
  let rangees = 0,
    sans = 0;
  $('alerte').textContent = 'Rangement des photos…';
  for (const f of F)
    try {
      const p = C.positionPhoto(await f.slice(0, 262144).arrayBuffer());
      if (!p) {
        sans++;
        continue;
      }
      const pres = [
          ...Object.values(E.carnet),
          ...(await monumentsDes(C.carres(p.la, p.lo, 0.3))),
          ...C.lieuxDePoints(await lirePoints(p.la, p.lo, 0.3)),
        ]
          .map(x => ({ x, d: C.distance(p.la, p.lo, x.la, x.lo) }))
          .filter(o => o.d < 250 && o.x.nom)
          .sort((a, b) => a.d - b.d)[0]?.x,
        x = pres || {
          id: `moi:${p.la.toFixed(4)},${p.lo.toFixed(4)}`,
          nom: 'Photo du ' + new Date(f.lastModified).toLocaleDateString('fr-FR'),
          famille: 'vue',
          type: 'Mon lieu',
          la: p.la,
          lo: p.lo,
          source: 'Moi',
        };
      route.set(x.id, x);
      await ecrire(x.id, {
        statut: 'visite',
        date: E.carnet[x.id]?.date || new Date(f.lastModified).toLocaleDateString('sv-SE'),
        photos: [...(E.carnet[x.id]?.photos || []), await reduire(f)],
      });
      rangees++;
    } catch {
      sans++;
    }
  $('alerte').textContent =
    `${rangees} photo${rangees > 1 ? 's rangées' : ' rangée'} dans ton carnet.${sans ? ` ${sans} sans position : ${/Android/.test(navigator.userAgent) ? 'Android la retire souvent. Choisis-les par « Parcourir » plutôt que par la galerie.' : 'ajoute-les depuis la fiche du lieu.'}` : ''}`;
}
async function reduire(fichier) {
  // les photos sont réduites à 1600 pixels : elles prennent dix fois moins de place
  const im = await createImageBitmap(fichier, { imageOrientation: 'from-image' }),
    k = Math.min(1, 1600 / Math.max(im.width, im.height)),
    z = document.createElement('canvas');
  z.width = Math.round(im.width * k);
  z.height = Math.round(im.height * k);
  z.getContext('2d').drawImage(im, 0, 0, z.width, z.height);
  im.close();
  return new Promise((ok, ko) => z.toBlob(b => (b ? ok(b) : ko(new Error('image'))), 'image/jpeg', 0.85));
}

// ── sauvegarde ──
async function exporter() {
  const carnet = await Promise.all(
    Object.values(E.carnet).map(async x => ({ ...x, photos: await Promise.all((x.photos || []).map(enTexte)) })),
  );
  const nom = 'alentours-' + new Date().toLocaleDateString('sv-SE') + '.json',
    texte = JSON.stringify({ site: 'alentours', version: 1, carnet });
  const r = donnerFichier(nom, texte, 'application/json');
  if (r !== 'non') {
    noterChangement(true);
    peindreBilan();
  }
  if (r !== 'oui') {
    $('alerte').textContent =
      r === 'app'
        ? 'Sauvegarde rangée dans les Téléchargements du téléphone. Elle contient tes notes et tes photos.'
        : 'La sauvegarde n’a pas pu être écrite.';
    return;
  }
  $('alerte').textContent = 'Sauvegarde prête. Elle contient tes notes et tes photos : range-la dans un endroit privé.';
}
async function importer(fichier) {
  try {
    const X = C.verifierSauvegarde(JSON.parse(await fichier.text())).map(x => ({ ...x, photos: x.photos.map(enImage) }));
    await R.noterTout(X);
    for (const x of X) E.carnet[x.id] = x;
    confier(E.carnet);
    $('alerte').textContent = `${enLieux(X.length)} remis dans ton carnet.`;
  } catch (e) {
    $('alerte').textContent =
      e instanceof SyntaxError ? 'Fichier illisible. Ton carnet n’a pas changé.' : e.message + ' Ton carnet n’a pas changé.';
  }
  peindre();
}

// ── gestes ──
$('vue-explorer').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.lieu) ouvrir(d.lieu);
  else if (d.famille) {
    E.masquees.has(d.famille) ? E.masquees.delete(d.famille) : E.masquees.add(d.famille);
    const k = d.famille;
    peindre();
    document.querySelector(`[data-famille="${k}"]`)?.focus();
  } else if (d.pratique !== undefined) pratiques();
  else if (d.marche) {
    E.quoi = 'tous';
    peindre();
    balade.revoir(marches().find(m => m.debut === +d.marche));
  } else if (d.carnet === 'album') {
    enregistrerNote();
    album(E.carnet, nomDe);
  } else if (d.carnet === 'film') filmAnnee(E.carnet, d.an, nomDe, departements || []);
  else if (d.carnet === 'envoyer') {
    const L2 = Object.values(E.carnet).filter(x => (E.liste ? x.liste === E.liste : x.statut === 'avoir'));
    envoyerListe(E.liste || 'Mes lieux à voir', L2);
  } else if (d.liste !== undefined) {
    E.liste = d.liste;
    peindre();
  } else if (d.action)
    ({
      weekend: balade.weekend,
      sorties: balade.sorties,
      randos: balade.choisirRando,
      portee: () => balade.portee(),
      marche: enregistrer,
      boucle: balade.choixDuree,
      route: balade.formulaire,
      surprise,
      gpx: () => $('fichier-gpx').click(),
    })[d.action]();
  else if (d.quoi) {
    E.quoi = d.quoi;
    E.limite = 40;
    if (Vue.mode !== 'relief') recadrer();
    peindre();
    if (!E.endroit) document.dispatchEvent(new Event('carnet-ouvert'));
  } else if (d.fait === 'autre') {
    E.idee++;
    peindreMeteo();
    document.querySelector('[data-fait="autre"]')?.focus();
  } else if (d.fait === 'meteo') chercherMeteo();
  else if (d.fait === 'relancer') chercher();
  else if (b.id === 'plus') {
    E.limite += 80;
    peindre();
  } else if (b.id === 'exporter') exporter();
  else if (b.id === 'choisir-fichier') $('fichier').click();
});
$('plus-idees').addEventListener('click', e => {
  $('actions').classList.add('tout');
  e.target.hidden = true;
  $('actions').querySelector('[data-action=portee]').focus();
});
$('chercher-ici').addEventListener('click', () => {
  const c = carte.getCenter();
  document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: c.lat, lo: c.lng } }));
});
$('ouvrir-carnet').addEventListener('click', () => {
  E.quoi = 'carnet';
  peindre();
  document.dispatchEvent(new Event('carnet-ouvert'));
});
$('bilan').addEventListener('change', e => {
  if (e.target.id === 'photos-balade') {
    const F = [...e.target.files];
    e.target.value = '';
    if (F.length) rangerPhotos(F);
  }
});
$('filtre-nom').addEventListener('input', e => {
  E.nom = e.target.value.trim();
  E.limite = 40;
  peindre();
});
$('ordre').addEventListener('change', e => {
  E.ordre = e.target.value;
  E.limite = 40;
  peindre();
});
$('filtre-tri').addEventListener('change', e => {
  E.tri = e.target.value;
  E.limite = 40;
  peindre();
});
$('fichier-gpx').addEventListener('change', e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) balade.ouvrirGpx(f);
});
async function pratiques() {
  if (E.pratiques) {
    E.pratiques = null;
    return peindre();
  }
  const moi = E.demande,
    { la, lo } = E.endroit;
  try {
    const L2 = await lirePoints(la, lo, Math.min(E.km, 10));
    if (moi !== E.demande) return;
    E.pratiques = L2.filter(p => ['eau', 'toilettes', 'pique', 'parking', 'jeux'].includes(p.sorte))
      .slice(0, 1500)
      .map(p => ({
        id: `pr:${p.la},${p.lo}`,
        nom: p.nom || C.POINTS[p.sorte][0],
        famille: 'pratique',
        type: C.POINTS[p.sorte][0],
        la: p.la,
        lo: p.lo,
        distance: p.distance,
        source: 'OpenStreetMap',
      }));
  } catch {
    $('alerte').textContent = 'La liste des points d’eau ne se charge pas.';
  }
  peindre();
}
$('rayon').addEventListener('change', e => {
  E.km = +e.target.value;
  if (E.endroit) {
    Vue.scene?.rayon(E.km);
    chercher();
  }
});
$('fichier').addEventListener('change', e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (f) importer(f);
});
$('fiche').addEventListener('click', e => {
  if (e.target === $('fiche')) return $('fiche').close();
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  const c = E.carnet[E.ouvert];
  if (d.fait === 'fermer') $('fiche').close();
  else if (d.fait === 'aller') {
    const x = trouver(E.ouvert);
    $('fiche').close();
    document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: x.la, lo: x.lo, nom: nomDe(x) } }));
  } else if (d.fait === 'pied') {
    const x = trouver(E.ouvert);
    $('fiche').close();
    balade.aPied(x);
  } else if (d.fait === 'souvenir') souvenir();
  else if (d.etoile) ecrire(E.ouvert, { etoiles: c?.etoiles === +d.etoile ? 0 : +d.etoile });
  else if (d.fait === 'ecouter') ecouter(e.target);
  else if (d.fait === 'histoire') histoire(trouver(E.ouvert));
  else if (d.statut) {
    const s = c?.statut === d.statut ? '' : d.statut;
    ecrire(E.ouvert, {
      statut: s,
      date: s === 'visite' ? c?.date || new Date().toLocaleDateString('sv-SE') : '',
      note: $('note').value.trim(),
    });
  } else if (d.retirer && confirm('Retirer cette photo du carnet ?'))
    ecrire(E.ouvert, { photos: c.photos.filter((_, i) => i !== +d.retirer) });
});
$('liste-nom').addEventListener('change', e => ecrire(E.ouvert, { liste: e.target.value.trim().slice(0, 60) }));
async function souvenir() {
  const x = E.carnet[E.ouvert] || trouver(E.ouvert),
    b = $('souvenir');
  b.textContent = 'Préparation…';
  try {
    const r = await partagerImage(await imageSouvenir(x, nomDe(x)), nomDe(x));
    b.textContent = r || 'Image souvenir';
  } catch {
    b.textContent = 'Image impossible à préparer';
  }
}
// Lecture à voix haute : par le navigateur, ou par le téléphone dans l'application.
let parle = false;
const voix = () => (window.AppAlentours?.lire ? 'app' : 'speechSynthesis' in window ? 'web' : '');
function taire() {
  if (!parle) return;
  parle = false;
  if (voix() === 'app') window.AppAlentours.taire();
  else speechSynthesis.cancel();
  const b = document.querySelector('[data-fait=ecouter]');
  if (b) b.textContent = 'Écouter';
}
function ecouter(b) {
  if (parle) return taire();
  const t = [...$('histoire').querySelectorAll('p:not(.source):not(.panne)')].map(p => p.innerText).join(' ');
  if (!t) return;
  parle = true;
  b.textContent = 'Arrêter la lecture';
  if (voix() === 'app') return window.AppAlentours.lire(t);
  const u = new SpeechSynthesisUtterance(t);
  u.lang = 'fr-FR';
  u.onend = taire;
  speechSynthesis.speak(u);
}
addEventListener('lecture-finie', taire);
// La note est enregistrée pendant la frappe, pour la fiche où elle a été écrite.
let minuterieNote,
  noteEnAttente = null;
function enregistrerNote() {
  clearTimeout(minuterieNote);
  const n = noteEnAttente;
  noteEnAttente = null;
  if (n) ecrire(n.id, { note: n.texte });
}
$('note').addEventListener('input', () => {
  noteEnAttente = { id: E.ouvert, texte: $('note').value.trim() };
  clearTimeout(minuterieNote);
  minuterieNote = setTimeout(enregistrerNote, 600);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) enregistrerNote();
}); // l'application est quittée en pleine frappe
$('date').addEventListener('change', e => ecrire(E.ouvert, { date: e.target.value }));
$('ajout-photo').addEventListener('change', async e => {
  const F = [...e.target.files],
    id = E.ouvert;
  e.target.value = '';
  const P = [];
  let ratees = 0;
  for (const f of F)
    try {
      P.push(await reduire(f));
    } catch {
      ratees++;
    }
  if (P.length) await ecrire(id, { photos: [...(E.carnet[id]?.photos || []), ...P] });
  if (ratees) $('fiche-alerte').textContent = ratees + ' photo(s) dans un format que ce navigateur ne sait pas lire.';
});
$('fiche').addEventListener('close', () => {
  taire();
  enregistrerNote();
  if (!$('fiche').open) E.ouvert = null;
  mesurer();
}); // une autre fiche a pu s'ouvrir entre-temps
