// Ce que l'on voit derrière le texte : la vue en relief (scene.js), ou la carte à plat si l'appareil n'affiche pas la 3D.
import { creer } from './scene.js';
const $ = id => document.getElementById(id),
  etroit = matchMedia('(max-width: 760px) and (min-height: 481px)');
const annoncer = (nom, detail) => document.dispatchEvent(new CustomEvent(nom, { detail }));
export const V = { scene: null, mode: 'plan' };
let ambiance = 'explorer',
  en_route = 0;

let effacer;
export function dire(t, duree) {
  clearTimeout(effacer);
  $('message').textContent = t;
  if (duree) effacer = setTimeout(() => dire(''), duree);
}
$('message').addEventListener('click', () => dire(''));
try {
  V.scene = creer($('toile'), $('etiquettes'), $('voile'), {
    surLieu: id => annoncer('ouvrir-lieu', id),
    surSol: p => annoncer('sol-touche', p),
    surEtat: e => {
      if (e === 'commune') annoncer('commune-connue', V.scene.nomCommune);
      else if (e === 'perdue') sansRelief('La vue en relief s’est arrêtée. Voici le plan à la place.');
      else
        dire(
          e === 'sol'
            ? 'Le relief de l’IGN ne répond pas. Essaie le plan, ou reviens dans un instant.'
            : 'Le détail des bâtiments ne répond pas : la vue reste plus simple.',
          8000,
        );
    },
    surLenteur: () => {
      if (V.mode === 'relief') dire('La vue en relief est lente sur cet appareil. Le bouton « Plan » est plus rapide.', 8000);
    },
  });
  V.mode = 'relief';
  V.scene.prete.catch(() => sansRelief('Les images de la Terre ne se chargent pas. Voici le plan à la place.'));
} catch {
  sansRelief('');
}

function sansRelief(texte) {
  V.scene?.pause(true);
  V.scene = null;
  V.mode = 'plan';
  if (texte) dire(texte);
  document.querySelector('[data-vue=relief]').hidden = true;
  document.body.classList.remove('vol');
  peindre();
  queueMicrotask(() => annoncer('vue', 'plan'));
}
function peindre() {
  document.body.classList.toggle('a-plat', V.mode !== 'relief');
  document.querySelectorAll('[data-vue]').forEach(b => b.setAttribute('aria-pressed', b.dataset.vue === V.mode));
}
export function changerVue(mode) {
  if (mode === 'relief' && !V.scene) return;
  V.mode = mode;
  peindre();
  V.scene?.pause(mode !== 'relief');
  mesurer();
  annoncer('vue', mode);
}

// Le voyage : le texte s'efface pendant le vol, sauf à l'ouverture du site où l'on retrouve sa page tout de suite.
export async function voyager(endroit, km, discret) {
  if (!V.scene) return;
  const moi = ++en_route;
  document.body.classList.toggle('vol', !discret && V.mode === 'relief');
  $('cap').textContent = 'En route : ' + endroit.nom;
  try {
    await V.scene.aller(endroit, km, discret);
  } catch {
    /* déjà dit par « prete » */
  }
  if (!V.gestes && V.mode === 'relief') {
    V.gestes = true;
    try {
      if (!localStorage.getItem('alentours_gestes')) {
        localStorage.setItem('alentours_gestes', '1');
        dire(
          matchMedia('(pointer: coarse)').matches
            ? 'Un doigt déplace la vue. Deux doigts tournent, penchent et rapprochent.'
            : 'Glisse pour te déplacer, molette pour te rapprocher, bouton droit pour tourner.',
          7000,
        );
      }
    } catch {
      /* navigation privée */
    }
  }
  if (moi === en_route) document.body.classList.remove('vol');
}
export async function versEspace() {
  ++en_route;
  document.body.classList.remove('vol');
  if (V.mode !== 'relief' && V.scene) changerVue('relief');
  await V.scene?.espace();
}
export function changerAmbiance(o) {
  ambiance = o;
  V.scene?.ambiance(o);
  mesurer();
}

// La place prise par le texte, pour garder le lieu au milieu de ce qui reste visible.
export function mesurer() {
  if (!V.scene) return;
  const p = ($('fiche').open ? $('fiche') : !$('outil').hidden ? $('outil') : $('panneau')).getBoundingClientRect(),
    accueil = document.body.classList.contains('accueil');
  if (etroit.matches) V.scene.marge(0, Math.min(innerHeight * 0.62, innerHeight - p.top));
  else V.scene.marge(p.right * (accueil ? 0.7 : 1), 0);
}
new ResizeObserver(mesurer).observe($('panneau'));
addEventListener('resize', mesurer);

// Sur téléphone, le panneau a trois hauteurs : petit, moyen, grand. On touche la poignée ou on la fait glisser.
const T = ['petit', 'moyen', 'grand'];
let taille = 1,
  depart = null;
export function hauteurPanneau(n) {
  taille = Math.max(0, Math.min(2, n));
  document.body.dataset.panneau = T[taille];
  $('poignee').setAttribute('aria-label', taille === 2 ? 'Réduire le panneau' : 'Agrandir le panneau');
}
$('poignee').addEventListener('pointerdown', e => {
  depart = e.clientY;
  $('poignee').setPointerCapture(e.pointerId);
});
$('poignee').addEventListener('pointerup', e => {
  const d = e.clientY - depart;
  if (depart !== null && Math.abs(d) > 24) {
    hauteurPanneau(taille + (d > 0 ? -1 : 1));
    depart = 'glisse';
  }
});
$('poignee').addEventListener('click', () => {
  if (depart === 'glisse') {
    depart = null;
    return;
  }
  hauteurPanneau(taille === 2 ? 1 : taille + 1);
});
hauteurPanneau(1);
peindre();

document.querySelector('.vues').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.vue) changerVue(d.vue);
  else if (d.zoom) V.scene?.rapprocher(d.zoom === '+' ? 0.62 : 1.6);
  else if (d.centrer !== undefined) V.scene?.viser(null);
});
$('passer').addEventListener('click', () => V.scene?.passer());

// Un tracé (balade, trajet, fichier GPX), dessiné sur le relief et sur la carte à plat. T : [[lon, lat], …] ou null.
export function tracer(T) {
  V.trace = T;
  V.scene?.tracer(T);
  annoncer('trace', T);
}
// Fichiers et partage : l'application Android s'en charge elle-même, le navigateur sinon.
export function donnerFichier(nom, contenu, type) {
  if (window.AppAlentours && typeof contenu === 'string') return window.AppAlentours.enregistrer(nom, contenu) ? 'app' : 'non';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([contenu], { type }));
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'oui';
}
document.addEventListener('photographier', () => V.scene?.photographier()); // redessine la vue juste avant de la copier
