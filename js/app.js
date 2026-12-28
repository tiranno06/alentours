// L'endroit choisi (commun à tous les onglets) et la navigation.
import { esc, classerEndroits } from './calculs.js';
import { lire, JOUR } from './reseau.js';
import { nettoyerCopies } from './reserve.js';
import * as S from './sources.js';
import * as explorer from './explorer.js';
import * as commune from './commune.js';
import * as ciel from './ciel.js';
import * as temps from './temps.js';
import { fermerOutil } from './outils3d.js';
import { brancher as brancherTelephone } from './telephone.js';
import './preferences.js';
import './refaire.js';
import { lireLien } from './album.js';
import { dire, voyager, versEspace, changerAmbiance, mesurer } from './vue.js';

const $ = id => document.getElementById(id);
const ONGLETS = ['explorer', 'commune', 'ciel', 'temps'],
  MODULES = { explorer, commune, ciel, temps };
let endroit = null,
  propositions = [],
  saisie = 0;

try {
  const e = JSON.parse(localStorage.getItem('alentours_endroit'));
  if (Number.isFinite(e?.la) && Number.isFinite(e?.lo)) endroit = { la: e.la, lo: e.lo, nom: String(e.nom || '') };
} catch {
  /* premier passage */
}

const ongletActif = () => (ONGLETS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'explorer');
function afficherOnglet() {
  const actif = ongletActif(),
    carnet = actif === 'explorer' && explorer.dansLeCarnet(),
    vide = !endroit && !carnet;
  $('accueil').hidden = !vide;
  document.body.classList.toggle('accueil', vide);
  for (const o of ONGLETS) $('vue-' + o).hidden = vide || o !== actif;
  document
    .querySelectorAll('nav a')
    .forEach(a => (a.hash.slice(1) === actif ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.querySelector('nav u').style.transform = `translateX(${ONGLETS.indexOf(actif) * 100}%)`;
  animerTitre(document.querySelector(vide ? '#accueil h1' : '#vue-' + actif + ' h1'));
  document.querySelector('.defile').scrollTop = 0;
  fermerOutil();
  changerAmbiance(actif);
  if (actif !== 'temps') temps.quitter();
  MODULES[actif]?.montrer(endroit);
  mesurer();
}
function animerTitre(h) {
  // chaque mot arrive l'un après l'autre
  h.replaceChildren(
    ...h.textContent
      .trim()
      .split(/\s+/)
      .flatMap((m, i) => {
        const z = document.createElement('span');
        z.textContent = m;
        z.style.setProperty('--i', i);
        return [z, ' '];
      }),
  );
}
function choisir(e) {
  endroit = e;
  saisie++;
  try {
    localStorage.setItem('alentours_endroit', JSON.stringify(e));
  } catch {
    /* navigation privée */
  }
  $('q').value = e.nom;
  proposer([]);
  dire('');
  $('q').blur();
  fermerOutil();
  explorer.fermerCarnet();
  nommerCommune('');
  voyager(e, explorer.rayon());
  afficherOnglet();
}
function proposer(L) {
  propositions = L;
  $('propositions').innerHTML = L.map(
    (x, i) => `<li><button type="button" data-i="${i}"><b>${esc(x.nom)}</b> <span>${esc(x.detail)}</span></button></li>`,
  ).join('');
  $('propositions').hidden = !L.length;
}
// Une commune est centrée sur sa mairie : le milieu de son territoire tombe souvent dans les champs.
async function retenir(x) {
  const moi = ++saisie;
  let { la, lo } = x;
  proposer([]);
  if (x.code)
    try {
      const c = (await lire(S.mairie(x.code), { attente: 3000 })).donnees.mairie?.coordinates;
      if (c) [lo, la] = c;
    } catch {
      /* le milieu de la commune convient */
    }
  if (moi === saisie) choisir({ la, lo, nom: x.nom });
}
async function chercher(texte, prendre) {
  const moi = ++saisie;
  texte = texte.trim();
  if (texte.length < 3) {
    proposer([]);
    if (prendre) dire('Écris au moins trois lettres.');
    return;
  }
  try {
    const R = await Promise.allSettled(S.chercherEndroit(texte).map(u => lire(u, { duree: 30 * JOUR, attente: 8000 })));
    if (moi !== saisie) return;
    if (R.every(r => r.status === 'rejected')) throw new Error('recherche');
    const L = classerEndroits(
      R.map(r => r.value?.donnees.features || []),
      texte,
    );
    if (prendre && L[0]) return retenir(L[0]);
    proposer(L);
    dire(L.length ? '' : 'Aucun endroit trouvé en France avec ce nom.');
  } catch {
    if (moi === saisie) dire('La recherche ne répond pas. Réessaie dans un instant, ou déplace la carte.');
  }
}

let minuterie;
$('q').addEventListener('input', e => {
  clearTimeout(minuterie);
  minuterie = setTimeout(() => chercher(e.target.value, false), 300);
});
$('q').addEventListener('focus', e => e.target.select());
$('recherche').addEventListener('submit', e => {
  e.preventDefault();
  clearTimeout(minuterie);
  chercher($('q').value, true);
});
$('propositions').addEventListener('click', e => {
  const x = propositions[e.target.closest('button')?.dataset.i];
  if (x) retenir(x);
});
document.addEventListener('click', e => {
  if (!e.target.closest('#recherche')) proposer([]);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') proposer([]);
});

export async function choisirPoint(la, lo, connu) {
  const moi = ++saisie;
  let nom = connu || 'Point sur la carte';
  if (!connu)
    try {
      nom = (await lire(S.nomDuPoint(la, lo), { attente: 5000 })).donnees[0]?.nom || nom;
    } catch {
      /* le nom n'est qu'un confort */
    }
  if (moi === saisie) choisir({ la, lo, nom });
}
$('ici').addEventListener('click', () => {
  if (!navigator.geolocation) return dire('Cet appareil ne donne pas sa position. Écris plutôt une ville.');
  dire('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(
    p => choisirPoint(p.coords.latitude, p.coords.longitude),
    () => dire('Position refusée ou introuvable. Écris plutôt une ville.'),
    { timeout: 12000, maximumAge: 3e5 },
  );
});
document.addEventListener('chercher-ici', async e => {
  const d = e.detail;
  await choisirPoint(d.la, d.lo, d.nom);
  if (d.fiche) explorer.ouvrirFiche(d.fiche);
});
$('surprise').addEventListener('click', () => explorer.surprise().catch(() => dire('La liste des lieux ne se charge pas.')));

document.querySelector('.departs').addEventListener('click', e => {
  const b = e.target.closest('[data-la]');
  if (b) choisir({ la: +b.dataset.la, lo: +b.dataset.lo, nom: b.firstChild.textContent });
});
$('espace').addEventListener('click', () => {
  endroit = null;
  saisie++;
  $('q').value = '';
  dire('');
  try {
    localStorage.removeItem('alentours_endroit');
  } catch {
    /* navigation privée */
  }
  fermerOutil();
  explorer.quitter();
  versEspace();
  afficherOnglet();
});
document.addEventListener('carnet-ouvert', afficherOnglet);
const nommerCommune = nom => {
  $('commune-nom').textContent = nom ? nom + ', à la loupe' : 'Ta commune à la loupe';
};
document.addEventListener('commune-connue', e => nommerCommune(e.detail));

function listeRecue() {
  // un lien « #liste=… » envoyé par quelqu'un
  if (!location.hash.startsWith('#liste=')) return;
  const r = lireLien(location.hash);
  history.replaceState(null, '', '#explorer');
  if (r) explorer.recevoirListe(r);
  else dire('Ce lien de liste est incomplet : demande qu’on te le renvoie.', 8000);
}
addEventListener('hashchange', () => {
  listeRecue();
  afficherOnglet();
});
if (endroit) {
  $('q').value = endroit.nom;
  voyager(endroit, explorer.rayon(), true);
}
explorer.pret().then(() => {
  listeRecue();
  afficherOnglet();
  brancherTelephone({ choisirPoint, chercher });
});
nettoyerCopies();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

// L'application Android se propose seulement sur un téléphone Android, et si elle est en ligne.
if (/Android/.test(navigator.userAgent) && !window.AppAlentours)
  fetch('application/version.json')
    .then(r => {
      $('application').hidden = !r.ok;
    })
    .catch(() => {});
