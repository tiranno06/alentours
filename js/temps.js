// Onglet « Remonter le temps » : photos et cartes d'autrefois, rideau avant / après, film, âge des bâtiments et météo d'un jour passé.
import { ages, tempsPasse } from './calculs.js';
import * as S from './sources.js';
import { lire, JOUR } from './reseau.js';
import { V, changerVue } from './vue.js';

const $ = id => document.getElementById(id), nombre = n => n.toLocaleString('fr-FR');
let ici = null, actif = false, demande = 0, montree = 0, film = 0, vu = '';

$('epoques').innerHTML = S.EPOQUES.map(([nom, , , detail], i) => `<button type="button" data-epoque="${i}">${nom}<small>${detail}</small></button>`).join('');
$('t-date').max = new Date(Date.now() - 6 * JOUR).toLocaleDateString('sv-SE');

export function montrer(endroit) { actif = true; const cle = endroit ? endroit.la + ',' + endroit.lo : ''; if (cle !== vu) { vu = cle; ici = endroit; $('t-meteo').innerHTML = ''; arreter(); poserRideau(false); peindre(0); if (endroit) lireAges(); } }
export function quitter() { actif = false; demande++; arreter(); poserRideau(false); peindre(0); }

function peindre(i, texte = '') {
  montree = i; document.querySelectorAll('[data-epoque]').forEach(b => b.setAttribute('aria-pressed', +b.dataset.epoque === i)); $('epoque-etat').textContent = texte; $('rideau').querySelector('.g').textContent = S.EPOQUES[i][0];
}
async function choisir(i) {
  const moi = ++demande; if (!V.scene) { peindre(0, 'Les époques ont besoin de la vue en relief, que cet appareil n’affiche pas.'); return 'sans'; }
  if (V.mode !== 'relief') changerVue('relief');
  const avant = V.scene.etat().epoque; peindre(i, 'Chargement…'); const r = await V.scene.epoque(i);
  if (moi !== demande || r === 'ancien' || !actif) return 'ancien';
  peindre(r === 'ok' ? i : avant, { ok: '', attente: 'Le relief arrive. Réessaie dans un instant.', vide: 'L’IGN n’a pas d’image de cette époque ici.', panne: 'L’IGN ne répond pas. Réessaie dans un instant.' }[r]); return r;
}
$('epoques').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { arreter(); choisir(+b.dataset.epoque); } });

// ── rideau ──
const curseur = $('rideau').querySelector('input');
function placer() { const v = +curseur.value; $('rideau').style.setProperty('--x', v + '%'); V.scene?.rideau(v / 100); }
function poserRideau(oui) { if ($('rideau').hidden === !oui) return; $('rideau').hidden = !oui; $('avant-apres').setAttribute('aria-pressed', oui); if (oui) placer(); else V.scene?.rideau(null); }
curseur.addEventListener('input', placer);
$('avant-apres').addEventListener('click', async () => {
  if (!$('rideau').hidden) return poserRideau(false); arreter();
  if (!montree) for (const i of [4, 3, 1, 6]) { const r = await choisir(i); if (r === 'ok') break; if (r !== 'vide') return; } // la première époque disponible, en commençant par 1950
  if (montree && actif) poserRideau(true);
});

// ── film : du plus ancien à aujourd'hui ──
function arreter() { film++; $('film').setAttribute('aria-pressed', false); $('film').textContent = 'Voir le film'; }
$('film').addEventListener('click', async () => {
  if ($('film').getAttribute('aria-pressed') === 'true') return arreter(); poserRideau(false); const moi = ++film; $('film').setAttribute('aria-pressed', true); $('film').textContent = 'Arrêter';
  for (let i = S.EPOQUES.length - 1; i >= 0; i--) { const r = await choisir(i); if (moi !== film) return; if (r === 'ok') { $('epoque-etat').textContent = S.EPOQUES[i][0]; await new Promise(f => setTimeout(f, 3200)); } else if (r !== 'vide') break; if (moi !== film) return; }
  const dernier = $('epoque-etat').textContent; arreter(); if (montree === 0 && dernier === S.EPOQUES[0][0]) $('epoque-etat').textContent = '';
});

// ── l'âge des bâtiments ──
async function lireAges() {
  const moi = ici, z = $('t-ages'); z.innerHTML = '<p class="doux">Lecture…</p>'; let html;
  try {
    const { donnees } = await lire(S.agesBatiments(moi.la, moi.lo, 1), { duree: 30 * JOUR, attente: 25000 }), A = ages(donnees.features || []), max = Math.max(1, ...A.tranches.map(t => t.n));
    html = A.dates < 20 ? '<p>Trop peu de bâtiments datés ici pour en dire quelque chose.</p>' : `<p>Autour de ce point, la moitié des bâtiments datés a été construite avant ${A.milieu}.</p><ul class="barres">${A.tranches.map((t, i) => `<li class="moi" style="--v:${t.n / max};--i:${i}"><span>${t.nom}</span><b>${nombre(t.n)}</b></li>`).join('')}</ul>
      <p class="source">${nombre(A.dates)} bâtiments datés sur ${nombre(A.total)}${A.total >= 5000 ? ' (les 5 000 premiers)' : ''}, dans un carré de 2 km. Ce sont ceux encore debout : les maisons démolies n’y sont pas. Les dates anciennes sont souvent approximatives. Source : IGN.</p>`;
  } catch { html = '<p class="panne">L’IGN ne répond pas. <button type="button" class="lien" data-ages>Réessayer</button></p>'; }
  if (moi === ici) z.innerHTML = html;
}
$('t-ages').addEventListener('click', e => { if (e.target.closest('[data-ages]')) lireAges(); });

// ── la météo d'un jour passé ──
$('t-meteo-form').addEventListener('submit', async e => {
  e.preventDefault(); const jour = $('t-date').value, z = $('t-meteo'), moi = ici; if (!jour || !ici) { z.innerHTML = '<p>Choisis d’abord une date.</p>'; return; }
  z.innerHTML = '<p class="doux">Lecture…</p>'; let html;
  try {
    const t = tempsPasse((await lire(S.meteoPassee(ici.la, ici.lo, jour), { duree: 365 * JOUR })).donnees), date = new Date(jour + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    html = t ? `<p class="verdict"><b>${t.mot}</b><span>${date.replace(/^./, c => c.toUpperCase())} : de ${t.min}° à ${t.max}°${t.pluie ? `, ${nombre(t.pluie)} mm d’eau` : ', sans pluie'}${t.neige ? `, ${nombre(t.neige)} cm de neige` : ''}.</span></p><p class="source">Estimation recalculée à partir des mesures de l’époque, pour une zone d’une dizaine de kilomètres ou plus. Source : Open-Meteo, données Copernicus.</p>` : '<p>Pas de données pour ce jour.</p>';
  } catch (x) { html = `<p class="panne">${/429/.test(x.message) ? 'Trop de demandes aujourd’hui pour cette source gratuite. Réessaie demain.' : 'Open-Meteo ne répond pas. Réessaie dans un instant.'}</p>`; }
  if (moi === ici) z.innerHTML = html;
});
