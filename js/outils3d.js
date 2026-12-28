// Le bouton « Outils » de la vue en relief : soleil, survol, marche, mesures, panorama, eau, météo, bâtiment touché, photos de rue.
import * as C from './calculs.js';
import * as S from './sources.js';
import * as F from './terrain.js';
import { lire, HEURE, JOUR } from './reseau.js';
import { FINESSES, lireReglage, garderReglage, finesseVoulue, suivreReseau } from './reglages.js';
import { V, mesurer } from './vue.js';

const { esc, enKm } = C,
  $ = id => document.getElementById(id),
  boite = $('outil'),
  nb = (x, d = 0) => x.toLocaleString('fr-FR', { maximumFractionDigits: d });
const vie = () => V.scene?.vie,
  fermer = '<button type="button" data-o="menu">Tous les outils</button> <button type="button" data-o="fermer">Fermer</button>',
  panne = q => `<p class="panne">${q} ne répond pas. Réessaie dans un instant.</p>`;
let actif = '',
  moi = 0,
  P = [],
  endroit = null,
  soleil = null,
  balayage = 0;
const pied = html => `<p class="boutons">${html ? html + ' ' : ''}${fermer}</p>`;
function montrer(html) {
  boite.innerHTML = html;
  boite.hidden = !html;
  document.body.classList.toggle('outil', !!html);
  mesurer();
}
function quitter() {
  // chaque outil laisse la vue comme il l'a trouvée
  const v = vie();
  moi++;
  clearInterval(balayage);
  if (v) {
    v.capture = false;
    if (actif === 'mesure' || actif === 'panorama' || actif === 'ici') v.dessinerPoints([]);
    if (actif === 'survol') v.finSurvol();
    if (actif === 'marche') v.marcher(false);
    if (actif === 'soleil') v.soleil(null);
    if (actif === 'eau') v.montee(null);
    if (actif === 'meteo') v.meteo(null);
  }
  $('manette').hidden = true;
  P = [];
  actif = '';
}
export function fermerOutil() {
  quitter();
  montrer('');
}

const OUTILS = {
  soleil: ['Soleil et ombres', 'à l’heure et au jour choisis'],
  marche: ['Marcher', 'au niveau de la rue'],
  survol: ['Survoler', 'd’un lieu à l’autre'],
  mesure: ['Mesurer', 'distance, surface, pente'],
  panorama: ['Que voit-on d’ici ?', 'les sommets visibles'],
  eau: ['Montée des eaux', 'et si l’eau montait'],
  meteo: ['Le temps qu’il fait', 'pluie, neige, nuages'],
  photos: ['Photos de rue', 'prises près d’ici'],
};
function menu() {
  quitter();
  const q = lireReglage('qualite', 'auto');
  montrer(`<h2>Outils de la vue en relief</h2><div class="outils">${Object.entries(OUTILS)
    .map(([k, [n, d]]) => `<button type="button" data-o="${k}">${n}<small>${d}</small></button>`)
    .join('')}</div>
    <p class="doux">Astuce : rapproche-toi et touche un bâtiment pour lire sa fiche.</p>
    <label>Finesse de l’image <select id="qualite">${Object.entries(FINESSES)
      .map(([v, n]) => `<option value="${v}"${v === q ? ' selected' : ''}>${n}</option>`)
      .join(
        '',
      )}</select></label><p class="doux">« Automatique » allège la vue avec les données mobiles. « Économe » use moins de batterie et d’internet. « La plus fine » demande un téléphone récent.</p>${pied('').replace('<button type="button" data-o="menu">Tous les outils</button> ', '')}`);
}
const heure = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}\u00a0h\u00a0${String(Math.round(m % 60)).padStart(2, '0')}`;

const FAIRE = {
  async soleil(jeton) {
    const n = new Date(),
      jour = n.toLocaleDateString('sv-SE');
    soleil = { jour, m: n.getHours() * 60 + n.getMinutes() };
    montrer(`<h2>Soleil et ombres</h2><p id="s-texte">Calcul…</p><label>Heure<input type="range" id="s-heure" min="0" max="1439" step="5" value="${soleil.m}"></label><label>Jour <input type="date" id="s-jour" value="${jour}" required></label><p class="boutons"><button type="button" data-o="journee">Voir passer la journée</button> <button type="button" data-jour="06-21">21 juin</button> <button type="button" data-jour="12-21">21 décembre</button></p>
      ${pied('')}<p class="source">Position du soleil calculée pour cet endroit, à l’heure de ton appareil. Les ombres déjà présentes sur la photo aérienne restent visibles.</p>`);
    try {
      const A = await import('../vendor/astronomie/astronomie.js'),
        N = await import('./astre.js');
      if (jeton !== moi) return;
      Object.assign(soleil, { A, N });
      eclairer();
    } catch {
      if (jeton === moi) $('s-texte').textContent = 'Le calcul du soleil ne se charge pas.';
    }
  },
  async survol() {
    const n = vie().survol(true);
    if (!n) {
      vie().finSurvol();
      return montrer(`<h2>Survol</h2><p>Aucun lieu n’est encore affiché autour d’ici.</p>${pied('')}`);
    }
    montrer(`<h2>Survol</h2><p id="v-lieu">En route…</p>${pied('')}<p class="source">Touche la vue pour reprendre la main.</p>`);
  },
  async marche(jeton) {
    montrer('<h2>Marcher</h2><p>Arrivée au sol…</p>');
    const ok = await vie().marcher(true);
    if (jeton !== moi) return;
    if (!ok) return montrer(`<h2>Marcher</h2>${panne('Le relief de l’IGN')}${pied('')}`);
    $('manette').hidden = false;
    montrer(
      `<h2>Marcher</h2><p>Touche le sol pour y aller, ou garde le doigt sur les flèches. Fais glisser pour regarder autour.</p>${pied('')}<p class="source">Vue simplifiée, juste au-dessus des têtes : la photo est prise d’avion, donc floue de près, et les façades ont des couleurs supposées. Pour voir la vraie rue, ouvre « Photos de rue ».</p>`,
    );
  },
  async mesure() {
    vie().capture = true;
    P = [];
    mesure();
  },
  async panorama(jeton) {
    const p = endroit || vie().ici();
    endroit = null;
    montrer('<h2>Que voit-on d’ici ?</h2><p>Calcul de l’horizon à 35 km à la ronde…</p>');
    vie().dessinerPoints([[p.x, p.y, p.z]]);
    try {
      const cs = Math.cos((p.la * Math.PI) / 180),
        lireH = async (c, km, n) => {
          const r = await fetch(S.carre(c, p.la, p.lo, km / cs, n, S.ALTITUDES));
          if (!r.ok) throw new Error('altitudes');
          const V2 = new Float32Array(await r.arrayBuffer());
          return { V: V2.map(h => (h > -60 && h < 5000 ? h : 0)), n, t: km };
        };
      const [grand, pres, J] = await Promise.all([
        lireH(S.TERRAIN, 72, 800),
        lireH(S.TERRAIN, 3, 400),
        lire(S.sommets(p.la, p.lo, 35), { duree: 90 * JOUR, attente: 25000 }).then(r => r.donnees),
      ]);
      if (jeton !== moi) return;
      const G = [pres, grand],
        oeil = Math.max(p.altitude, F.hauteurDans({ ...pres, H: pres.V, x: 0, z: 0 }, 0, 0)) + 2,
        L = (J.features || []).map(f => ({
          nom: C.majuscule(f.properties.toponyme),
          importance: +f.properties.importance || 6,
          x: (((f.geometry.coordinates[0] - p.lo) * Math.PI) / 180) * 6378.137 * cs,
          z: -(f.geometry.coordinates[1] - p.la) * 111.2,
        }));
      const Z = F.horizon(G, oeil),
        vus = F.sommetsVus(L, G, oeil),
        loin = Math.max(...Z.loin),
        N = await import('./astre.js');
      montrer(
        `<h2>Que voit-on d’ici ?</h2><p>À ${nb(oeil)} m d’altitude, le regard porte jusqu’à <b>${enKm(loin * 1000)}</b> ${N.cote(Z.loin.indexOf(loin) / 2)}, par temps clair.</p>${dessinHorizon(Z, vus.slice(0, 14))}${
          vus.length
            ? `<p>${vus.length > 1 ? `${nb(vus.length)} sommets visibles` : 'Un sommet visible'}${vus.length > 12 ? ', dont :' : ' :'}</p><ul class="lignes">${vus
                .slice(0, 12)
                .map(
                  s =>
                    `<li><b>${esc(s.nom)}</b> <span>environ ${nb(s.altitude)} m, à ${enKm(s.distance * 1000)} ${N.cote(s.cap)}</span></li>`,
                )
                .join('')}</ul>`
            : '<p>Aucun sommet nommé ne dépasse l’horizon.</p>'
        }${pied('<button type="button" data-o="viser-sol">Choisir un autre point</button>')}<p class="source">Calcul d’après le relief de l’IGN, sans les arbres ni les maisons, qui peuvent cacher une partie de la vue. Hors de France, le relief manque.</p>`,
      );
      const d = boite.querySelector('.horizon'),
        h = vus[0];
      if (d && h) d.scrollLeft = h.cap * 4 - d.clientWidth / 2;
    } catch {
      if (jeton === moi) montrer(`<h2>Que voit-on d’ici ?</h2>${panne('Le relief de l’IGN')}${pied('')}`);
    }
  },
  async eau() {
    const D = V.scene.vie.bas(),
      bas = Math.floor(D);
    montrer(
      `<h2>Montée des eaux</h2><p id="e-texte"></p><input type="range" id="e-niveau" min="0" max="100" step="0.5" value="0" aria-label="Hauteur de l’eau" data-bas="${bas}">${pied('')}<p class="source">Une image pour jouer avec le relief, pas une prévision : une vraie crue dépend des digues, du débit et de la pluie. Les zones à risque officielles se demandent en mairie.</p>`,
    );
    niveau();
  },
  async meteo(jeton) {
    montrer('<h2>Le temps qu’il fait</h2><p>Un instant…</p>');
    try {
      const c = V.scene.etat().centre,
        { donnees, ancienne } = await lire(S.meteo(c.la, c.lo), { duree: HEURE }),
        t = donnees.properties.timeseries.filter(x => new Date(x.time) <= Date.now() + 18e5).at(-1);
      if (jeton !== moi) return;
      if (ancienne || !t) throw new Error('vieux');
      const d = t.data.instant.details,
        pluie = t.data.next_1_hours?.details?.precipitation_amount || 0,
        neige = pluie > 0 && d.air_temperature < 1.5,
        gris = Math.max(0, (d.cloud_area_fraction - 40) / 60),
        f = Math.min(1, 0.25 + pluie / 4);
      vie().meteo({ pluie: pluie && !neige ? f : 0, neige: neige ? f : 0, gris });
      montrer(
        `<h2>Le temps qu’il fait</h2><p><b>${nb(d.air_temperature)}°</b>, ${neige ? 'il neige' : pluie ? 'il pleut' : gris > 0.7 ? 'ciel couvert' : gris > 0.1 ? 'des nuages' : 'ciel dégagé'}, vent de ${nb(d.wind_speed * 3.6)} km/h${Number.isFinite(d.wind_from_direction) ? ' ' + (await import('./astre.js')).cote(d.wind_from_direction).replace('à l’', 'd’').replace('au nord', 'de nord').replace('au sud', 'de sud') : ''}.</p><p class="boutons"><button type="button" data-temps="pluie">Avec la pluie</button> <button type="button" data-temps="neige">Avec la neige</button> <button type="button" data-temps="beau">Grand beau</button></p>${pied('')}<p class="source">Prévision de l’heure en cours, institut météo norvégien (MET Norway).</p>`,
      );
    } catch {
      if (jeton === moi) montrer(`<h2>Le temps qu’il fait</h2>${panne('La météo')}${pied('')}`);
    }
  },
  async photos(jeton) {
    const p = endroit || vie().ici();
    endroit = null;
    montrer('<h2>Photos de rue</h2><p>Recherche…</p>');
    try {
      let L = [];
      for (const m of [40, 150, 500]) {
        const { donnees } = await lire(S.photosRue(p.la, p.lo, m), { duree: 7 * JOUR, attente: 20000 });
        L = C.lirePhotosRue(donnees, p.la, p.lo);
        if (jeton !== moi) return;
        if (L.length >= 3) break;
      }
      montrer(
        `<h2>Photos de rue</h2>${L.length ? `<p>Prises à ${enKm(L[0].distance)} de l’endroit visé.</p><div class="rue">${L.map(x => `<figure><img src="${esc(x.image)}" alt="Vue de rue du ${esc(x.date)}" loading="lazy" referrerpolicy="no-referrer"><figcaption>${esc(x.date)}, à ${enKm(x.distance)}. Photo : ${esc(x.auteur)}, ${esc(x.licence)}</figcaption></figure>`).join('')}</div>` : '<p>Personne n’a encore photographié ces rues. Panoramax est complété par des bénévoles : tu peux y ajouter les tiennes.</p>'}${pied('<button type="button" data-o="viser-photos">Choisir un autre point</button>')}<p class="source"><a href="https://panoramax.fr/" target="_blank" rel="noopener">Panoramax</a>, les photos de rue libres.</p>`,
      );
    } catch {
      if (jeton === moi) montrer(`<h2>Photos de rue</h2>${panne('Panoramax')}${pied('')}`);
    }
  },
};
function dessinHorizon(Z, vus) {
  // tout le tour, du nord au nord : 4 points de large par degré
  const min = Math.min(-1, ...Z.angle),
    max = Math.max(min + 6, ...Z.angle, ...vus.map(s => s.angle)),
    y = a => 150 - ((a - min) / (max - min)) * 90,
    n = Z.angle.length,
    T = Array.from(Z.angle, (a, i) => `${((i / n) * 1440).toFixed(1)},${y(a).toFixed(1)}`).join(' '),
    pris = [];
  const noms = [...vus].map(s => ({ ...s, X: s.cap * 4 })).filter(s => !pris.some(x => Math.abs(x - s.X) < 15) && pris.push(s.X));
  return `<div class="horizon" tabindex="0"><svg viewBox="0 0 1440 176" width="1440" height="176" role="img" aria-label="Ligne d’horizon"><polygon points="0,176 ${T} 1440,${y(Z.angle[0]).toFixed(1)} 1440,176"/>${noms.map(s => `<line x1="${s.X}" x2="${s.X}" y1="${y(s.angle).toFixed(1)}" y2="${(y(s.angle) - 6).toFixed(1)}"/><text transform="translate(${s.X + 4},${(y(s.angle) - 8).toFixed(1)}) rotate(-38)">${esc(s.nom.slice(0, 24))}</text>`).join('')}${['Nord', 'Est', 'Sud', 'Ouest'].map((t, i) => `<text class="cap" x="${i * 360 + 4}" y="171">${t}</text>`).join('')}</svg></div>`;
}
function eclairer() {
  if (actif !== 'soleil' || !soleil?.A) return;
  const c = V.scene.etat().centre,
    d = new Date(`${soleil.jour}T00:00:00`);
  if (isNaN(d)) return;
  d.setMinutes(soleil.m);
  const obs = new soleil.A.Observer(c.la, c.lo, 0),
    p = soleil.N.position(soleil.A, 'Sun', d, obs);
  vie().soleil(p);
  const midi = new Date(`${soleil.jour}T00:00:00`),
    S2 = soleil.A.Body.Sun,
    r = k => soleil.A.SearchRiseSet(S2, obs, k, midi, 1)?.date,
    h = x => (x ? heure(x.getHours() * 60 + x.getMinutes()) : '');
  $('s-texte').innerHTML =
    `<b>${heure(soleil.m)}</b> : ${p.h > 0 ? `soleil ${soleil.N.cote(p.az)}, à ${nb(p.h)}° au-dessus de l’horizon. Un mur de 10 m fait une ombre de ${p.h > 1 ? nb(10 / Math.tan((p.h * Math.PI) / 180)) + ' m' : 'plusieurs centaines de mètres'}.` : 'le soleil est couché.'}<br><span class="doux">Lever ${h(r(1))}, coucher ${h(r(-1))}.</span>`;
}
function niveau() {
  const e = $('e-niveau'),
    m = +e.value,
    bas = +e.dataset.bas;
  vie().montee(m ? bas + m : null);
  $('e-texte').innerHTML = m
    ? `<b>${nb(m, 1)} m d’eau</b> au point le plus bas, soit une eau à ${nb(bas + m)} m d’altitude.`
    : 'Fais glisser pour faire monter l’eau.';
}
function mesure() {
  const m = F.mesures(P),
    n = P.length;
  vie().dessinerPoints(P, false);
  const metres = x => (x < 1000 ? nb(x) + ' m' : nb(x / 1000, 2) + ' km');
  montrer(
    `<h2>Mesurer</h2>${n < 2 ? `<p>${n ? 'Touche un deuxième point.' : 'Touche la vue pour poser un premier point.'}</p>` : `<dl><dt>Distance à plat</dt><dd>${metres(m.distance)}</dd><dt>En suivant la pente</dt><dd>${metres(m.reelle)}</dd><dt>Différence de hauteur</dt><dd>${m.denivele > 0 ? '+' : ''}${nb(m.denivele, 1)} m</dd><dt>Pente moyenne</dt><dd>${nb(Math.abs(m.pente), 1)} %</dd>${n > 2 ? `<dt>Surface entourée</dt><dd>${m.surface < 1e4 ? nb(m.surface) + ' m²' : nb(m.surface / 1e4, 2) + ' ha'}</dd>` : ''}</dl>`}${n ? `<p class="doux">Dernier point : ${nb(P.at(-1)[1] * 1000 + V.scene.vie.base())} m d’altitude.</p>` : ''}${pied(n ? '<button type="button" data-o="retirer">Retirer le dernier</button> <button type="button" data-o="effacer">Effacer</button>' : '')}<p class="source">D’après les hauteurs mesurées par l’IGN, toits et arbres compris. À quelques mètres près.</p>`,
  );
}
async function batiment(p) {
  quitter();
  const jeton = moi;
  actif = 'ici';
  const v = vie();
  v.dessinerPoints(
    p.batiment[0].slice(0, -1).map(([x, z]) => [x, p.y, z]),
    true,
  );
  montrer('<h2>Ce bâtiment</h2><p>Un instant…</p>');
  endroit = p;
  const suite = `<p class="boutons"><button type="button" data-o="photos-ici">Photos de cette rue</button> <button type="button" data-o="panorama-ici">Que voit-on d’ici ?</button> <button type="button" data-o="fermer">Fermer</button></p>`;
  try {
    const { donnees } = await lire(S.batimentIci(p.la, p.lo), { duree: 90 * JOUR });
    if (jeton !== moi) return;
    const b = donnees.features?.[0]?.properties;
    if (!b) throw new Error('vide');
    const an = +String(b.date_d_apparition || '').slice(0, 4),
      surface = F.mesures(p.batiment[0].slice(0, -1).map(([x, z]) => [x, 0, z])).surface,
      L = [
        ['Usage', b.usage_1 && b.usage_1 !== 'Indifférencié' ? b.usage_1 + (b.usage_2 ? ', ' + b.usage_2.toLowerCase() : '') : ''],
        ['Hauteur des murs', b.hauteur ? nb(b.hauteur, 1) + ' m' : ''],
        ['Étages', b.nombre_d_etages ? nb(b.nombre_d_etages) + ' niveau' + (b.nombre_d_etages > 1 ? 'x' : '') : ''],
        ['Logements', b.nombre_de_logements || ''],
        ['Construction', an > 1000 ? 'vers ' + an : ''],
        ['Au sol', nb(surface) + ' m²'],
      ].filter(x => x[1]);
    montrer(
      `<h2>${b.nature && b.nature !== 'Indifférenciée' ? esc(b.nature) : 'Ce bâtiment'}</h2><dl>${L.map(([a, c]) => `<dt>${a}</dt><dd>${esc(c)}</dd>`).join('')}</dl>${suite}<p class="source">IGN, BD TOPO. Les dates anciennes viennent des impôts et sont approximatives.</p>`,
    );
  } catch {
    if (jeton === moi) montrer(`<h2>Ce bâtiment</h2>${panne('L’IGN')}${suite}`);
  }
}
export function lancer(k) {
  if (!V.scene?.etat().centre) return;
  const p = endroit;
  quitter();
  endroit = p;
  actif = k;
  FAIRE[k](moi).catch(() => montrer(`<h2>${OUTILS[k][0]}</h2><p class="panne">Cet outil n’a pas pu démarrer.</p>${pied('')}`));
}

document.addEventListener('sol-touche', ({ detail: p }) => {
  if (actif === 'mesure') {
    if (P.length < 60) P.push([p.x, p.y, p.z]);
    return mesure();
  }
  if (actif.startsWith('viser-')) {
    const k = actif.slice(6);
    vie().capture = false;
    endroit = p;
    return lancer(k === 'sol' ? 'panorama' : 'photos');
  }
  if (p.batiment && (!actif || actif === 'ici') && V.scene.etat().d < 2.2) batiment(p);
});
document.addEventListener('survol', e => {
  const z = $('v-lieu');
  if (z) z.innerHTML = `<b>${esc(e.detail.nom)}</b><br><span class="doux">${esc(e.detail.type || '')}</span>`;
});
document.addEventListener('fin-survol', () => {
  if (actif === 'survol') {
    actif = '';
    montrer('');
  }
});
$('outils').addEventListener('click', () => (boite.hidden ? menu() : fermerOutil()));
boite.addEventListener('click', e => {
  const d = e.target.closest('button')?.dataset;
  if (!d) return;
  if (d.jour) {
    soleil.jour = soleil.jour.slice(0, 5) + d.jour;
    $('s-jour').value = soleil.jour;
    return eclairer();
  }
  if (d.temps)
    return vie().meteo(d.temps === 'beau' ? null : { pluie: +(d.temps === 'pluie') * 0.7, neige: +(d.temps === 'neige') * 0.7, gris: 0.8 });
  const o = d.o;
  if (!o) return;
  if (o === 'fermer') fermerOutil();
  else if (o === 'menu') menu();
  else if (OUTILS[o]) {
    endroit = null;
    lancer(o);
  } else if (o === 'photos-ici') lancer('photos');
  else if (o === 'panorama-ici') lancer('panorama');
  else if (o === 'retirer') {
    P.pop();
    mesure();
  } else if (o === 'effacer') {
    P = [];
    mesure();
  } else if (o === 'viser-sol' || o === 'viser-photos') {
    quitter();
    actif = o;
    vie().capture = true;
    montrer(`<h2>Choisir un point</h2><p>Touche l’endroit voulu sur la vue.</p>${pied('')}`);
  } else if (o === 'journee') {
    clearInterval(balayage);
    soleil.m = 300;
    balayage = setInterval(() => {
      soleil.m += 5;
      if (soleil.m > 1320 || actif !== 'soleil') return clearInterval(balayage);
      $('s-heure').value = soleil.m;
      eclairer();
    }, 90);
  }
});
boite.addEventListener('input', e => {
  if (e.target.id === 's-heure') {
    clearInterval(balayage);
    soleil.m = +e.target.value;
    eclairer();
  } else if (e.target.id === 'e-niveau') niveau();
});
boite.addEventListener('change', e => {
  if (e.target.id === 's-jour' && e.target.value) {
    soleil.jour = e.target.value;
    eclairer();
  }
  if (e.target.id === 'qualite') {
    garderReglage('qualite', e.target.value);
    V.scene.qualite(finesseVoulue());
  }
});
suivreReseau(q => V.scene?.qualite(q));

// À pied : flèches à l'écran ou au clavier.
const TOUCHES = { ArrowUp: 'h', ArrowDown: 'b', ArrowLeft: 'g', ArrowRight: 'd', z: 'h', s: 'b', q: 'g', w: 'h', a: 'g', Z: 'h' };
addEventListener('keydown', e => {
  if (actif === 'marche' && TOUCHES[e.key] && !/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) {
    vie()?.touche(TOUCHES[e.key], true);
    e.preventDefault();
  }
});
addEventListener('keyup', e => {
  if (TOUCHES[e.key]) vie()?.touche(TOUCHES[e.key], false);
});
for (const b of $('manette').children) {
  const f = oui => e => {
    e.preventDefault();
    vie()?.touche(b.dataset.k, oui);
    if (oui) b.setPointerCapture?.(e.pointerId);
  };
  b.addEventListener('pointerdown', f(true));
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, f(false));
  b.addEventListener('contextmenu', e => e.preventDefault());
}
