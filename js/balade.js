// Balades : aller à pied à un lieu, boucle surprise, lieux sur la route, fichiers GPX. Le tracé se dessine sur la vue.
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, JOUR } from './reseau.js';
import { V, tracer, donnerFichier } from './vue.js';

const { esc, enKm } = C, $ = id => document.getElementById(id);
let courante = null, moi = 0, contexte = null; // contexte : ce qu'explorer.js prête (endroit, lieux, lecture des monuments, ouverture d'une fiche)
export const brancher = c => { contexte = c; };
const montrer = html => { $('balade').hidden = !html; $('balade').innerHTML = html; };
export function effacer() { moi++; courante = null; montrer(''); if (V.trace) tracer(null); }
const attendre = t => montrer(`<p class="doux">${t}</p>`), rate = t => montrer(`<p class="panne">${t}</p><button type="button" data-balade="fermer">Fermer</button>`);

async function calculer(P, profil, attente = 25000) { const r = (await lire(S.trajet(P, profil), { duree: 30 * JOUR, attente })).donnees, T = r.geometry?.coordinates; if (!T || T.length < 2) throw new Error('trajet'); return { T, metres: r.distance ?? C.longueur(T), minutes: r.duration }; }
async function relief(T) { try { const P = C.reechantillonner(T, Math.min(140, Math.max(20, Math.round(C.longueur(T) / 60)))), Z = (await lire(S.altitudesDe(P))).donnees.elevations.map(z => typeof z === 'number' ? z : z.z); if (Z.some(z => !(z > -100 && z < 5000))) return null; return { Z, ...C.denivele(Z) }; } catch { return null; } }
function profil(Z, metres) {
  const a = Math.min(...Z), b = Math.max(a + 20, ...Z), P = Z.map((z, i) => `${(i / (Z.length - 1) * 300).toFixed(1)},${(78 - (z - a) / (b - a) * 70).toFixed(1)}`).join(' ');
  return `<svg class="courbe" viewBox="0 0 300 96" role="img" aria-label="Relief du parcours, de ${Math.round(a)} à ${Math.round(Math.max(...Z))} mètres"><polygon points="0,80 ${P} 300,80"/><polyline points="${P}"/><text x="0" y="94">${Math.round(Z[0])} m d’altitude</text><text x="300" y="94" text-anchor="end">${enKm(metres)}</text></svg>`;
}
const liste = L => L.length ? `<ul class="lignes serres-non">${L.map(l => `<li><button type="button" class="lien" data-lieu="${esc(l.id)}">${esc(l.nom || l.type)}</button> <span>${esc(l.type)}${l.le === undefined ? '' : l.le < 60 ? ', au départ' : `, au bout de ${enKm(l.le)}`}</span></li>`).join('')}</ul>` : '';
async function presenter(titre, r, options = {}) {
  const jeton = moi; tracer(r.T); const M = options.voiture ? null : await relief(r.T); if (jeton !== moi) return; const L = options.lieux || [];
  courante = { titre, T: r.T, lieux: L };
  montrer(`<h2>${esc(titre)}</h2><p><b>${enKm(r.metres)}</b>, environ <b>${C.enDuree(options.voiture ? r.minutes / 60 : C.dureeMarche(r.metres, M?.montee || 0))}</b>${options.voiture ? ' en voiture, sans les bouchons' : ' de marche'}${M ? `, ${M.montee} m de montée` : ''}.</p>${M ? profil(M.Z, r.metres) : ''}${options.mot ? `<p>${options.mot}</p>` : ''}${liste(L)}
    <p class="boutons">${options.boucle ? '<button type="button" data-balade="autre">Une autre boucle</button> ' : ''}<button type="button" data-balade="gpx">Garder le tracé (GPX)</button> <button type="button" data-balade="fermer">Fermer</button></p>
    <p class="source">${options.source || 'Chemins de l’IGN. Certains peuvent être privés, fermés ou abîmés : regarde les panneaux sur place.'}</p>`);
  $('balade').scrollIntoView({ block: 'nearest' });
}
export async function aPied(x) {
  const e = contexte.endroit(); if (!e) return; moi++; const jeton = moi; attendre('Recherche du chemin…');
  try { const r = await calculer([e, x], 'pedestrian'); if (jeton === moi) await presenter(`À pied jusqu’à ${x.nom || 'ce lieu'}`, r); } catch { if (jeton === moi) rate('Aucun chemin trouvé, ou l’IGN ne répond pas.'); }
}
let heures = 2;
export async function boucle(h = heures) {
  const e = contexte.endroit(); if (!e) return; heures = h; moi++; const jeton = moi; attendre('Je cherche une jolie boucle…');
  let cible = h * 4100, mieux = null; const cap = Math.random() * 360, L = contexte.lieux();
  try {
    for (let tour = 0; tour < 2 && (!mieux || mieux.ecart > .2); tour++) { // trois tailles d'un coup, puis on resserre si besoin
      const R = await Promise.allSettled([.75, 1, 1.35].map(async (k, i) => { const E = C.etapesBoucle(L, e.la, e.lo, cible * k, cap + tour * 100 + i * 35); return { r: await calculer([e, ...E, e], 'pedestrian', 13000) }; })); if (jeton !== moi) return;
      for (const { value: v } of R) if (v) { v.ecart = Math.abs(v.r.metres / (h * 4100) - 1); if (!mieux || v.ecart < mieux.ecart) mieux = v; }
      if (mieux) cible *= Math.max(.5, Math.min(1.6, h * 4100 / mieux.r.metres));
    }
    if (!mieux) throw new Error('boucle'); await presenter(`Une boucle d’environ ${C.enDuree(h)}`, mieux.r, { boucle: true, lieux: C.repartir(C.leLong(L.filter(l => l.nom), mieux.r.T, 200), mieux.r.metres, 8), mot: mieux.ecart > .35 ? 'Les chemins du coin n’ont pas permis de tomber juste sur la durée.' : '' });
  } catch { if (jeton === moi) rate('Pas de boucle trouvée ici. Essaie une autre durée, ou un autre point de départ.'); }
}
async function lieuxAutourDe(T, ecart) { // monuments illustrés et belles choses de la nature, au bord du tracé
  const K = new Set(); for (const p of C.reechantillonner(T, Math.min(400, Math.max(2, Math.ceil(C.longueur(T) / 5000))))) C.carres(p[1], p[0], ecart / 1000).forEach(k => K.add(k));
  return C.leLong((await contexte.monumentsDes([...K])).filter(l => l.nom && (l.photo || l.article)), T, ecart);
}
async function surMaRoute(texte, voiture) {
  const e = contexte.endroit(); moi++; const jeton = moi; attendre('Recherche de la route…');
  try {
    const R = await Promise.allSettled(S.chercherEndroit(texte).map(u => lire(u, { duree: 30 * JOUR, attente: 9000 }))), d = C.classerEndroits(R.map(r => r.value?.donnees.features || []), texte)[0]; if (jeton !== moi) return; if (!d) return rate('Je ne trouve pas cette destination en France.');
    const r = await calculer([e, d], voiture ? 'car' : 'pedestrian'); if (jeton !== moi) return; const L = C.repartir(await lieuxAutourDe(r.T, voiture ? 2500 : 400), r.metres, 14); if (jeton !== moi) return;
    await presenter(`De ${e.nom} à ${d.nom}`, r, { voiture, lieux: L, mot: L.length ? `Sur le chemin, à moins de ${voiture ? '2,5 km' : '400 m'} :` : 'Aucun monument illustré au bord de ce trajet.' });
  } catch { if (jeton === moi) rate('Aucun trajet trouvé, ou l’IGN ne répond pas.'); }
}
export async function ouvrirGpx(fichier) {
  moi++; const jeton = moi;
  try {
    const { nom, trace } = C.lireGpx(await fichier.text()), m = C.longueur(trace); document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: trace[0][1], lo: trace[0][0], nom: nom || 'Départ du tracé', garder: true } }));
    await new Promise(r => setTimeout(r, 400)); moi = jeton; const L = await lieuxAutourDe(trace, 300).catch(() => []); await presenter(nom || 'Ton tracé', { T: trace, metres: m }, { lieux: C.repartir(L, m, 12), source: 'Tracé lu dans ton fichier, qui n’est envoyé nulle part. Seules des positions du parcours sont demandées à l’IGN pour le relief.' });
  } catch (x) { rate(esc(/tracé/.test(x.message) ? x.message : 'Ce fichier ne se lit pas.')); }
}
export const formulaire = () => { moi++; if (V.trace) tracer(null); montrer(`<h2>Que voir sur ma route ?</h2><form id="route"><label>Je vais à <input type="search" required autocomplete="off" placeholder="Ville ou adresse"></label><p class="boutons"><button type="submit" value="voiture">En voiture</button> <button type="submit" value="pied">À pied</button> <button type="button" data-balade="fermer">Fermer</button></p></form>`); $('balade').querySelector('input').focus(); };
export const choixDuree = () => { moi++; if (V.trace) tracer(null); montrer(`<h2>Combien de temps as-tu ?</h2><p class="boutons">${[1, 2, 3, 4].map(h => `<button type="button" data-heures="${h}">${h} h</button>`).join(' ')} <button type="button" data-balade="fermer">Fermer</button></p>`); };
$('balade').addEventListener('submit', e => { e.preventDefault(); surMaRoute(e.target.elements[0].value.trim(), e.submitter?.value !== 'pied'); });
$('balade').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset; if (!d) return; if (d.heures) boucle(+d.heures); else if (d.balade === 'fermer') effacer(); else if (d.balade === 'autre') boucle();
  else if (d.balade === 'gpx' && courante) { const r = donnerFichier('alentours-' + C.sansAccent(courante.titre).replace(/[^a-z0-9]+/g, '-').slice(0, 50) + '.gpx', C.versGpx(courante.titre, courante.T, courante.lieux.filter(l => l.nom)), 'application/gpx+xml'); e.target.textContent = r === 'non' ? 'Impossible à enregistrer' : r === 'app' ? 'Rangé dans les Téléchargements' : 'Fichier prêt'; }
});
