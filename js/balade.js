// Balades : aller à pied à un lieu, boucle surprise, lieux sur la route, fichiers GPX. Le tracé se dessine sur la vue.
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, JOUR } from './reseau.js';
import { V, tracer, donnerFichier } from './vue.js';
import * as So from './sorties.js';
import * as guide from './guide.js';

const { esc, enKm, majuscule } = C,
  $ = id => document.getElementById(id);
let courante = null,
  moi = 0,
  contexte = null; // contexte : ce qu'explorer.js prête (endroit, lieux, lecture des monuments, ouverture d'une fiche)
export const brancher = c => {
  contexte = c;
};
const montrer = html => {
  $('balade').hidden = !html;
  $('balade').innerHTML = html;
};
export function effacer() {
  moi++;
  courante = null;
  montrer('');
  if (V.trace) tracer(null);
}
const attendre = t => montrer(`<p class="doux">${t}</p>`),
  rate = t => montrer(`<p class="panne">${t}</p><button type="button" data-balade="fermer">Fermer</button>`);

async function calculer(P, profil, attente = 25000) {
  const r = (await lire(S.trajet(P, profil), { duree: 30 * JOUR, attente })).donnees,
    T = r.geometry?.coordinates;
  if (!T || T.length < 2) throw new Error('trajet');
  return { T, metres: r.distance ?? C.longueur(T), minutes: r.duration };
}
async function relief(T) {
  try {
    const P = C.reechantillonner(T, Math.min(140, Math.max(20, Math.round(C.longueur(T) / 60)))),
      Z = (await lire(S.altitudesDe(P))).donnees.elevations.map(z => (typeof z === 'number' ? z : z.z));
    if (Z.some(z => !(z > -100 && z < 5000))) return null;
    return { Z, ...C.denivele(Z) };
  } catch {
    return null;
  }
}
function profil(Z, metres) {
  const a = Math.min(...Z),
    b = Math.max(a + 20, ...Z),
    P = Z.map((z, i) => `${((i / (Z.length - 1)) * 300).toFixed(1)},${(78 - ((z - a) / (b - a)) * 70).toFixed(1)}`).join(' ');
  return `<svg class="courbe" viewBox="0 0 300 96" role="img" aria-label="Relief du parcours, de ${Math.round(a)} à ${Math.round(Math.max(...Z))} mètres"><polygon points="0,80 ${P} 300,80"/><polyline points="${P}"/><text x="0" y="94">${Math.round(Z[0])} m d’altitude</text><text x="300" y="94" text-anchor="end">${enKm(metres)}</text></svg>`;
}
const liste = L =>
  L.length
    ? `<ul class="lignes serres-non">${L.map(l => `<li><button type="button" class="lien" data-lieu="${esc(l.id)}">${esc(l.nom || l.type)}</button> <span>${esc(l.type)}${l.le === undefined ? '' : l.le < 60 ? ', au départ' : `, au bout de ${enKm(l.le)}`}</span></li>`).join('')}</ul>`
    : '';
async function presenter(titre, r, options = {}) {
  const jeton = moi;
  tracer(r.T);
  const M = options.voiture ? null : await relief(r.T);
  if (jeton !== moi) return;
  const L = options.lieux || [];
  courante = { titre, T: r.T, lieux: L };
  montrer(`<h2>${esc(titre)}</h2><p><b>${enKm(r.metres)}</b>, environ <b>${C.enDuree(options.voiture ? r.minutes / 60 : C.dureeMarche(r.metres, M?.montee || 0))}</b>${options.voiture ? ' en voiture, sans les bouchons' : ' de marche'}${M ? `, ${M.montee} m de montée` : ''}.</p>${M ? profil(M.Z, r.metres) : ''}${options.mot ? `<p>${options.mot}</p>` : ''}${liste(L)}
    <p class="boutons">${options.boucle ? '<button type="button" data-balade="autre">Une autre boucle</button> ' : ''}${options.voiture || options.vue ? '' : '<button type="button" data-balade="guider">Me guider</button> '}<button type="button" data-balade="gpx">Garder le tracé (GPX)</button> <button type="button" data-balade="fermer">Fermer</button></p>
    <p class="source">${options.source || 'Chemins de l’IGN. Certains peuvent être privés, fermés ou abîmés : regarde les panneaux sur place.'}</p>`);
  $('balade').scrollIntoView({ block: 'nearest' });
}
export async function aPied(x) {
  const e = contexte.endroit();
  if (!e) return;
  moi++;
  const jeton = moi;
  attendre('Recherche du chemin…');
  try {
    const r = await calculer([e, x], 'pedestrian');
    if (jeton === moi) await presenter(`À pied jusqu’à ${x.nom || 'ce lieu'}`, r);
  } catch {
    if (jeton === moi) rate('Aucun chemin trouvé, ou l’IGN ne répond pas.');
  }
}
let heures = 2;
export async function boucle(h = heures) {
  const e = contexte.endroit();
  if (!e) return;
  heures = h;
  moi++;
  const jeton = moi;
  attendre('Je cherche une jolie boucle…');
  let cible = h * 4100,
    mieux = null;
  const cap = Math.random() * 360,
    L = contexte.lieux();
  try {
    for (let tour = 0; tour < 2 && (!mieux || mieux.ecart > 0.2); tour++) {
      // trois tailles d'un coup, puis on resserre si besoin
      const R = await Promise.allSettled(
        [0.75, 1, 1.35].map(async (k, i) => {
          const E = C.etapesBoucle(L, e.la, e.lo, cible * k, cap + tour * 100 + i * 35);
          return { r: await calculer([e, ...E, e], 'pedestrian', 13000) };
        }),
      );
      if (jeton !== moi) return;
      for (const { value: v } of R)
        if (v) {
          v.ecart = Math.abs(v.r.metres / (h * 4100) - 1);
          if (!mieux || v.ecart < mieux.ecart) mieux = v;
        }
      if (mieux) cible *= Math.max(0.5, Math.min(1.6, (h * 4100) / mieux.r.metres));
    }
    if (!mieux) throw new Error('boucle');
    await presenter(`Une boucle d’environ ${C.enDuree(h)}`, mieux.r, {
      boucle: true,
      lieux: C.repartir(
        C.leLong(
          L.filter(l => l.nom),
          mieux.r.T,
          200,
        ),
        mieux.r.metres,
        8,
      ),
      mot: mieux.ecart > 0.35 ? 'Les chemins du coin n’ont pas permis de tomber juste sur la durée.' : '',
    });
  } catch {
    if (jeton === moi) rate('Pas de boucle trouvée ici. Essaie une autre durée, ou un autre point de départ.');
  }
}
async function lieuxAutourDe(T, ecart) {
  // monuments illustrés et belles choses de la nature, au bord du tracé
  const K = new Set();
  for (const p of C.reechantillonner(T, Math.min(400, Math.max(2, Math.ceil(C.longueur(T) / 5000)))))
    C.carres(p[1], p[0], ecart / 1000).forEach(k => K.add(k));
  return C.leLong(
    (await contexte.monumentsDes([...K])).filter(l => l.nom && (l.photo || l.article)),
    T,
    ecart,
  );
}
async function surMaRoute(texte, voiture) {
  const e = contexte.endroit();
  moi++;
  const jeton = moi;
  attendre('Recherche de la route…');
  try {
    const R = await Promise.allSettled(S.chercherEndroit(texte).map(u => lire(u, { duree: 30 * JOUR, attente: 9000 }))),
      d = C.classerEndroits(
        R.map(r => r.value?.donnees.features || []),
        texte,
      )[0];
    if (jeton !== moi) return;
    if (!d) return rate('Je ne trouve pas cette destination en France.');
    const r = await calculer([e, d], voiture ? 'car' : 'pedestrian');
    if (jeton !== moi) return;
    const L = C.repartir(await lieuxAutourDe(r.T, voiture ? 2500 : 400), r.metres, 14);
    if (jeton !== moi) return;
    await presenter(`De ${e.nom} à ${d.nom}`, r, {
      voiture,
      lieux: L,
      mot: L.length ? `Sur le chemin, à moins de ${voiture ? '2,5 km' : '400 m'} :` : 'Aucun monument illustré au bord de ce trajet.',
    });
  } catch {
    if (jeton === moi) rate('Aucun trajet trouvé, ou l’IGN ne répond pas.');
  }
}
export async function ouvrirGpx(fichier) {
  moi++;
  const jeton = moi;
  try {
    const { nom, trace } = C.lireGpx(await fichier.text()),
      m = C.longueur(trace);
    document.dispatchEvent(
      new CustomEvent('chercher-ici', { detail: { la: trace[0][1], lo: trace[0][0], nom: nom || 'Départ du tracé', garder: true } }),
    );
    await new Promise(r => setTimeout(r, 400));
    moi = jeton;
    const L = await lieuxAutourDe(trace, 300).catch(() => []);
    await presenter(
      nom || 'Ton tracé',
      { T: trace, metres: m },
      {
        lieux: C.repartir(L, m, 12),
        source:
          'Tracé lu dans ton fichier, qui n’est envoyé nulle part. Seules des positions du parcours sont demandées à l’IGN pour le relief.',
      },
    );
  } catch (x) {
    rate(esc(/tracé/.test(x.message) ? x.message : 'Ce fichier ne se lit pas.'));
  }
}
export const formulaire = () => {
  moi++;
  if (V.trace) tracer(null);
  montrer(
    `<h2>Que voir sur ma route ?</h2><form id="route"><label>Je vais à <input type="search" required autocomplete="off" placeholder="Ville ou adresse"></label><p class="boutons"><button type="submit" value="voiture">En voiture</button> <button type="submit" value="pied">À pied</button> <button type="button" data-balade="fermer">Fermer</button></p></form>`,
  );
  $('balade').querySelector('input').focus();
};
export const choixDuree = () => {
  moi++;
  if (V.trace) tracer(null);
  montrer(
    `<h2>Combien de temps as-tu ?</h2><p class="boutons">${[1, 2, 3, 4].map(h => `<button type="button" data-heures="${h}">${h} h</button>`).join(' ')} <button type="button" data-balade="fermer">Fermer</button></p>`,
  );
};
$('balade').addEventListener('submit', e => {
  e.preventDefault();
  surMaRoute(e.target.elements[0].value.trim(), e.submitter?.value !== 'pied');
});
$('balade').addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.heures) boucle(+d.heures);
  else if (d.balade === 'fermer') effacer();
  else if (d.balade === 'autre') boucle();
  else if (d.rando !== undefined) ouvrirRando(randos[+d.rando]);
  else if (d.balade === 'randos') choisirRando();
  else if (d.portee) portee(+d.portee, profilPortee);
  else if (d.profil) portee(minutesPortee, d.profil);
  else if (d.jour !== undefined) routeDuJour(+d.jour);
  else if (d.balade === 'weekend') weekend();
  else if (d.balade === 'avoir') noterProgramme(e.target);
  else if (d.balade === 'guider' && courante) guide.guider(courante.titre, courante.T, courante.lieux);
  else if (d.marche) revoir(guide.marches().find(m => m.debut === +d.marche));
  else if (d.balade === 'gpx' && courante) {
    const r = donnerFichier(
      'alentours-' +
        C.sansAccent(courante.titre)
          .replace(/[^a-z0-9]+/g, '-')
          .slice(0, 50) +
        '.gpx',
      C.versGpx(
        courante.titre,
        courante.T,
        courante.lieux.filter(l => l.nom),
      ),
      'application/gpx+xml',
    );
    e.target.textContent = r === 'non' ? 'Impossible à enregistrer' : r === 'app' ? 'Rangé dans les Téléchargements' : 'Fichier prêt';
  }
});

document.addEventListener('marche-finie', e => revoir(e.detail));
export async function revoir(m) {
  // la marche enregistrée, redessinée sur le relief
  if (!m) return;
  moi++;
  const jeton = moi,
    [lo, la] = m.T[0],
    e = contexte.endroit();
  if (!e || C.distance(e.la, e.lo, la, lo) > 8000) {
    document.dispatchEvent(new CustomEvent('chercher-ici', { detail: { la, lo, nom: guide.nomMarche(m) } }));
    await new Promise(r => setTimeout(r, 600));
    moi = jeton;
  }
  const L = await lieuxAutourDe(m.T, 250).catch(() => []);
  if (jeton !== moi) return;
  await presenter(
    guide.nomMarche(m),
    { T: m.T, metres: m.metres },
    {
      vue: true,
      lieux: C.repartir(L, m.metres, 12),
      mot: `Marchée en ${guide.duree(m.minutes)}.${L.length ? ' Tu es passé près de :' : ''}`,
      source:
        'Chemin enregistré par ton appareil. Il n’est envoyé nulle part ; seules quelques positions sont demandées à l’IGN pour le relief.',
    },
  );
}

// ── que faire ce week-end ? ──
export async function sorties() {
  const e = contexte.endroit();
  if (!e) return;
  moi++;
  const jeton = moi,
    w = So.weekEnd(new Date());
  attendre('Lecture de l’agenda…');
  try {
    let km = 15,
      L = [];
    for (km of [15, 40]) {
      L = So.lireSorties(
        (await lire(S.evenementsPublics(e.la, e.lo, km, w.samedi, w.dimanche), { duree: 6 * 36e5, attente: 20000 })).donnees,
        e.la,
        e.lo,
        w.samedi,
        w.dimanche,
        new Date(),
      );
      if (jeton !== moi) return;
      if (L.length > 4) break;
    }
    const quand = x =>
      x.longue
        ? esc(x.dates)
        : majuscule(x.quand.toLocaleDateString('fr-FR', { weekday: 'long', timeZone: 'Europe/Paris' })) +
          ' à ' +
          C.enHeure(
            ...(([h, m]) => [+h, m === '00' ? null : m])(
              x.quand.toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).split(':'),
            ),
          );
    const bloc = (t, X) =>
      X.length
        ? `<h3>${t}</h3><ul class="lignes">${X.map(x => `<li><b>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.nom)}</a>` : esc(x.nom)}</b><span>${quand(x)}. ${esc([x.lieu, x.ville && !x.lieu.toLowerCase().includes(x.ville.toLowerCase()) ? C.nomPropre(x.ville) : ''].filter(Boolean).join(', '))}, à ${enKm(x.distance)}${x.gratuit ? '. Gratuit' : ''}</span></li>`).join('')}</ul>`
        : '';
    montrer(
      `<h2>${w.commence ? 'Ce week-end' : 'Le week-end qui vient'}</h2>${bloc('À une date précise', L.filter(x => !x.longue).slice(0, 25))}${bloc('Pendant plusieurs semaines', L.filter(x => x.longue).slice(0, 10))}${L.length ? '' : '<p>Aucun événement annoncé à moins de 40 km.</p>'}<p class="boutons"><button type="button" data-balade="fermer">Fermer</button></p><p class="source">À moins de ${km} km. Vérifie l’horaire sur la page de l’événement : il peut changer. Source : OpenAgenda, où chaque organisateur publie ses dates ; tout n’y est pas.</p>`,
    );
  } catch {
    if (jeton === moi) rate('L’agenda ne répond pas. Réessaie dans un instant.');
  }
}

// ── randonnées balisées ──
let randos = [];
export async function choisirRando() {
  const e = contexte.endroit();
  if (!e) return;
  moi++;
  const jeton = moi;
  if (V.trace) tracer(null);
  attendre('Recherche des chemins balisés…');
  try {
    let km = 5;
    for (km of [5, 12]) {
      randos = So.lireRandos((await lire(S.randos(e.la, e.lo, km), { attente: 25000 })).donnees);
      if (jeton !== moi) return;
      if (randos.length > 3) break;
    }
    const bloc = (t, v) => {
      const X = randos.map((r, i) => [r, i]).filter(([r]) => r.velo === v);
      return X.length
        ? `<h3>${t}</h3><ul class="lignes serres-non">${X.slice(0, 60)
            .map(
              ([r, i]) =>
                `<li><button type="button" class="lien" data-rando="${i}">${esc(r.nom)}</button>${r.sorte ? ` <span>${esc(r.sorte)}</span>` : ''}</li>`,
            )
            .join('')}</ul>`
        : '';
    };
    montrer(
      `<h2>Randonnées balisées</h2>${randos.length ? `<p>À moins de ${km} km. Touche un nom pour voir le chemin sur la vue.</p>${bloc('À pied', false)}${bloc('À vélo', true)}` : '<p>Aucun chemin balisé connu à moins de 12 km.</p>'}<p class="boutons"><button type="button" data-balade="fermer">Fermer</button></p><p class="source">Source : IGN. Suis les marques peintes sur place : le balisage fait foi.</p>`,
    );
  } catch {
    if (jeton === moi) rate('L’IGN ne répond pas. Réessaie dans un instant.');
  }
}
async function ouvrirRando(r) {
  const e = contexte.endroit();
  if (!r || !e) return;
  moi++;
  const jeton = moi;
  attendre('Lecture du chemin…');
  try {
    const M = (await lire(S.traceRando(r.ids.slice(0, 40)), { attente: 25000 })).donnees.features.flatMap(f =>
      f.geometry?.type === 'MultiLineString' ? f.geometry.coordinates : f.geometry ? [f.geometry.coordinates] : [],
    );
    if (jeton !== moi) return;
    const entier = So.assembler(M, e.la, e.lo),
      long = C.longueur(entier) > 30000,
      T = long ? So.garderAutour(entier, e.la, e.lo, 12000) : entier;
    if (T.length < 2) throw new Error('vide');
    const m = C.longueur(T),
      L = await lieuxAutourDe(T, 300).catch(() => []);
    if (jeton !== moi) return;
    await presenter(
      r.nom,
      { T, metres: m, minutes: m / 250 },
      {
        lieux: C.repartir(L, m, 8),
        mot: `${long ? 'Ce chemin est très long : voici seulement sa partie autour d’ici. ' : ''}${!long && C.longueur(T) < M.reduce((s, x) => s + C.longueur(x), 0) * 0.8 ? 'Il a des variantes : voici la principale. ' : ''}Départ à ${enKm(C.distance(e.la, e.lo, T[0][1], T[0][0]))} d’ici.`,
        source: 'Chemin balisé, d’après l’IGN. Suis les marques peintes sur place : elles font foi.',
      },
    );
  } catch {
    if (jeton === moi) rate('Ce chemin ne se charge pas. Essaie un autre.');
  }
}

// ── jusqu'où en 30 minutes ? ──
let minutesPortee = 30,
  profilPortee = 'car';
export async function portee(min = 30, profil = 'car') {
  const e = contexte.endroit();
  if (!e) return;
  minutesPortee = min;
  profilPortee = profil;
  moi++;
  const jeton = moi;
  attendre('Calcul de la zone…');
  try {
    const g = (await lire(S.isochrone(e.la, e.lo, min, profil), { attente: 25000 })).donnees.geometry,
      A = (g.type === 'MultiPolygon' ? g.coordinates.map(p => p[0]) : [g.coordinates[0]]).sort((a, b) => b.length - a.length)[0];
    if (jeton !== moi) return;
    tracer(A);
    const loin = Math.max(...A.map(p => C.distance(e.la, e.lo, p[1], p[0]))),
      b = (v, t, k, x) => `<button type="button" data-${k}="${v}" aria-pressed="${v === x}">${t}</button>`;
    montrer(
      `<h2>Jusqu’où en ${min} minutes ?</h2><p>Le trait entoure tout ce que tu peux atteindre depuis ${esc(e.nom)}, ${profil === 'car' ? 'en voiture' : 'à pied'}. Le point le plus loin est à ${enKm(loin)}.</p><div class="puces">${[15, 30, 60].map(m => b(m, m + ' min', 'portee', min)).join('')}</div><div class="puces">${b('car', 'En voiture', 'profil', profil)}${b('pedestrian', 'À pied', 'profil', profil)}</div><p class="boutons"><button type="button" data-balade="fermer">Fermer</button></p><p class="source">Sans les bouchons. Si la zone dépasse l’écran, éloigne la vue ou choisis « Plan ». Source : IGN.</p>`,
    );
  } catch {
    if (jeton === moi) rate('L’IGN ne répond pas. Réessaie dans un instant.');
  }
}

// ── deux jours tout prêts ──
let jours = [[], []];
export async function weekend() {
  const e = contexte.endroit();
  if (!e) return;
  moi++;
  const jeton = moi;
  if (V.trace) tracer(null);
  attendre('Je choisis de beaux lieux…');
  try {
    const L = (await contexte.alentour(28)).filter(x => contexte.statut(x) !== 'visite');
    if (jeton !== moi) return;
    jours = So.programme(L, e.la, e.lo);
    if (!jours[0].length) return rate('Pas assez de beaux lieux connus autour d’ici.');
    const w = So.weekEnd(new Date()),
      M = Object.fromEntries(
        (Array.isArray(contexte.meteo()) ? contexte.meteo() : []).map(d => [d.jour, `${C.ciel(d)}, ${d.temperature}°`]),
      );
    const bloc = (nom, J, i, jour) =>
      J.length
        ? `<h3>${nom}${M[jour] ? ` <small>${M[jour]}</small>` : ''}</h3><ol class="etapes">${J.map(x => `<li><button type="button" class="lien" data-lieu="${esc(x.id)}">${esc(x.nom)}</button><small>${esc(x.type)}, à ${enKm(x.distance)}</small></li>`).join('')}</ol><p class="boutons"><button type="button" data-jour="${i}">Voir la route</button> <a class="bouton" href="https://www.google.com/maps/dir/?api=1&amp;origin=${e.la.toFixed(5)},${e.lo.toFixed(5)}&amp;destination=${e.la.toFixed(5)},${e.lo.toFixed(5)}&amp;waypoints=${J.map(x => x.la.toFixed(5) + ',' + x.lo.toFixed(5)).join('%7C')}" target="_blank" rel="noopener">Itinéraire</a></p>`
        : '';
    montrer(
      `<h2>Deux jours tout prêts</h2>${bloc('Samedi', jours[0], 0, w.samedi)}${bloc('Dimanche', jours[1], 1, w.dimanche)}<p class="boutons"><button type="button" data-balade="avoir">Tout noter « À voir »</button> <button type="button" data-balade="fermer">Fermer</button></p><p class="source">De beaux lieux variés à moins de 28 km, que tu n’as pas encore visités. Vérifie les horaires avant de partir : certains ne se visitent pas.</p>`,
    );
  } catch {
    if (jeton === moi) rate('La liste des lieux ne se charge pas.');
  }
}
async function routeDuJour(i) {
  const e = contexte.endroit(),
    J = jours[i];
  moi++;
  const jeton = moi;
  attendre('Recherche de la route…');
  try {
    const r = await calculer([e, ...J, e], 'car');
    if (jeton !== moi) return;
    let m = 0,
      p = e;
    const L = J.map(x => {
      m += C.distance(p.la, p.lo, x.la, x.lo);
      p = x;
      return { ...x, le: undefined };
    });
    await presenter(i ? 'Dimanche, en voiture' : 'Samedi, en voiture', r, {
      voiture: true,
      lieux: L,
      mot: 'Départ et retour ici, dans cet ordre :',
    });
  } catch {
    if (jeton === moi) rate('Aucune route trouvée, ou l’IGN ne répond pas.');
  }
}
async function noterProgramme(b) {
  b.disabled = true;
  for (const x of jours.flat()) if (!contexte.statut(x)) await contexte.noter(x);
  b.textContent = 'Noté dans ton carnet';
}
