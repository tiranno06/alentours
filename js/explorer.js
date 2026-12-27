import * as L from '../vendor/leaflet/leaflet-src.esm.js';
import * as C from './calculs.js';
import * as S from './sources.js';
import * as R from './reserve.js';
import { lire, HEURE } from './reseau.js';
import { V as Vue, mesurer } from './vue.js';

const { esc, FAMILLES } = C, $ = id => document.getElementById(id);
const E = { endroit: null, km: 10, lieux: [], carnet: {}, masquees: new Set(), quoi: 'tous', limite: 40, demande: 0, attente: 0, pannes: [], anciennes: [], jours: null, idee: 0, ouvert: null };
let carte, fond, points, rond, photosVues = [];

const enLieux = n => n.toLocaleString('fr-FR') + (n > 1 ? ' lieux' : ' lieu');
const nomDe = x => x.nom || x.type || 'Lieu sans nom';
const nomJour = j => { const d = new Date(j + 'T12:00:00'), n = Math.round((d - new Date().setHours(12, 0, 0, 0)) / 864e5); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : d.toLocaleDateString('fr-FR', { weekday: 'long' }); };

export { preparer as pret };
let promesse = null;
const jourCourt = j => nomJour(j) === 'aujourd’hui' ? 'Auj.' : new Date(j + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace(/^./, c => c.toUpperCase());
function preparer() {
  return promesse ||= (async () => {
    carte = L.map('carte', { preferCanvas: true, zoomControl: false }).setView([46.6, 2.4], 6);
    carte.attributionControl.setPrefix('');
    points = L.layerGroup().addTo(carte);
    carte.on('moveend', () => { $('chercher-ici').hidden = !E.endroit || E.quoi === 'carnet' || L.latLng(E.endroit.la, E.endroit.lo).distanceTo(carte.getCenter()) < E.km * 700; });
    new ResizeObserver(() => carte.invalidateSize()).observe($('carte'));
    try { for (const x of await R.lireCarnet()) E.carnet[x.id] = x; } catch { $('alerte').textContent = 'Cet appareil n’autorise pas l’enregistrement : tes visites et tes notes ne seront pas gardées.'; }
    $('ouvrir-carnet').hidden = !Object.keys(E.carnet).length; $('ouvrir-carnet').lastChild.textContent = enLieux(Object.keys(E.carnet).length);
    if (Vue.mode !== 'relief') changerFond(Vue.mode);
  })();
}
function changerFond(k) {
  if (fond) fond.remove();
  fond = L.tileLayer(S.FONDS[k], { maxZoom: 19, minZoom: 5, attribution: '© IGN' }).addTo(carte);
}

document.addEventListener('vue', async e => { await preparer(); if (e.detail === 'relief') return peindre(); changerFond(e.detail); carte.invalidateSize(); recadrer(); peindre(); });
function recadrer() { // la carte à plat montre le carnet, ou les environs de l'endroit
  const V = E.quoi === 'carnet' ? visibles() : [];
  if (V.length) carte.fitBounds(V.map(x => [x.la, x.lo]), { padding: [40, 40], maxZoom: 13, animate: false }); else if (E.endroit) cadrer();
}
export const dansLeCarnet = () => E.quoi === 'carnet', rayon = () => E.km;
export const fermerCarnet = () => { E.quoi = 'tous'; };
export function quitter() { E.demande++; Object.assign(E, { endroit: null, quoi: 'tous', lieux: [], jours: null, attente: 0, pannes: [] }); if (carte) { carte.setView([46.6, 2.4], 6); $('chercher-ici').hidden = true; peindre(); } }

export async function montrer(endroit) {
  await preparer(); carte.invalidateSize();
  if (!endroit) return peindre();
  if (E.endroit && E.endroit.la === endroit.la && E.endroit.lo === endroit.lo) return;
  E.endroit = endroit; E.idee = 0; E.quoi = E.quoi === 'carnet' ? 'tous' : E.quoi;
  chercher(); chercherMeteo();
}

// La liste des monuments est livrée avec le site (voir outils/monuments.py) : rien à demander ailleurs.
let index = null; const carres = new Map();
async function fichier(nom) { const r = await fetch('donnees/monuments/' + nom + '.json'); if (!r.ok) throw new Error(nom); return r.json(); }
async function monuments(la, lo) {
  index ||= await fichier('index');
  const L2 = await Promise.all(C.carres(la, lo, E.km).filter(k => index.cases.includes(k)).map(async k => { if (!carres.has(k)) carres.set(k, C.lireMonuments(await fichier(k))); return carres.get(k); }));
  return L2.flat();
}

async function chercher() {
  const { la, lo } = E.endroit, moi = ++E.demande, brut = [];
  Object.assign(E, { lieux: [], pannes: [], anciennes: [], limite: 40 });
  recadrer(); $('chercher-ici').hidden = true;
  const prendre = (nom, lecture) => ({ nom, lecture });
  const T = [prendre('les monuments historiques', monuments(la, lo).then(l => [{ ancienne: null }, l])),
    ...S.ign(la, lo, E.km).map(u => prendre('les lieux de l’IGN', lire(u, { attente: 25000 }).then(r => [r, C.lireIgn(r.donnees)])))];
  E.attente = T.length; peindre();
  // Chaque source s'affiche dès qu'elle arrive.
  await Promise.all(T.map(async t => {
    let L2 = [], ancienne = null, panne = false;
    try { const [r, l] = await t.lecture; L2 = l; ancienne = r.ancienne; } catch { panne = true; }
    if (moi !== E.demande) return;
    if (panne && !E.pannes.includes(t.nom)) E.pannes.push(t.nom);
    if (ancienne) E.anciennes.push(ancienne);
    brut.push(...L2); E.attente--;
    E.lieux = C.fusionner(brut, la, lo, E.km); peindre();
  }));
}
async function chercherMeteo() {
  const moi = E.endroit; E.jours = null; peindreMeteo();
  let J = 'panne';
  try { const { donnees, ancienne } = await lire(S.meteo(moi.la, moi.lo), { duree: HEURE }); if (!ancienne || Date.now() - ancienne < 12 * HEURE) J = C.joursMeteo(donnees, new Date()); } catch { /* dit à l'écran */ }
  if (moi === E.endroit) { E.jours = J; peindreMeteo(); }
}
function cadrer() {
  const [o, s, e, n] = C.cadre(E.endroit.la, E.endroit.lo, E.km);
  carte.fitBounds([[s, o], [n, e]], { animate: false });
}

const statut = x => E.carnet[x.id]?.statut || '';
function visibles() {
  const base = E.quoi === 'carnet' ? Object.values(E.carnet).map(x => ({ ...x, distance: E.endroit ? C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) : null })).sort((a, b) => a.distance - b.distance) : E.lieux;
  return base.filter(x => !E.masquees.has(x.famille));
}

function peindreMeteo() {
  const z = $('sortie'), J = E.jours; z.hidden = !E.endroit;
  if (!E.endroit) return;
  if (J === null) { z.innerHTML = '<p class="doux">Lecture de la météo…</p>'; return; }
  if (J === 'panne' || !J.length) { z.innerHTML = '<p>La météo ne répond pas. <button type="button" class="lien" data-fait="meteo">Réessayer</button></p>'; return; }
  const m = C.meilleurJour(J), I = C.idees(E.lieux, E.carnet).slice(0, 12), x = I.length ? I[E.idee % I.length] : null;
  z.innerHTML = `<h2>${m.beau ? 'Le bon jour pour sortir : ' + nomJour(m.jour) : 'Pas de beau temps en vue'}</h2>
    <p>${m.beau ? '' : 'Le moins mauvais jour est ' + nomJour(m.jour) + ' : '}${C.ciel(m)}, ${m.temperature}°, vent ${m.vent} km/h${m.pluie ? ', ' + m.pluie.toLocaleString('fr-FR') + ' mm de pluie' : ''}.</p>
    ${x ? `<p class="idee">Une idée, à ${C.enKm(x.distance)} : <button type="button" class="lien" data-lieu="${esc(x.id)}">${esc(x.nom)}</button>${I.length > 1 ? ' <button type="button" class="petit" data-fait="autre">Autre idée</button>' : ''}</p>` : ''}
    <ol class="jours">${J.map(d => `<li${d.jour === m.jour ? ' class="choisi"' : ''}><b>${esc(jourCourt(d.jour))}</b><span>${d.temperature}°</span><span>${C.ciel(d)}</span></li>`).join('')}</ol>`;
}

function peindre() {
  peindreMeteo();
  const V = visibles(), nCarnet = Object.keys(E.carnet).length, N = {};
  for (const x of E.quoi === 'carnet' ? Object.values(E.carnet) : E.lieux) N[x.famille] = (N[x.famille] || 0) + 1;
  $('ouvrir-carnet').hidden = !nCarnet; $('ouvrir-carnet').lastChild.textContent = enLieux(nCarnet);
  montrerLieux(V);
  document.querySelectorAll('[data-quoi]').forEach(b => b.setAttribute('aria-pressed', b.dataset.quoi === E.quoi));
  $('nb-carnet').textContent = nCarnet;
  $('rayon').value = E.km;
  const etat = [];
  if (E.quoi === 'carnet') etat.push(nCarnet ? '' : 'Ton carnet est vide. Ouvre un lieu et choisis « À voir » ou « Visité ».');
  else {
    etat.push(E.attente ? 'Recherche en cours…' : E.endroit ? `${enLieux(E.lieux.length)} à ${E.km} km autour de ${esc(E.endroit.nom)}.` : 'Choisis un endroit pour voir ce qu’il y a autour.');
    if (E.pannes.length) etat.push(`<span class="panne">Sans réponse pour l’instant : ${E.pannes.join(' et ')}.</span> <button type="button" class="lien" data-fait="relancer">Réessayer</button>`);
    if (E.anciennes.length) etat.push('Source injoignable : liste enregistrée le ' + E.anciennes.sort((a, b) => a - b)[0].toLocaleDateString('fr-FR') + '.');
  }
  $('etat').innerHTML = etat.filter(Boolean).join(' ');
  $('familles').innerHTML = Object.entries(FAMILLES).filter(([k]) => N[k]).map(([k, [nom, c]]) => `<button type="button" data-famille="${k}" aria-pressed="${!E.masquees.has(k)}"><i style="background:${c}"></i>${nom} <span>${N[k]}</span></button>`).join('');
  $('liste').innerHTML = V.slice(0, E.limite).map(x => `<li><button type="button" data-lieu="${esc(x.id)}"><i style="background:${FAMILLES[x.famille][1]}"></i><span><b>${esc(nomDe(x))}</b><small>${esc(x.nom ? x.type : FAMILLES[x.famille][0])}${x.distance == null ? '' : ', à ' + C.enKm(x.distance)}</small></span>${statut(x) ? `<em class="${statut(x)}">${statut(x) === 'visite' ? 'Visité' : 'À voir'}</em>` : ''}</button></li>`).join('');
  $('plus').hidden = V.length <= E.limite; $('plus').textContent = `Afficher la suite (${V.length - E.limite})`;
  $('sauvegarde').hidden = E.quoi !== 'carnet';
  if (Vue.mode === 'relief') return;
  points.clearLayers(); if (rond) { rond.remove(); rond = null; }
  if (E.endroit && E.quoi !== 'carnet') rond = L.circle([E.endroit.la, E.endroit.lo], { radius: E.km * 1000, color: '#07090b', weight: 2, dashArray: '10 7', fill: false, interactive: false }).addTo(carte);
  for (const x of [...V].reverse()) {
    const s = statut(x);
    L.circleMarker([x.la, x.lo], { radius: s ? 9 : 6, color: s === 'visite' ? '#07090b' : s ? '#ffd23f' : '#fff', weight: s ? 3.5 : 1.5, fillColor: FAMILLES[x.famille][1], fillOpacity: 1 })
      .bindTooltip(esc(nomDe(x))).on('click', () => ouvrir(x.id)).addTo(points);
  }
}

// Dans la vue en relief : un point par lieu, et une étiquette pour les plus connus.
let montres = '';
const rang = x => x.distance / 1000 + (x.famille === 'monument' ? 3 : 0) - (x.article ? 2 : 0) - (x.photo ? 1 : 0);
function montrerLieux(V) {
  if (!Vue.scene || !E.endroit) return; const L2 = V.filter(x => C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) < E.km * 1200), cle = L2.map(x => x.id).join() + E.endroit.la;
  if (cle === montres && !E.attente) { if (Vue.scene.nbLieux() === L2.length) return; } montres = cle;
  const noms = [...L2].filter(x => x.nom).sort((a, b) => rang(a) - rang(b)).slice(0, 14).map(x => x.id);
  Vue.scene.lieux(L2.map(x => ({ id: x.id, la: x.la, lo: x.lo, nom: nomDe(x), couleur: FAMILLES[x.famille][1] })), noms);
}
document.addEventListener('ouvrir-lieu', e => ouvrir(e.detail));

// ── la fiche d'un lieu ──
function trouver(id) { return E.lieux.find(x => x.id === id) || E.carnet[id]; }
async function ouvrir(id) {
  const x = trouver(id); if (!x) return;
  const loin = !E.endroit || C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo) > E.km * 1200;
  E.ouvert = id; $('fiche-alerte').textContent = '';
  const credit = x.photo ? `<figure><img src="${esc(S.photo(x.photo, 800))}" alt="${esc(nomDe(x))}" referrerpolicy="no-referrer"><figcaption><a href="${esc(S.pagePhoto(x.photo))}" target="_blank" rel="noopener">Auteur et licence de la photo (Wikimedia Commons)</a></figcaption></figure>` : '';
  const prudence = ['ruine', 'fort', 'mine', 'grotte'].includes(x.famille) ? '<p class="prudence">Regarde depuis l’extérieur : ce type de lieu peut s’effondrer, et il est souvent privé.</p>' : '';
  $('fiche-corps').innerHTML = `${credit}<h2 id="fiche-titre">${esc(nomDe(x))}</h2>
    <p class="doux"><i style="background:${FAMILLES[x.famille][1]}"></i>${esc(x.type)}${E.endroit ? ', à ' + C.enKm(C.distance(E.endroit.la, E.endroit.lo, x.la, x.lo)) + ' de ' + esc(E.endroit.nom) : ''}</p>
    ${prudence}<div id="histoire">${x.article || x.notice ? '<p class="doux">Recherche de son histoire…</p>' : '<p>Aucun texte n’accompagne ce lieu. Il vient de la carte de l’IGN.</p>'}</div>
    <p><a class="bouton" href="https://www.google.com/maps/dir/?api=1&amp;destination=${x.la.toFixed(6)},${x.lo.toFixed(6)}" target="_blank" rel="noopener">Itinéraire</a>${loin ? ' <button type="button" data-fait="aller">Y voler</button>' : ''}</p>`;
  $('fiche-corps').querySelector('img')?.addEventListener('error', e => e.target.closest('figure').remove());
  peindreCarnet();
  if (!$('fiche').open) $('fiche').showModal();
  $('fiche').scrollTop = 0;
  if (Vue.mode !== 'relief') carte.panTo([x.la, x.lo]); else if (!loin) Vue.scene.viser(x);
  mesurer();
  if (x.article || x.notice) histoire(x);
}
async function histoire(x) {
  const [w, m] = await Promise.allSettled([x.article ? lire(S.resume(x.article)) : null, x.notice ? lire(S.notice(x.notice)) : null]);
  if (E.ouvert !== x.id) return;
  const H = [], n = m.value?.donnees?.data?.[0], a = w.value?.donnees?.extract;
  if (a) H.push(`<p>${esc(a)}</p><p class="source"><a href="https://fr.wikipedia.org/wiki/${encodeURIComponent(x.article)}" target="_blank" rel="noopener">Lire l’article sur Wikipédia</a></p>`);
  if (n) {
    const faits = [['Époque', n.Siecle_de_la_campagne_principale_de_construction], ['Protection', n.Date_et_typologie_de_la_protection], ['Ce qui est protégé', n.Precision_de_la_protection], ['Propriétaire', n.Statut_juridique_de_l_edifice]].filter(f => f[1]);
    H.push((n.Historique ? `<p>${esc(n.Historique)}</p>` : '') + `<dl>${faits.map(([k, v]) => `<dt>${k}</dt><dd>${esc(String(v).replace(/;/g, ', '))}</dd>`).join('')}</dl>
      <p class="source"><a href="https://www.pop.culture.gouv.fr/notice/merimee/${encodeURIComponent(x.notice)}" target="_blank" rel="noopener">Fiche du ministère de la Culture</a></p>`);
  }
  const panne = w.status === 'rejected' || m.status === 'rejected';
  if (panne) H.push('<p class="panne">Une des sources ne répond pas. <button type="button" class="lien" data-fait="histoire">Réessayer</button></p>');
  $('histoire').innerHTML = H.join('') || '<p>Aucun texte trouvé pour ce lieu.</p>';
}
function peindreCarnet() {
  const c = E.carnet[E.ouvert] || {};
  document.querySelectorAll('[data-statut]').forEach(b => b.setAttribute('aria-pressed', b.dataset.statut === c.statut));
  $('quand').hidden = c.statut !== 'visite'; $('date').value = c.date || '';
  if (document.activeElement !== $('note')) $('note').value = c.note || '';
  photosVues.forEach(URL.revokeObjectURL); photosVues = [];
  $('photos').replaceChildren(...(c.photos || []).map((p, i) => {
    const u = URL.createObjectURL(p); photosVues.push(u);
    const li = document.createElement('li');
    li.innerHTML = `<a href="${u}" target="_blank"><img src="${u}" alt="Ma photo ${i + 1}"></a><button type="button" data-retirer="${i}" aria-label="Retirer la photo ${i + 1}">Retirer</button>`;
    return li;
  }));
}
async function ecrire(id, change) {
  const x = trouver(id); if (!x) return false;
  const { distance: _, ...base } = x, avant = E.carnet[id], c = { ...base, statut: '', date: '', note: '', photos: [], ...avant, ...change };
  const vide = !c.statut && !c.note && !c.photos.length;
  try {
    if (vide) { await R.oublier(id); delete E.carnet[id]; } else { await R.noter(c); E.carnet[id] = c; }
    $('fiche-alerte').textContent = '';
    navigator.storage?.persist?.().catch(() => {}); // demande au navigateur de ne pas effacer le carnet
  } catch { $('fiche-alerte').textContent = 'Non enregistré : l’appareil refuse ou manque de place.'; }
  if (E.ouvert === id) peindreCarnet();
  peindre();
}
async function reduire(fichier) { // les photos sont réduites à 1600 pixels : elles prennent dix fois moins de place
  const im = await createImageBitmap(fichier, { imageOrientation: 'from-image' }), k = Math.min(1, 1600 / Math.max(im.width, im.height)), z = document.createElement('canvas');
  z.width = Math.round(im.width * k); z.height = Math.round(im.height * k); z.getContext('2d').drawImage(im, 0, 0, z.width, z.height); im.close();
  return new Promise((ok, ko) => z.toBlob(b => b ? ok(b) : ko(new Error('image')), 'image/jpeg', .85));
}

// ── sauvegarde ──
const enTexte = b => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = ko; r.readAsDataURL(b); });
function enImage(t) { const [tete, corps] = t.split(','), o = Uint8Array.from(atob(corps), c => c.charCodeAt(0)); return new Blob([o], { type: tete.slice(5).split(';')[0] }); }
async function exporter() {
  const carnet = await Promise.all(Object.values(E.carnet).map(async x => ({ ...x, photos: await Promise.all((x.photos || []).map(enTexte)) })));
  const nom = 'alentours-' + new Date().toLocaleDateString('sv-SE') + '.json', texte = JSON.stringify({ site: 'alentours', version: 1, carnet });
  if (window.AppAlentours) { // application Android : elle range le fichier elle-même
    $('alerte').textContent = window.AppAlentours.enregistrer(nom, texte) ? 'Sauvegarde rangée dans les Téléchargements du téléphone. Elle contient tes notes et tes photos.' : 'La sauvegarde n’a pas pu être écrite.'; return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([texte], { type: 'application/json' })); a.download = nom; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  $('alerte').textContent = 'Sauvegarde prête. Elle contient tes notes et tes photos : range-la dans un endroit privé.';
}
async function importer(fichier) {
  try {
    const X = C.verifierSauvegarde(JSON.parse(await fichier.text())).map(x => ({ ...x, photos: x.photos.map(enImage) }));
    await R.noterTout(X); for (const x of X) E.carnet[x.id] = x;
    $('alerte').textContent = `${enLieux(X.length)} remis dans ton carnet.`;
  } catch (e) { $('alerte').textContent = e instanceof SyntaxError ? 'Fichier illisible. Ton carnet n’a pas changé.' : e.message + ' Ton carnet n’a pas changé.'; }
  peindre();
}

// ── gestes ──
$('vue-explorer').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.lieu) ouvrir(d.lieu);
  else if (d.famille) { E.masquees.has(d.famille) ? E.masquees.delete(d.famille) : E.masquees.add(d.famille); const k = d.famille; peindre(); document.querySelector(`[data-famille="${k}"]`)?.focus(); }
  else if (d.quoi) {
    E.quoi = d.quoi; E.limite = 40; if (Vue.mode !== 'relief') recadrer(); peindre();
    if (!E.endroit) document.dispatchEvent(new Event('carnet-ouvert'));
  }
  else if (d.fait === 'autre') { E.idee++; peindreMeteo(); document.querySelector('[data-fait="autre"]')?.focus(); }
  else if (d.fait === 'meteo') chercherMeteo();
  else if (d.fait === 'relancer') chercher();
  else if (b.id === 'plus') { E.limite += 80; peindre(); }
  else if (b.id === 'exporter') exporter();
  else if (b.id === 'choisir-fichier') $('fichier').click();
});
$('chercher-ici').addEventListener('click', () => { const c = carte.getCenter(); document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: c.lat, lo: c.lng } })); });
$('ouvrir-carnet').addEventListener('click', () => { E.quoi = 'carnet'; peindre(); document.dispatchEvent(new Event('carnet-ouvert')); });
$('rayon').addEventListener('change', e => { E.km = +e.target.value; if (E.endroit) { Vue.scene?.rayon(E.km); chercher(); } });
$('fichier').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; if (f) importer(f); });
$('fiche').addEventListener('click', e => {
  if (e.target === $('fiche')) return $('fiche').close();
  const d = e.target.closest('button')?.dataset; if (!d) return; const c = E.carnet[E.ouvert];
  if (d.fait === 'fermer') $('fiche').close();
  else if (d.fait === 'aller') { const x = trouver(E.ouvert); $('fiche').close(); document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la: x.la, lo: x.lo, nom: nomDe(x) } })); }
  else if (d.fait === 'histoire') histoire(trouver(E.ouvert));
  else if (d.statut) { const s = c?.statut === d.statut ? '' : d.statut; ecrire(E.ouvert, { statut: s, date: s === 'visite' ? c?.date || new Date().toLocaleDateString('sv-SE') : '', note: $('note').value.trim() }); }
  else if (d.retirer && confirm('Retirer cette photo du carnet ?')) ecrire(E.ouvert, { photos: c.photos.filter((_, i) => i !== +d.retirer) });
});
// La note est enregistrée pendant la frappe, pour la fiche où elle a été écrite.
let minuterieNote, noteEnAttente = null;
function enregistrerNote() { clearTimeout(minuterieNote); const n = noteEnAttente; noteEnAttente = null; if (n) ecrire(n.id, { note: n.texte }); }
$('note').addEventListener('input', () => { noteEnAttente = { id: E.ouvert, texte: $('note').value.trim() }; clearTimeout(minuterieNote); minuterieNote = setTimeout(enregistrerNote, 600); });
$('date').addEventListener('change', e => ecrire(E.ouvert, { date: e.target.value }));
$('ajout-photo').addEventListener('change', async e => {
  const F = [...e.target.files], id = E.ouvert; e.target.value = ''; const P = []; let ratees = 0;
  for (const f of F) try { P.push(await reduire(f)); } catch { ratees++; }
  if (P.length) await ecrire(id, { photos: [...(E.carnet[id]?.photos || []), ...P] });
  if (ratees) $('fiche-alerte').textContent = ratees + ' photo(s) dans un format que ce navigateur ne sait pas lire.';
});
$('fiche').addEventListener('close', () => { enregistrerNote(); E.ouvert = null; mesurer(); });
