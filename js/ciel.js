// Onglet « Ciel et nature » : ce soir, planètes, station spatiale, aurores, calendrier, espèces du mois et séismes.
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, HEURE, JOUR } from './reseau.js';
import * as N from './astre.js';
import { points } from './points.js';
import { dire } from './vue.js';
import { lireReglage, garderReglage } from './reglages.js';

const { esc } = C,
  $ = id => document.getElementById(id),
  PARTIES = ['soir', 'planetes', 'station', 'aurores', 'sombre', 'mer', 'calendrier', 'especes', 'seismes'];
const heure = d => {
  const [h, m] = d.toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit', timeZone: 'Europe/Paris' }).split(':');
  return C.enHeure(+h, m === '00' ? null : m);
};
const enJour = (d, o = { weekday: 'long', day: 'numeric', month: 'long' }) =>
  d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', ...o }).replace(/(^| )1 /, '$11er ');
const poser = (k, html) => {
    $('n-' + k).innerHTML = html;
  },
  panne = (nom, k) =>
    `<p class="panne">${nom} ne répond pas. <button type="button" class="lien" data-refaire="${k}">Réessayer</button></p>`;
let ici = null,
  vu = '',
  demande = 0,
  astronomie = null,
  groupe = '',
  especes = [];
const outils = () =>
  (astronomie ||= import('../vendor/astronomie/astronomie.js').catch(e => {
    astronomie = null;
    throw e;
  }));

export function montrer(endroit) {
  if (!endroit) return;
  const cle = endroit.la + ',' + endroit.lo + Math.floor(Date.now() / 18e5);
  if (cle === vu) return;
  vu = cle;
  ici = endroit;
  demande++;
  for (const k of PARTIES) {
    poser(k, '<p class="doux">Lecture…</p>');
    lancer(k);
  }
}
async function lancer(k) {
  const moi = demande;
  let html;
  try {
    html = await FAIRE[k](await outils(), new Date());
  } catch {
    html = panne(NOMS[k], k);
    vu = '';
  }
  if (moi === demande) poser(k, html);
}
$('vue-ciel').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.avis) {
    if (voulu(d.avis)) {
      garderReglage('avis_' + d.avis, '');
      programmer(d.avis);
      lancer(d.avis);
    } else {
      demandee = d.avis;
      App.demanderAvis();
    }
  } else if (d.refaire) {
    poser(d.refaire, '<p class="doux">Lecture…</p>');
    lancer(d.refaire);
  } else if (d.groupe !== undefined) {
    groupe = d.groupe;
    poser('especes', peindreEspeces());
  } else if (b.id === 'viser-ciel') import('./viseur.js').then(v => v.ouvrir(ici));
});

// ── avis du ciel, dans l'application seulement : le téléphone prévient même quand elle est fermée ──
const App = window.AppAlentours?.prevoir ? window.AppAlentours : null,
  voulu = k => lireReglage('avis_' + k) === 'oui';
const case_ = (k, mot) =>
  App ? `<p><button type="button" data-avis="${k}" aria-pressed="${voulu(k)}">${voulu(k) ? 'Ne plus me prévenir' : mot}</button></p>` : '';
let prochains = [],
  seuil = 8,
  demandee = '';
function programmer(k) {
  if (k === 'station')
    App.prevoir(
      JSON.stringify(
        voulu(k)
          ? prochains
              .filter(p => p.debut - Date.now() > 12e5)
              .slice(0, 12)
              .map(p => ({
                quand: +p.debut - 9e5,
                titre: `La station spatiale passe à ${heure(p.debut)}`,
                texte: `${p.h > 50 ? 'Très beau passage' : 'Beau passage'} : regarde ${N.cote(p.de)}, si le ciel est dégagé. Calculé pour ${ici.nom}.`,
              }))
          : [],
      ),
    );
  else App.aurores(voulu(k) ? seuil : 0);
}
addEventListener('avis', e => {
  const k = demandee;
  demandee = '';
  if (!k) return;
  if (e.detail !== 'oui') return dire('Autorise les notifications d’Alentours dans les réglages du téléphone pour être prévenu.', 8000);
  garderReglage('avis_' + k, 'oui');
  programmer(k);
  lancer(k);
  dire(
    k === 'station'
      ? 'C’est noté : un avis environ 15 minutes avant chaque beau passage. Rouvre cet onglet chaque semaine pour calculer les suivants.'
      : 'C’est noté : ton téléphone regarde la prévision toutes les 6 heures environ.',
    9000,
  );
});
const NOMS = {
  soir: 'Le calcul du ciel',
  planetes: 'Le calcul du ciel',
  station: 'Le suivi de la station',
  aurores: 'La NOAA',
  sombre: 'La liste des communes',
  mer: 'Open-Meteo',
  calendrier: 'Le calcul du ciel',
  especes: 'iNaturalist',
  seismes: 'Le centre sismologique',
};
// La vraie photo de la lune, avec la part dans l'ombre recouverte.
function image(L) {
  const r = 50,
    k = Math.cos((L.age * Math.PI) / 180) * r,
    croit = L.age < 180,
    ombre = `M50 0A50 50 0 0 ${croit ? 0 : 1} 50 100A${Math.abs(k).toFixed(1)} 50 0 0 ${k > 0 === croit ? 0 : 1} 50 0`;
  return `<svg class="lune" viewBox="0 0 100 100" role="img" aria-label="${L.nom}"><defs><clipPath id="disque"><circle cx="50" cy="50" r="50"/></clipPath></defs><image href="images/lune.jpg" width="112" height="112" x="-6" y="-6" clip-path="url(#disque)"/><path d="${ombre}" fill="#05070bea"/></svg>`;
}
let communes = null;
const FAIRE = {
  async sombre() {
    communes ||= fetch('donnees/communes.json')
      .then(r => {
        if (!r.ok) throw new Error('communes');
        return r.json();
      })
      .catch(e => {
        communes = null;
        throw e;
      });
    const [V, P] = await Promise.all([communes, points(ici.la, ici.lo, 45)]),
      noir = l => l < 0.1,
      R = C.endroitsSombres(
        V,
        P.filter(p => ['vue', 'pique', 'parking'].includes(p.sorte)),
        ici.la,
        ici.lo,
      );
    return `<p>Ici : <b>${C.motLueur(R.ici)}</b>.</p>${R.endroits.length && !noir(R.ici) ? `<ul class="lignes">${R.endroits.map(x => `<li><b>${esc(x.nom || C.POINTS[x.sorte][0])}</b><span>${C.majuscule(C.motLueur(x.lueur))}, à ${C.enKm(x.distance)}. ${x.nom ? C.POINTS[x.sorte][0] + '. ' : ''}<a href="https://www.google.com/maps/dir/?api=1&destination=${x.la},${x.lo}" target="_blank" rel="noopener">Itinéraire</a></span></li>`).join('')}</ul>` : noir(R.ici) ? '<p>Tu ne trouveras guère mieux : regarde le ciel d’ici, loin des lampadaires.</p>' : '<p>Aucun endroit accessible connu n’est nettement plus sombre à moins de 45 km.</p>'}<p class="source">Estimation d’après la population des communes et leur distance : un lampadaire tout proche ou une forêt n’y sont pas. Vérifie de jour que l’endroit est accessible. Sources : geo.api.gouv.fr, contributeurs OpenStreetMap.</p>`;
  },
  async soir(A, q) {
    const n = N.nuit(A, ici.la, ici.lo, q),
      L = N.lune(A, n, n.debut);
    let note = null,
      sans = '';
    try {
      note = N.noteDuSoir((await lire(S.meteo(ici.la, ici.lo), { duree: HEURE })).donnees.properties.timeseries, n, L);
    } catch {
      sans = 'La météo ne répond pas : regarde les nuages par la fenêtre. ';
    }
    const moment = L.levee
      ? L.coucher && L.coucher < n.lever
        ? `couchée à ${heure(L.coucher)}`
        : 'visible dès le soir'
      : L.lever && L.lever < n.lever
        ? `se lève à ${heure(L.lever)}`
        : 'absente cette nuit';
    return `<p class="verdict ${note && !note.bon ? 'moyen' : ''}"><b>${note ? note.mot : 'La nuit à venir'}</b><span>${sans}${note ? `${note.nuages} % de nuages en début de nuit. ` : ''}${note?.lune ? 'La lune éclaire beaucoup et cachera les étoiles faibles.' : ''}</span></p>
      <div class="avec-lune">${image(L)}<p><b>${L.nom}</b><br>éclairée à ${Math.round(L.part * 100)} %, ${moment}.</p></div>
      <p>Le soleil se couche à ${heure(n.coucher)} et se lève à ${heure(n.lever)}. ${n.noir ? `Il fera vraiment noir à partir de ${heure(n.noir)}.` : 'En cette saison, le ciel ne devient jamais tout à fait noir.'}</p>`;
  },
  async planetes(A, q) {
    const n = N.nuit(A, ici.la, ici.lo, q),
      P = N.planetes(A, n);
    if (!P.length) return '<p>Aucune planète facile à voir cette nuit.</p>';
    const soir = p => p.debut - n.debut < 5 * HEURE;
    return `<ul class="lignes">${P.sort((a, b) => a.debut - b.debut)
      .map(
        p =>
          `<li><b>${p.nom}</b><span>${soir(p) ? (p.debut - n.debut < 2e6 ? 'Dès la tombée de la nuit' : 'À partir de ' + heure(p.debut)) : (n.fin - p.debut < 4 * HEURE ? 'En fin de nuit, à partir de ' : 'Dans la nuit, à partir de ') + heure(p.debut)}${n.fin - p.fin > 2e6 ? ', jusqu’à ' + heure(p.fin) : ''}. Au plus haut ${N.cote(p.az)}, vers ${heure(p.quand)}.${p.eclat < -2 ? ' Impossible à rater, plus brillante que toutes les étoiles.' : ''}</span></li>`,
      )
      .join(
        '',
      )}</ul><p class="source">Une planète ne scintille presque pas, contrairement aux étoiles. Visibles à l’œil nu si l’horizon est dégagé.</p>`;
  },
  async station(A, q) {
    const T = await import('../vendor/satellite/satellite.js'),
      { donnees, ancienne } = await lire(S.station, { duree: 12 * HEURE });
    if (ancienne && q - ancienne > 5 * JOUR) throw new Error('orbite trop vieille');
    const tous = N.passages(A, T, donnees, ici.la, ici.lo, q, 7),
      P = tous.slice(0, 5);
    prochains = tous.filter(p => p.h > 25);
    if (App && voulu('station')) programmer('station');
    if (!P.length)
      return '<p>Aucun passage visible dans les 7 prochains jours. Ils reviennent par périodes : repasse la semaine prochaine.</p>';
    return `<p>Un point très brillant qui traverse le ciel en silence, sans clignoter.</p><ul class="lignes">${P.map(p => `<li><b>${enJour(p.debut, { weekday: 'long', day: 'numeric' })}, ${heure(p.debut)}</b><span>${p.h > 50 ? 'Très beau passage' : p.h > 25 ? 'Beau passage' : 'Passage bas'}, pendant ${Math.max(1, Math.round((p.fin - p.debut) / 6e4))} min : ${N.cote(p.de) === N.cote(p.vers) ? 'regarde ' + N.cote(p.de) : `elle apparaît ${N.cote(p.de)} et disparaît ${N.cote(p.vers)}`}.</span></li>`).join('')}</ul>${case_('station', 'Me prévenir avant les beaux passages')}<p class="source">Calculé pour ton endroit, à une minute près. La station corrige parfois sa route : les derniers jours sont moins sûrs.</p>`;
  },
  async aurores(A, q) {
    const { donnees, ancienne } = await lire(S.aurores, { duree: HEURE });
    if (ancienne && q - ancienne > JOUR) throw new Error('trop vieux');
    const m = C.lireAurores(donnees, q);
    if (!m) throw new Error('vide');
    const il = ici.la > 48 ? 7 : 8;
    seuil = il;
    if (App && voulu('aurores')) programmer('aurores');
    const mot = m.kp >= il ? 'Chance réelle d’en voir' : m.kp >= il - 1 ? 'Petite chance, surtout en photo' : 'Rien à attendre';
    return `<p class="verdict ${m.kp >= il - 1 ? '' : 'moyen'}"><b>${mot}</b><span>Activité la plus forte annoncée pour trois jours : ${m.kp.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} sur 9. À ta latitude, il faut environ ${il}.</span></p>${case_('aurores', 'Me prévenir s’il y a une vraie chance')}<p class="source">Il faut aussi un ciel noir et un horizon dégagé vers le nord. Source : NOAA, États-Unis.</p>`;
  },
  async mer(A, q) {
    // la mer près des côtes, la neige en montagne, rien ailleurs
    const M = C.marees((await lire(S.mer(ici.la, ici.lo), { duree: 3 * HEURE })).donnees, ici.la, ici.lo, q),
      un = v => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    if (M)
      return `<h2>La mer</h2><p>${M.eau === null ? '' : `L’eau est à ${Math.round(M.eau)}°. `}${M.vagues === null ? '' : `Vagues de ${un(M.vagues)} m.`}</p>${
        M.amplitude < 1
          ? '<p>Ici, la marée se voit à peine.</p>'
          : `<ul class="lignes">${M.marees
              .slice(0, 4)
              .map(m => `<li><b>${m.haute ? 'Marée haute' : 'Marée basse'}, vers ${heure(m.quand)}</b><span>${enJour(m.quand)}</span></li>`)
              .join('')}</ul>`
      }<p class="source">Heures calculées par un modèle, à une demi-heure près. Pour une sortie à pied sur l’estran ou en bateau, suis l’horaire officiel affiché sur place. Source : Open-Meteo.</p>`;
    if (![11, 0, 1, 2, 3, 4].includes(q.getMonth())) return '';
    const n = (await lire(S.neige(ici.la, ici.lo), { duree: 3 * HEURE })).donnees;
    if (!(n.elevation >= 700)) return '';
    const e = Math.round((n.hourly?.snow_depth?.[q.getHours()] || 0) * 100),
      t = Math.round((n.daily?.snowfall_sum || []).reduce((a, b) => a + (b || 0), 0));
    return `<h2>La neige</h2><p>${e ? `Environ ${e} cm au sol` : 'Pas de neige au sol'} vers ${Math.round(n.elevation / 10) * 10} m d’altitude${t ? `, et ${t} cm attendus d’ici trois jours` : ', rien d’annoncé d’ici trois jours'}.</p><p><a class="bouton" href="https://meteofrance.com/meteo-montagne" target="_blank" rel="noopener">Risque d’avalanche, Météo-France</a></p><p class="source">Estimation d’un modèle. Source : Open-Meteo.</p>`;
  },
  async calendrier(A, q) {
    const L = N.calendrier(A, ici.la, ici.lo, q),
      G = [...L.slice(0, 7), ...L.slice(7).filter(x => x.genre === 'eclipse')];
    return `<ul class="lignes">${G.map(x => {
      const d = x.genre === 'filantes' ? new Date(+x.quand - 6 * HEURE) : x.quand;
      return `<li><b>${esc(x.nom)}</b><span>${x.genre === 'filantes' ? 'Nuit du ' : ''}${enJour(d, { day: 'numeric', month: 'long', year: d.getFullYear() === q.getFullYear() ? undefined : 'numeric' })}${x.genre === 'eclipse' ? ', vers ' + heure(d) : ''}${x.detail ? ' : ' + esc(x.detail) : ''}.</span></li>`;
    }).join('')}</ul>`;
  },
  async especes(A, q) {
    especes = C.lireEspeces((await lire(S.especes(ici.la, ici.lo, q.getMonth() + 1), { duree: 7 * JOUR })).donnees);
    groupe = '';
    return peindreEspeces();
  },
  async seismes(A, q) {
    const { donnees, ancienne } = await lire(S.seismes(ici.la, ici.lo, new Date(q - 30 * JOUR).toISOString().slice(0, 10)), {
        duree: HEURE,
      }),
      L = C.lireSeismes(donnees, ici.la, ici.lo);
    if (!L.length) return '<p>Aucun séisme enregistré à moins de 300 km depuis 30 jours.</p>';
    const F = [...L].sort((a, b) => b.mag - a.mag).slice(0, 4),
      sentir = m =>
        m < 2
          ? 'trop faible pour être ressenti'
          : m < 3.5
            ? 'parfois ressenti, tout près seulement'
            : m < 5
              ? 'ressenti dans la région'
              : 'fort';
    return `<p>${L.length >= 200 ? 'Au moins 200' : L.length} séisme${L.length > 1 ? 's' : ''} à moins de 300 km depuis 30 jours. Les plus forts :</p><ul class="lignes">${F.map(s => `<li><b>Magnitude ${s.mag.toLocaleString('fr-FR', { minimumFractionDigits: 1 })}</b><span>À ${C.enKm(s.distance)}, ${enJour(s.quand)} : ${sentir(s.mag)}.</span></li>`).join('')}</ul><p class="source">Presque tous passent inaperçus. Source : centre sismologique euro-méditerranéen.${ancienne ? ' Liste enregistrée le ' + enJour(ancienne) + '.' : ''}</p>`;
  },
};
function peindreEspeces() {
  const G = [...new Set(especes.map(x => x.groupe))],
    L = especes.filter(x => !groupe || x.groupe === groupe).slice(0, 12),
    mois = new Date().toLocaleDateString('fr-FR', { month: 'long' });
  if (!especes.length) return `<p>Aucune observation partagée ici en ${mois}. Les régions peu visitées en ont peu.</p>`;
  return `<p>Vues à moins de 15 km, en ${mois}, toutes années confondues.</p><div class="puces"><button type="button" data-groupe="" aria-pressed="${!groupe}">Tout</button>${G.map(g => `<button type="button" data-groupe="${esc(g)}" aria-pressed="${g === groupe}">${esc(g)}</button>`).join('')}</div>
    <ul class="especes">${L.map(x => `<li><a href="https://www.inaturalist.org/taxa/${+x.id}" target="_blank" rel="noopener">${x.photo ? `<img src="${esc(x.photo)}" alt="" loading="lazy" referrerpolicy="no-referrer" title="${esc(x.credit)}">` : '<span class="vide"></span>'}<b>${esc(x.nom)}</b><small>${x.n} fois</small></a></li>`).join('')}</ul><p class="source">Observations partagées par des promeneurs et vérifiées par d’autres. Photos d’illustration, auteurs indiqués sur iNaturalist. Ne cueille jamais un champignon sur la seule foi d’une photo.</p>`;
}
