// Réglages (finesse, taille du texte, place occupée, copie du carnet), aide du premier passage, et un mot quand une source traîne.
import { V, dire } from './vue.js';
import { viderCopies } from './reserve.js';
import { possible as copiePossible } from './copie.js';
import { FINESSES, TAILLES, lireReglage, garderReglage, finesseVoulue, appliquerTaille } from './reglages.js';

const $ = id => document.getElementById(id),
  choix = (id, T, v) =>
    `<select id="${id}">${Object.entries(T)
      .map(([k, n]) => `<option value="${k}"${k === v ? ' selected' : ''}>${n}</option>`)
      .join('')}</select>`;
const enMo = o => (o < 1e6 ? 'moins de 1 Mo' : Math.round(o / 1e6).toLocaleString('fr-FR') + ' Mo');
async function place() {
  const e = await navigator.storage?.estimate?.().catch(() => null);
  if ($('place'))
    $('place').textContent =
      e?.usage != null ? `Alentours occupe ${enMo(e.usage)} sur cet appareil, ton carnet compris.` : 'La place occupée n’est pas connue.';
}

export function ouvrir() {
  const copie = +lireReglage('copie', '0'),
    d = $('reglages');
  d.innerHTML = `<button type="button" class="fermer" data-r="fermer">Fermer</button><h2 id="reglages-titre">Réglages</h2>
    <label>Taille du texte ${choix('r-texte', TAILLES, lireReglage('texte', '100'))}</label>
    <label>Finesse de la vue en relief ${choix('r-qualite', FINESSES, lireReglage('qualite', 'auto'))}</label>
    <p class="doux">« Automatique » montre tout par wifi, et allège la vue avec les données mobiles.</p>
    <h3>Mon carnet</h3><p>${copiePossible() ? (copie ? `Copié le ${new Date(copie).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} pour la sauvegarde de ton téléphone. Si elle est activée (Réglages du téléphone, Comptes et sauvegarde), ton carnet revient tout seul sur un téléphone neuf.` : 'Il sera copié pour la sauvegarde de ton téléphone dès ta prochaine note.') : 'Il n’existe que sur cet appareil. Enregistre un fichier de temps en temps.'}</p>
    <p><button type="button" data-r="carnet">Ouvrir mon carnet et sa sauvegarde</button></p>
    <h3>Place occupée</h3><p id="place">Calcul…</p><p><button type="button" data-r="vider">Effacer les images gardées</button></p><p class="doux">Ton carnet n’est pas touché. Les lieux déjà vus se rechargeront depuis internet.</p>
    <h3>Aide</h3><p><button type="button" data-r="aide">Revoir les gestes utiles</button></p>`;
  d.showModal();
  place();
}
$('reglages').addEventListener('change', e => {
  if (e.target.id === 'r-texte') {
    garderReglage('texte', e.target.value);
    appliquerTaille();
  } else if (e.target.id === 'r-qualite') {
    garderReglage('qualite', e.target.value);
    V.scene?.qualite(finesseVoulue());
  }
});
$('reglages').addEventListener('click', async e => {
  const r = e.target.closest('[data-r]')?.dataset.r;
  if (e.target === $('reglages') || r === 'fermer') return $('reglages').close();
  if (r === 'carnet') {
    $('reglages').close();
    location.hash = 'explorer';
    $('ouvrir-carnet').click();
  } else if (r === 'vider') {
    await Promise.all([caches.delete('alentours-vues').catch(() => {}), viderCopies()]);
    place();
    e.target.textContent = 'Images effacées';
  } else if (r === 'aide') {
    $('reglages').close();
    garderReglage('aide', '');
    location.hash = 'explorer';
    aider();
    if (document.body.classList.contains('accueil')) dire('Choisis un endroit : l’aide s’affichera au-dessus.', 6000);
  }
});
$('ouvrir-reglages').addEventListener('click', ouvrir);

export function aider() {
  const z = $('aide');
  z.hidden = lireReglage('aide') === 'vue';
  if (z.hidden) return;
  z.innerHTML = `<h2>Trois choses à savoir</h2><ol><li>${matchMedia('(pointer: coarse)').matches ? 'Un doigt déplace la vue, deux doigts la tournent, la penchent et rapprochent.' : 'Glisse pour te déplacer, molette pour te rapprocher, bouton droit pour tourner.'}</li><li>Touche un lieu pour lire son histoire, puis « À voir » ou « Visité » pour le garder dans ton carnet.</li><li>Les quatre onglets du bas parlent tous du même endroit.</li></ol><p><button type="button">Compris</button></p>`;
}
$('aide').addEventListener('click', e => {
  if (e.target.closest('button')) {
    garderReglage('aide', 'vue');
    aider();
  }
});

// Une lecture qui dure : le dire, plutôt que de laisser croire à une panne.
const depuis = new WeakMap();
setInterval(() => {
  if (document.hidden) return;
  for (const p of document.querySelectorAll('p.doux')) {
    if (!/^(Lecture|Recherche)[^.]*…$/.test(p.textContent)) continue;
    if (!depuis.has(p)) depuis.set(p, Date.now());
    else if (Date.now() - depuis.get(p) > 5000) p.textContent += ' La source est lente, encore quelques secondes.';
  }
}, 1500);
appliquerTaille();
aider();
