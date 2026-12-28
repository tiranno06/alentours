// Pendant la marche : être guidé le long d'un tracé, et enregistrer son propre chemin pour le revoir ensuite sur le relief.
// La position reste sur l'appareil. L'écran doit rester allumé : le navigateur ne suit pas une marche en veille.
import * as C from './calculs.js';
import { surTrace, prochainVirage, ajouterPosition } from './sorties.js';
import { V, dire, tracer, donnerFichier } from './vue.js';
import { lireReglage, garderReglage } from './reglages.js';

const { esc, enKm } = C,
  $ = id => document.getElementById(id),
  COTES = ['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest'];
let suivi = null,
  veille = null,
  mode = '',
  trace = null,
  fait = 0,
  dites = new Set(),
  loin = 0,
  marche = null,
  titre = '',
  etapes = [],
  derniere = 0;
export const actif = () => mode;

export const duree = x => {
  const m = Math.max(1, Math.round(x));
  return m < 60 ? m + ' min' : C.enHeure(Math.floor(m / 60), m % 60 || null);
};
const vibrer = m => {
  try {
    navigator.vibrate?.(m);
  } catch {
    /* rien */
  }
};
async function garderEcran() {
  try {
    veille = await navigator.wakeLock?.request('screen');
  } catch {
    veille = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && mode) garderEcran();
});
const panneau = html => {
  const z = $('guide');
  z.hidden = !html;
  z.innerHTML = html;
};

function partir(m) {
  if (!navigator.geolocation) {
    dire('Cet appareil ne donne pas sa position.', 6000);
    return false;
  }
  arreter(true);
  mode = m;
  derniere = 0;
  garderEcran();
  suivi = navigator.geolocation.watchPosition(
    p => recevoir({ la: p.coords.latitude, lo: p.coords.longitude, precision: p.coords.accuracy, quand: p.timestamp || Date.now() }),
    e => {
      if (!derniere) {
        dire(
          e.code === 1 ? 'Sans ta position, impossible de te suivre.' : 'Ta position n’arrive pas. Sors à découvert, puis réessaie.',
          8000,
        );
        if (e.code === 1) arreter(true);
      }
    },
    { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 },
  );
  return true;
}
export function guider(nom, T, lieux = []) {
  if (!partir('guide')) return;
  trace = T;
  titre = nom;
  fait = 0;
  loin = 0;
  dites = new Set();
  etapes = lieux.filter(l => l.le !== undefined && l.nom);
  panneau(`<h2>${esc(nom)}</h2><p class="grand">Recherche de ta position…</p>${bouton}`);
}
// Dans l'application, le téléphone enregistre lui-même la marche : elle continue écran éteint et application fermée. Le site ne fait que lire ses positions.
const App = window.AppAlentours?.commencerMarche ? window.AppAlentours : null;
let lecture = null,
  lus = 0;
function lireTelephone() {
  if (mode !== 'marche' || !marche) return;
  const L = App.positionsMarche().split('\n').filter(Boolean),
    neufs = L.slice(lus);
  lus = L.length;
  let dernier = null;
  for (const l of neufs) {
    const [la, lo, precision, quand] = l.trim().split(' ').map(Number);
    if (Number.isFinite(quand)) {
      dernier = { la, lo, precision, quand };
      ajouterPosition(marche.P, dernier);
    }
  }
  if (dernier) {
    if (V.mode === 'relief') V.scene?.vie.montrerIci(dernier.la, dernier.lo);
    document.dispatchEvent(new CustomEvent('ma-position', { detail: dernier }));
    if (marche.P.length > 1) tracer(marche.P.map(x => [x[0], x[1]]));
  }
  panneau(
    `<h2>Ma marche</h2><p class="grand"><b>${enKm(C.longueur(marche.P))}</b><span>depuis ${duree((Date.now() - marche.debut) / 6e4)}</span></p><p class="doux">${L.length ? 'Tu peux éteindre l’écran : l’enregistrement continue.' : 'Recherche de ta position…'}</p>${bouton}`,
  );
}
function suivreTelephone(debut) {
  mode = 'marche';
  lus = 0;
  marche = { debut, P: [] };
  clearInterval(lecture);
  lecture = setInterval(() => {
    if (!document.hidden) lireTelephone();
  }, 4000);
  lireTelephone();
}
if (App) {
  addEventListener('marche', e => {
    if (e.detail === 'oui') {
      arreter(true);
      garderReglage('marche_debut', String(Date.now()));
      suivreTelephone(Date.now());
    } else
      dire(
        e.detail === 'position'
          ? 'Sans ta position précise, impossible d’enregistrer ta marche.'
          : 'L’enregistrement n’a pas pu démarrer. Réessaie dans un instant.',
        8000,
      );
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && lecture) lireTelephone();
  });
  setTimeout(() => {
    const debut = +lireReglage('marche_debut', '0');
    if (App.marcheActive()) suivreTelephone(debut || Date.now());
    else if (!debut) App.oublierMarche();
    else if (App.positionsMarche()) {
      suivreTelephone(debut);
      arreter(true);
    }
  }, 1500); // l'application a été fermée pendant la marche
}
export function enregistrer() {
  if (App) return App.marcheActive() ? undefined : App.commencerMarche();
  if (!partir('marche')) return;
  marche = { debut: Date.now(), P: [] };
  panneau(`<h2>Ma marche</h2><p class="grand">Recherche de ta position…</p>${bouton}`);
}
const bouton = '<p class="boutons"><button type="button" data-guide="arret">Arrêter</button></p>';

function recevoir(p) {
  derniere = Date.now();
  if (V.mode === 'relief') V.scene?.vie.montrerIci(p.la, p.lo);
  document.dispatchEvent(new CustomEvent('ma-position', { detail: p }));
  if (mode === 'marche') {
    if (ajouterPosition(marche.P, p)) {
      if (marche.P.length === 2 || marche.P.length % 6 === 0) tracer(marche.P.map(x => [x[0], x[1]]));
      if (marche.P.length % 10 === 0) sauver();
    }
    return panneau(
      `<h2>Ma marche</h2><p class="grand"><b>${enKm(C.longueur(marche.P))}</b><span>depuis ${duree((Date.now() - marche.debut) / 6e4)}</span></p><p class="doux">${p.precision > 35 ? 'Position imprécise pour l’instant : à découvert, elle s’améliore.' : 'Garde l’écran allumé : le chemin s’arrête en veille.'}</p>${bouton}`,
    );
  }
  const s = surTrace(trace, p.la, p.lo, fait);
  if (!s) return;
  let mot,
    detail = '';
  if (s.ecart > Math.max(60, p.precision * 1.5)) {
    const debut = fait === 0 && s.ecart > 300;
    mot = `Le chemin est à ${enKm(s.ecart)}, ${COTES[Math.round(s.retour / 45) % 8]}`;
    detail = debut ? 'Rejoins d’abord le tracé.' : 'Tu t’en es éloigné.';
    if (++loin === 3 && !debut) vibrer([300, 150, 300]);
  } else {
    loin = 0;
    fait = Math.max(fait, s.fait);
    const v = prochainVirage(trace, s.fait),
      e = etapes.find(x => x.le > s.fait - 30);
    mot =
      s.reste < 40
        ? 'Tu es arrivé au bout'
        : !v
          ? 'Tout droit jusqu’au bout'
          : v.dans < 25
            ? v.cote === 'demi-tour'
              ? 'Fais demi-tour'
              : 'Tourne ' + v.cote
            : `Dans ${enKm(v.dans)}, ${v.cote === 'demi-tour' ? 'demi-tour' : v.cote}`;
    if (v && v.dans < 25) {
      const k = Math.round((s.fait + v.dans) / 40);
      if (!dites.has(k)) {
        dites.add(k);
        vibrer(200);
      }
    }
    if (e) {
      const d = Math.max(0, e.le - s.fait);
      detail = d < 120 ? `Tout près : ${esc(e.nom)}` : `Prochain lieu : ${esc(e.nom)}, dans ${enKm(d)}`;
      if (d < 120 && !dites.has(e.id)) {
        dites.add(e.id);
        vibrer([100, 80, 100]);
      }
    }
  }
  panneau(
    `<h2>${esc(titre)}</h2><p class="grand"><b>${mot}</b><span>${detail}</span></p>${fait ? `<p>Fait : ${enKm(s.fait)}. Reste : ${enKm(s.reste)}.</p>` : ''}${bouton}`,
  );
}
function sauver() {
  garderReglage('marche', marche ? JSON.stringify(marche) : '');
} // une coupure ne fait pas perdre le chemin
export function arreter(silence) {
  if (lecture) {
    clearInterval(lecture);
    lecture = null;
    App.arreterMarche();
    lireTelephone();
    garderReglage('marche_debut', '');
    setTimeout(() => App.oublierMarche(), 1500);
  }
  if (suivi !== null) navigator.geolocation.clearWatch(suivi);
  suivi = null;
  veille?.release?.().catch(() => {});
  veille = null;
  const m = mode;
  mode = '';
  panneau('');
  V.scene?.vie.dessinerPoints([]);
  document.dispatchEvent(new CustomEvent('ma-position', { detail: null }));
  if (m === 'marche' && marche) {
    const X = marche;
    marche = null;
    garderReglage('marche', '');
    if (X.P.length > 1 && C.longueur(X.P) > 50) garder(X);
    else if (!silence) dire('Marche trop courte : rien n’a été gardé.', 6000);
  }
}

// ── marches gardées sur l'appareil (les 30 dernières) ──
export const marches = () => {
  try {
    return JSON.parse(lireReglage('marches', '[]'));
  } catch {
    return [];
  }
};
function garder(x) {
  const T = x.P.length > 1500 ? C.reechantillonner(x.P, 1500).map(p => [+p[0].toFixed(6), +p[1].toFixed(6)]) : x.P.map(p => [p[0], p[1]]),
    fin = x.P.at(-1)[2],
    m = { debut: x.debut, minutes: Math.round((fin - x.debut) / 6e4), metres: Math.round(C.longueur(T)), T };
  garderReglage('marches', JSON.stringify([m, ...marches()].slice(0, 30)));
  document.dispatchEvent(new CustomEvent('marche-finie', { detail: m }));
}
export const nomMarche = m =>
  'Marche du ' + new Date(m.debut).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
export const effacerMarche = debut => garderReglage('marches', JSON.stringify(marches().filter(m => m.debut !== debut)));
export const enGpx = m =>
  donnerFichier(
    'alentours-marche-' + new Date(m.debut).toLocaleDateString('sv-SE') + '.gpx',
    C.versGpx(nomMarche(m), m.T, []),
    'application/gpx+xml',
  );
$('guide').addEventListener('click', e => {
  if (e.target.closest('[data-guide=arret]')) arreter();
});
{
  let x = null;
  try {
    x = JSON.parse(lireReglage('marche') || 'null');
  } catch {
    /* abîmée */
  }
  if (x?.P?.length > 1) {
    garderReglage('marche', '');
    if (C.longueur(x.P) > 50) garder(x);
  }
} // l'application avait été fermée en pleine marche
