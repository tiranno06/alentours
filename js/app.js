// L'endroit choisi (commun à tous les onglets) et la navigation.
import { esc } from './calculs.js';
import { lire, JOUR } from './reseau.js';
import { nettoyerCopies } from './reserve.js';
import * as S from './sources.js';
import * as explorer from './explorer.js';

const $ = id => document.getElementById(id);
const ONGLETS = ['explorer', 'commune', 'ciel', 'temps'], MODULES = { explorer };
let endroit = null, propositions = [], saisie = 0;

try { const e = JSON.parse(localStorage.getItem('alentours_endroit')); if (Number.isFinite(e?.la) && Number.isFinite(e?.lo)) endroit = { la: e.la, lo: e.lo, nom: String(e.nom || '') }; } catch { /* premier passage */ }

const ongletActif = () => ONGLETS.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'explorer';
function afficherOnglet() {
  const actif = ongletActif();
  for (const o of ONGLETS) $('vue-' + o).hidden = o !== actif;
  document.querySelectorAll('nav a').forEach(a => a.hash.slice(1) === actif ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
  MODULES[actif]?.montrer(endroit);
}
function choisir(e) {
  endroit = e; saisie++;
  try { localStorage.setItem('alentours_endroit', JSON.stringify(e)); } catch { /* navigation privée */ }
  $('q').value = e.nom; proposer([]); dire(''); $('q').blur();
  MODULES[ongletActif()]?.montrer(endroit);
}
const dire = t => { $('message').textContent = t; };
function proposer(L) {
  propositions = L;
  $('propositions').innerHTML = L.map((x, i) => `<li><button type="button" data-i="${i}"><b>${esc(x.nom)}</b> <span>${esc(x.detail)}</span></button></li>`).join('');
  $('propositions').hidden = !L.length;
}
async function chercher(texte, prendre) {
  const moi = ++saisie; texte = texte.trim();
  if (texte.length < 3) { proposer([]); if (prendre) dire('Écris au moins trois lettres.'); return; }
  try {
    const { donnees } = await lire(S.chercherEndroit(texte), { duree: 30 * JOUR, attente: 8000 });
    if (moi !== saisie) return;
    const L = (donnees.features || []).map(f => ({ nom: f.properties.label, detail: f.properties.context || '', lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1] }));
    if (prendre && L[0]) return choisir({ la: L[0].la, lo: L[0].lo, nom: L[0].nom });
    proposer(L); dire(L.length ? '' : 'Aucun endroit trouvé en France avec ce nom.');
  } catch { if (moi === saisie) dire('La recherche ne répond pas. Réessaie dans un instant, ou déplace la carte.'); }
}

let minuterie;
$('q').addEventListener('input', e => { clearTimeout(minuterie); minuterie = setTimeout(() => chercher(e.target.value, false), 300); });
$('q').addEventListener('focus', e => e.target.select());
$('recherche').addEventListener('submit', e => { e.preventDefault(); clearTimeout(minuterie); chercher($('q').value, true); });
$('propositions').addEventListener('click', e => { const x = propositions[e.target.closest('button')?.dataset.i]; if (x) choisir({ la: x.la, lo: x.lo, nom: x.nom }); });
document.addEventListener('click', e => { if (!e.target.closest('#recherche')) proposer([]); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') proposer([]); });

export async function choisirPoint(la, lo) {
  const moi = ++saisie; let nom = 'Point sur la carte';
  try { nom = (await lire(S.nomDuPoint(la, lo), { attente: 5000 })).donnees[0]?.nom || nom; } catch { /* le nom n'est qu'un confort */ }
  if (moi === saisie) choisir({ la, lo, nom });
}
$('ici').addEventListener('click', () => {
  if (!navigator.geolocation) return dire('Cet appareil ne donne pas sa position. Écris plutôt une ville.');
  dire('Recherche de ta position…');
  navigator.geolocation.getCurrentPosition(p => choisirPoint(p.coords.latitude, p.coords.longitude),
    () => dire('Position refusée ou introuvable. Écris plutôt une ville.'), { timeout: 12000, maximumAge: 3e5 });
});
document.addEventListener('chercher-ici', e => choisirPoint(e.detail.la, e.detail.lo));

addEventListener('hashchange', afficherOnglet);
if (endroit) $('q').value = endroit.nom;
afficherOnglet();
nettoyerCopies();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
