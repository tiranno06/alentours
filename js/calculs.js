// Fonctions pures : aucune ne touche à la page ni au réseau.

export const FAMILLES = {
  chateau: ['Châteaux', '#7b3fa0'],
  religieux: ['Églises et abbayes', '#2463b4'],
  ruine: ['Ruines et villages disparus', '#c2571a'],
  fort: ['Forts et ouvrages militaires', '#b3202c'],
  pierre: ['Mégalithes et vestiges', '#5e7a1f'],
  grotte: ['Grottes et gouffres', '#0f7f86'],
  mine: ['Anciennes mines et carrières', '#8a6a00'],
  vue: ['Points de vue', '#d6338a'],
  cascade: ['Cascades', '#1c8fd0'],
  moulin: ['Moulins', '#a0632d'],
  musee: ['Musées', '#e0a100'],
  loisir: ['Zoos et parcs', '#e5532d'],
  baignade: ['Baignades', '#12a5b8'],
  lavoir: ['Lavoirs', '#3f8f8a'],
  arbre: ['Arbres remarquables', '#2f8a3a'],
  monument: ['Autres monuments', '#5b6770'],
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export function distance(la1, lo1, la2, lo2) {
  // en mètres
  const r = Math.PI / 180;
  const x = Math.sin(((la2 - la1) * r) / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin(((lo2 - lo1) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function cadre(la, lo, km) {
  // [ouest, sud, est, nord]
  const y = km / 111.2,
    x = km / (111.2 * Math.cos((la * Math.PI) / 180));
  return [lo - x, la - y, lo + x, la + y].map(v => +v.toFixed(5));
}

export function enKm(m) {
  if (m < 950) return Math.round(m / 10) * 10 + ' m';
  return (m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: m < 9950 ? 1 : 0 }) + ' km';
}

export const majuscule = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
// « de » devant un nom de lieu : d’Annecy, du Mans, des Mureaux. Devant un h, « de » reste toujours lisible.
export function de(nom) {
  const n = String(nom || '');
  if (/^Le /.test(n)) return 'du ' + n.slice(3);
  if (/^Les /.test(n)) return 'des ' + n.slice(4);
  return /^([aeiouœæ]|y[^aeiou])/i.test(n.normalize('NFD')) ? 'd’' + n : 'de ' + n;
}
export const enHeure = (h, m) => `${h}\u00a0h${m === null ? '' : '\u00a0' + String(m).padStart(2, '0')}`; // l'espace insécable évite « 18 » en fin de ligne et « h 45 » à la suivante
// Des fichiers officiels écrivent tout en majuscules : « ECOLE PRIMAIRE DES FINS » devient « Ecole Primaire des Fins ».
const PETITS = /^(a|à|au|aux|d|de|des|du|en|et|l|la|le|les|lès|ou|par|pour|sous|sur)$/,
  SIGLES =
    /^(ZA|ZAC|ZI|ZC|CC|RN|RD|RCEA|BP|II|III|IV|VI|VII|VIII|IX|XI|XII|XIII|XIV|XV|XVI|EREA|SEGPA|IME|CFA|LEP|LP|EP|TP|SA|SARL|[A-Z]\d+|\d+[A-Z]*|[^AEIOUYÀÂÉÈÊËÎÏÔÛÜ]{2,4})$/;
export function nomPropre(s) {
  const t = String(s || '')
      .replace(/\s+/g, ' ')
      .trim(),
    cap = (t.match(/[A-ZÀ-Þ]/g) || []).length,
    bas = (t.match(/[a-zß-ÿ]/g) || []).length;
  if (cap < 4 || bas > cap * 0.6) return t;
  let debut = true;
  return t.replace(/[\p{L}\d]+/gu, m => {
    const premier = debut;
    debut = false;
    if (m !== m.toUpperCase()) return m;
    const p = m.toLowerCase();
    if (!premier && PETITS.test(p)) return p;
    return SIGLES.test(m) && !/^(ST|STE|RUE)$/.test(m) ? m : p[0].toUpperCase() + p.slice(1);
  });
}
const simple = s =>
  String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

// Le type est lu au début du nom : « 8 place du Château » n'est pas un château.
export function familleDuNom(nom) {
  const n = simple(nom).replace(/^(ancien(ne)?s?|le|la|les|l'|l’)\s*/, '');
  if (/^(ruines?|vestiges? (du|de la) (chateau|abbaye|eglise))\b/.test(n)) return 'ruine';
  if (/^(chateau|manoir|palais|donjon)\b/.test(n)) return 'chateau';
  if (
    /^(eglise|abbaye|chapelle|cathedrale|basilique|prieure|couvent|monastere|chartreuse|collegiale|commanderie|temple|synagogue|cloitre|calvaire|croix)\b/.test(
      n,
    )
  )
    return 'religieux';
  if (/^(fort|forteresse|citadelle|batterie|blockhaus|redoute|remparts?|enceinte|fortifications?)\b/.test(n)) return 'fort';
  if (
    /^(dolmens?|menhirs?|megalithes?|tumulus|allee couverte|cromlech|oppidum|villa gallo|site archeologique|thermes|amphitheatre|theatre (antique|romain)|aqueduc|camp)\b/.test(
      n,
    )
  )
    return 'pierre';
  if (/^(grottes?|gouffre|abri)\b/.test(n)) return 'grotte';
  if (/^(mine|carriere|puits de mine|chevalement)\b/.test(n)) return 'mine';
  return 'monument';
}

// Lignes de donnees/monuments/ : [référence, nom, latitude, longitude, photo, article, dénomination]
export function lireMonuments(lignes) {
  return (Array.isArray(lignes) ? lignes : [])
    .filter(x => x?.[0] && Number.isFinite(x[2]) && Number.isFinite(x[3]))
    .map(([ref, nom, la, lo, photo, article, denomination]) => {
      const f = familleDuNom(nom);
      return {
        id: 'mh:' + ref,
        nom: majuscule(nom),
        famille: f === 'monument' ? familleDuNom(denomination) : f,
        type: 'Monument historique',
        la,
        lo,
        notice: ref,
        photo: photo || '',
        article: article || '',
        source: 'Mérimée',
      };
    });
}
// Carrés d'un degré touchés par la recherche.
export function carres(la, lo, km) {
  const [o, s, e, n] = cadre(la, lo, km),
    R = [];
  for (let y = Math.floor(s); y <= Math.floor(n); y++) for (let x = Math.floor(o); x <= Math.floor(e); x++) R.push(y + '_' + x);
  return R;
}

function familleIgn(n, d) {
  if (d === 'Village détruit' || n === 'Ruines') return 'ruine';
  if (n === 'Château') return 'chateau';
  if (n === 'Ouvrage militaire') return 'fort';
  if (n === 'Mine' || d === 'Ancienne carrière') return 'mine';
  if (n === 'Mégalithe' || n === 'Vestige archéologique') return 'pierre';
  if (n === 'Grotte' || n === 'Gouffre') return 'grotte';
  if (n === 'Point de vue') return 'vue';
  if (/^Ancien(ne)? (couvent|abbaye|monastère|prieuré)$/.test(d || '')) return 'religieux';
  return null;
}

function milieu(g) {
  const X = [],
    Y = [];
  const suivre = t => (typeof t[0] === 'number' ? (X.push(t[0]), Y.push(t[1])) : t.forEach(suivre));
  if (!g?.coordinates?.length) return null;
  suivre(g.coordinates);
  const m = T => (T.reduce((a, b) => Math.min(a, b)) + T.reduce((a, b) => Math.max(a, b))) / 2;
  return X.length ? [m(Y), m(X)] : null;
}

export function lireIgn(j) {
  return (j?.features || []).flatMap(f => {
    const p = f.properties || {},
      famille = familleIgn(p.nature, p.nature_detaillee),
      m = milieu(f.geometry);
    return famille && m
      ? [
          {
            id: 'ign:' + p.cleabs,
            nom: majuscule(String(p.toponyme || '').trim()),
            famille,
            type: p.nature_detaillee || p.nature,
            la: m[0],
            lo: m[1],
            source: 'IGN',
          },
        ]
      : [];
  });
}

// Trie par distance ; un lieu donné par deux sources n'est gardé qu'une fois (le mieux documenté).
export function fusionner(liste, la, lo, km) {
  const poids = x => (x.photo ? 4 : 0) + (x.article ? 2 : 0) + (x.nom ? 1 : 0),
    garde = [],
    cases = new Map();
  const cle = (a, b) => a + '/' + b,
    cx = x => Math.floor(x.la * 300),
    cy = x => Math.floor(x.lo * 200);
  const L = liste
    .map(x => ({ ...x, distance: distance(la, lo, x.la, x.lo) }))
    .filter(x => x.distance <= km * 1000)
    .sort((a, b) => poids(b) - poids(a));
  for (const x of L) {
    let double = false;
    for (let i = -1; i <= 1 && !double; i++)
      for (let k = -1; k <= 1 && !double; k++) {
        double = (cases.get(cle(cx(x) + i, cy(x) + k)) || []).some(y => {
          if (y.id === x.id) return true;
          if (y.famille !== x.famille || (y.source === x.source && x.nom && simple(x.nom) !== simple(y.nom))) return false;
          return (
            distance(x.la, x.lo, y.la, y.lo) < (x.famille === 'chateau' ? 200 : 80) &&
            (!x.nom || !y.nom || simple(x.nom) === simple(y.nom) || x.famille === 'chateau')
          );
        });
      }
    if (double) continue;
    const c = cle(cx(x), cy(x));
    cases.set(c, [...(cases.get(c) || []), x]);
    garde.push(x);
  }
  // Un point de vue sans nom : gardé une seule fois par endroit, et présenté par le lieu connu le plus proche.
  const nommes = garde.filter(x => x.nom),
    vues = garde.filter(x => x.famille === 'vue'),
    G = garde.sort((a, b) => a.distance - b.distance),
    pres = (T, x, m) => {
      let r = null,
        d0 = m;
      for (const y of T) {
        if (y === x || Math.abs(y.la - x.la) > 0.006) continue;
        const d = distance(x.la, x.lo, y.la, y.lo);
        if (d < d0) {
          d0 = d;
          r = y;
        }
      }
      return r;
    },
    ote = new Set();
  for (const x of vues)
    if (!x.nom) {
      if (
        pres(
          vues.filter(y => !ote.has(y)),
          x,
          300,
        )
      )
        ote.add(x);
      else x.voisin = pres(nommes, x, 500)?.nom || '';
    }
  return G.filter(x => !ote.has(x));
}
// Ce qui vaut le détour passe avant les immeubles et magasins protégés pour leur façade.
const ORDINAIRE =
  /^(magasin|immeuble|maison|hotel|villa|boutique|ferme|usine|batiment|appartement|pharmacie|boulangerie|cafe|restaurant|garage|bureau|croix|monument aux morts)\b/;
export const interet = x =>
  (x.article ? 3 : 0) +
  (x.photo ? 2 : 0) +
  ({
    chateau: 3,
    ruine: 3,
    cascade: 3,
    grotte: 2.5,
    fort: 2,
    pierre: 2,
    vue: 2,
    religieux: 1.5,
    arbre: 1,
    moulin: 1,
    musee: 3,
    loisir: 3,
    baignade: 1.5,
  }[x.famille] || 0) -
  (x.nom ? 0 : 2) -
  (x.famille !== 'chateau' && ORDINAIRE.test(simple(x.nom)) ? (x.article ? 2 : 4) : 0);
export const parInteret = (L, km) => {
  const n = x => interet(x) - ((x.distance || 0) / (km * 1000)) * 5;
  return [...L].sort((a, b) => n(b) - n(a) || a.distance - b.distance);
};

// ── météo : on ne regarde que la journée (9 h à 18 h, heure de Paris) ──
const horloge = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Paris',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  hourCycle: 'h23',
});
const aParis = d => {
  const [jour, h] = horloge.format(d).split(' ');
  return { jour, h: parseInt(h, 10) };
};

export function joursMeteo(j, maintenant) {
  const J = new Map(),
    limite = maintenant.getTime();
  for (const t of j?.properties?.timeseries || []) {
    const debut = new Date(t.time),
      court = t.data?.next_1_hours,
      long = t.data?.next_6_hours,
      { jour, h } = aParis(debut),
      i = t.data?.instant?.details;
    if (!i || (!court && !long)) continue;
    const duree = court ? 1 : 6;
    if (h >= 18 || h + duree <= 9 || debut.getTime() + duree * 3600000 <= limite) continue;
    const d = J.get(jour) || { jour, pluie: 0, T: [], vent: 0, N: [], heures: 0 };
    d.pluie += (court || long).details?.precipitation_amount || 0;
    d.T.push(i.air_temperature);
    d.vent = Math.max(d.vent, i.wind_speed * 3.6);
    d.N.push(i.cloud_area_fraction);
    d.heures += duree;
    J.set(jour, d);
  }
  return [...J.values()]
    .filter(d => d.heures >= 3)
    .slice(0, 5)
    .map(d => ({
      jour: d.jour,
      pluie: Math.round(d.pluie * 10) / 10,
      temperature: Math.round(Math.max(...d.T)),
      vent: Math.round(d.vent),
      nuages: Math.round(d.N.reduce((a, b) => a + b, 0) / d.N.length),
    }));
}

export function meilleurJour(J) {
  const note = d =>
    -d.pluie * 12 - Math.max(0, d.vent - 25) - d.nuages / 5 - Math.max(0, 8 - d.temperature) * 2 - Math.max(0, d.temperature - 27) * 4;
  const b = [...J].sort((a, b) => note(b) - note(a))[0];
  if (!b) return null;
  const beau = b.pluie < 1 && b.vent < 40 && b.nuages < 70 && b.temperature >= 3 && b.temperature <= 34;
  return { ...b, beau, correct: !beau && b.pluie < 2 && b.vent < 50 && b.temperature >= 0 && b.temperature <= 36 }; // correct : sec, mais gris, frais ou venté
}

export function ciel(d) {
  if (d.pluie >= 5) return 'pluie';
  if (d.pluie >= 1) return 'averses';
  return d.nuages < 30 ? 'grand soleil' : d.nuages < 70 ? 'soleil et nuages' : 'ciel couvert';
}

// « À voir » d'abord, puis les lieux avec photo et article, puis les plus proches.
export function idees(L, carnet) {
  const note = x =>
    (carnet[x.id]?.statut === 'avoir' ? 100 : 0) +
    (x.photo ? 5 : 0) +
    (x.article ? 5 : 0) +
    ({ chateau: 3, ruine: 3, vue: 3, cascade: 3, grotte: 2, pierre: 2, fort: 2, arbre: 1 }[x.famille] || 0) -
    x.distance / 5000;
  return L.filter(x => x.nom && carnet[x.id]?.statut !== 'visite').sort((a, b) => note(b) - note(a));
}

export function verifierSauvegarde(j) {
  if (j?.site !== 'alentours' || !Array.isArray(j.carnet)) throw new Error('Ce fichier n’est pas une sauvegarde d’Alentours.');
  return j.carnet
    .filter(x => x && typeof x.id === 'string' && Number.isFinite(x.la) && Number.isFinite(x.lo))
    .map(x => ({
      id: x.id,
      nom: String(x.nom || ''),
      famille: FAMILLES[x.famille] ? x.famille : 'monument',
      type: String(x.type || ''),
      la: x.la,
      lo: x.lo,
      source: String(x.source || ''),
      notice: String(x.notice || ''),
      photo: String(x.photo || ''),
      article: String(x.article || ''),
      statut: ['avoir', 'visite'].includes(x.statut) ? x.statut : '',
      date: /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : '',
      note: String(x.note || ''),
      etoiles: Math.max(0, Math.min(5, Math.round(+x.etoiles) || 0)),
      meteo: String(x.meteo || ''),
      liste: String(x.liste || ''),
      dep: String(x.dep || ''),
      photos: (Array.isArray(x.photos) ? x.photos : []).filter(p => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]*$/.test(p)),
    }));
}

// ── Ma commune ──
export function lireEau(lignes) {
  const P = new Map(),
    dernier = {};
  for (const x of lignes) {
    if (!x.date_prelevement) continue;
    P.set(x.code_prelevement, {
      date: x.date_prelevement.slice(0, 10),
      bacteries: x.conformite_limites_bact_prelevement,
      chimie: x.conformite_limites_pc_prelevement,
    });
    const k = { 1340: 'nitrates', 6276: 'pesticides' }[x.code_parametre];
    if (k && Number.isFinite(x.resultat_numerique) && (!dernier[k] || x.date_prelevement > dernier[k].quand))
      dernier[k] = {
        quand: x.date_prelevement,
        date: x.date_prelevement.slice(0, 10),
        valeur: x.resultat_numerique,
        texte: String(x.resultat_alphanumerique || ''),
        unite: String(x.libelle_unite || ''),
      };
  }
  const L = [...P.values()].sort((a, b) => b.date.localeCompare(a.date)),
    mauvais = L.filter(x => x.bacteries === 'N' || x.chimie === 'N');
  return {
    controles: L.length,
    mauvais: mauvais.length,
    bacteries: mauvais.filter(x => x.bacteries === 'N').length,
    chimie: mauvais.filter(x => x.chimie === 'N').length,
    dernierMauvais: mauvais[0]?.date || null,
    dernier: L[0] || null,
    premier: L.at(-1)?.date || null,
    ...dernier,
  };
}
export function lireVentes(x) {
  const bien = k => {
    const n = Number(x?.[`nb_ventes_whole_${k}`]) || 0,
      prix = Number(x?.[`med_prix_m2_whole_${k}`]) || 0;
    return n && prix ? { ventes: n, prix } : null;
  };
  return x
    ? { code: String(x.code_geo), nom: String(x.libelle_geo || ''), maison: bien('maison'), appartement: bien('appartement') }
    : null;
}
// Le code des comptes : département sur trois signes, avec une numérotation à part outre-mer.
export function codeComptes(insee) {
  const outreMer = { 971: '101', 972: '103', 973: '102', 974: '104' }[insee.slice(0, 3)];
  return [outreMer || '0' + insee.slice(0, 2), insee.slice(2)];
}
export function dernierJeu(noms) {
  // le fichier le plus récent, quel que soit son nom exact
  return (
    noms
      .map(n => [n, +(n.match(/^comptes-individuels-des-communes-fichier-global-(?:\d{4}-)?(\d{4})$/)?.[1] || 0)])
      .filter(x => x[1])
      .sort((a, b) => b[1] - a[1])[0]?.[0] || null
  );
}
export function lireComptes(x) {
  if (!x) return null;
  const n = v => (v === null || v === undefined || v === '' || !Number.isFinite(+v) ? null : +v);
  return {
    annee: String(x.an || ''),
    taille: String(x.nomsst1 || '')
      .replace(/ hab$/, ' habitants')
      .replace(/(\d) (?=\d{3}\b)/g, '$1\u00a0'),
    taxe: n(x.tfb),
    taxeMoyenne: n(x.tmfb),
    lignes: [
      ['Recettes de l’année', 'prod'],
      ['Dépenses de l’année', 'charge'],
      ['Travaux et équipements', 'equip'],
      ['Dette', 'dette'],
    ]
      .map(([nom, k]) => ({ nom, ici: n(x['f' + k]), moyenne: n(x['m' + k]) }))
      .filter(l => l.ici !== null),
  };
}

// Réunit adresses, communes et lieux connus. Une commune du nom cherché passe d'abord, puis les monuments, puis le reste.
export const sansAccent = t =>
  String(t || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(le|la|les|l) /, '');
const CONNUS = /monument|chateau|culte|musee|abbaye|vestige|ouvrage militaire|barrage|phare|grotte|gouffre/;
export function classerEndroits([adresses, communes, lieux], texte) {
  const but = sansAccent(texte),
    vus = new Set(),
    T = [],
    ajouter = (f, nom, detail, note, code) =>
      T.push({ nom, detail, code, lo: f.geometry.coordinates[0], la: f.geometry.coordinates[1], note });
  for (const f of [...(communes || []), ...(adresses || [])]) {
    const p = f.properties,
      commune = p.type === 'municipality';
    ajouter(
      f,
      p.label,
      p.context || '',
      (p.score || 0) + (commune ? (sansAccent(p.label) === but ? 1 : 0) : -0.02),
      commune ? p.citycode : undefined,
    );
  }
  for (const f of lieux || []) {
    const p = f.properties,
      genre = [].concat(p.category || [])[0] || '',
      nom = p.toponym || '';
    if (!nom || genre === 'administratif') continue;
    const exact = sansAccent(nom) === but;
    ajouter(
      f,
      nom,
      [genre, [].concat(p.city || [])[0]].filter(Boolean).join(', '),
      (p.score || 0) + (CONNUS.test(sansAccent([].concat(p.category).join(' '))) ? (exact ? 0.5 : 0.1) : -0.05),
    );
  }
  return T.sort((a, b) => b.note - a.note)
    .filter(x => {
      const c = sansAccent(x.nom) + '|' + x.la.toFixed(2) + x.lo.toFixed(2);
      return !vus.has(c) && vus.add(c);
    })
    .slice(0, 7)
    .map(({ note, ...x }) => x);
}

// ── remonter le temps ──
export function ages(F) {
  // bâtiments par période de construction
  const L = F.map(f => parseInt(String(f.properties?.date_d_apparition || '').slice(0, 4), 10))
      .filter(a => a > 1000 && a < 2100)
      .sort((a, b) => a - b),
    T = [
      ['Avant 1900', 0, 1900],
      ['1900 à 1944', 1900, 1945],
      ['1945 à 1974', 1945, 1975],
      ['1975 à 1999', 1975, 2000],
      ['Depuis 2000', 2000, 3000],
    ];
  return {
    total: F.length,
    dates: L.length,
    milieu: L[L.length >> 1],
    tranches: T.map(([nom, a, b]) => ({ nom, n: L.filter(x => x >= a && x < b).length })),
  };
}
export function tempsPasse(j) {
  const d = j?.daily,
    v = k => d?.[k]?.[0],
    max = v('temperature_2m_max');
  if (!Number.isFinite(max)) return null;
  const pluie = Math.round((v('precipitation_sum') || 0) * 10) / 10,
    neige = Math.round((v('snowfall_sum') || 0) * 10) / 10,
    soleil = (v('sunshine_duration') || 0) / 3600;
  const ciel =
    neige >= 1
      ? 'Il neigeait'
      : pluie >= 10
        ? 'Il pleuvait beaucoup'
        : pluie >= 1
          ? 'Il a plu'
          : soleil >= 6
            ? 'Il faisait beau'
            : soleil >= 2
              ? 'Soleil et nuages'
              : 'Il faisait gris';
  return {
    max: Math.round(max),
    min: Math.round(v('temperature_2m_min')),
    pluie,
    neige,
    mot: ciel + (max >= 30 ? ', et très chaud' : max <= 2 ? ', et très froid' : ''),
  };
}

// ── ciel et nature ──
export function lireSeismes(j, la, lo) {
  return (j?.features || [])
    .filter(f => f.properties?.evtype === 'ke' && Number.isFinite(f.properties.mag))
    .map(f => ({
      mag: f.properties.mag,
      quand: new Date(f.properties.time),
      distance: distance(la, lo, f.properties.lat, f.properties.lon),
      la: f.properties.lat,
      lo: f.properties.lon,
    }))
    .sort((a, b) => b.quand - a.quand);
}
const GROUPES = {
  Aves: 'Oiseaux',
  Mammalia: 'Mammifères',
  Reptilia: 'Reptiles',
  Amphibia: 'Grenouilles et salamandres',
  Insecta: 'Insectes',
  Arachnida: 'Araignées',
  Plantae: 'Plantes',
  Fungi: 'Champignons',
  Mollusca: 'Escargots et coquillages',
  Actinopterygii: 'Poissons',
};
export function lireEspeces(j) {
  // seules les photos sous licence libre sont montrées
  return (j?.results || [])
    .filter(r => r.taxon?.preferred_common_name)
    .map(r => ({
      id: r.taxon.id,
      nom: majuscule(r.taxon.preferred_common_name),
      latin: r.taxon.name,
      n: r.count,
      groupe: GROUPES[r.taxon.iconic_taxon_name] || 'Autres',
      photo: r.taxon.default_photo?.license_code ? r.taxon.default_photo.medium_url : '',
      credit: r.taxon.default_photo?.attribution || '',
    }));
}
export function lireAurores(j, maintenant) {
  // plus fort indice Kp annoncé pour les 3 jours à venir
  const L = (Array.isArray(j) ? j : [])
    .map(x => ({ t: new Date(x.time_tag + 'Z'), kp: +x.kp }))
    .filter(x => Number.isFinite(x.kp) && +x.t > +maintenant - 108e5);
  return L.length ? L.reduce((a, b) => (b.kp > a.kp ? b : a)) : null;
}

// ── la vie de la commune ──
// Points pratiques livrés avec le site (outils/points.py) : clé → [nom, famille d'usage].
export const POINTS = {
  pharmacie: ['Pharmacie', 'vie'],
  hopital: ['Hôpital', 'vie'],
  boulangerie: ['Boulangerie', 'vie'],
  supermarche: ['Supermarché', 'vie'],
  superette: ['Supérette', 'vie'],
  ferme: ['Vente à la ferme', 'vie'],
  marche: ['Marché', 'vie'],
  poste: ['Poste', 'vie'],
  banque: ['Banque', 'vie'],
  billets: ['Distributeur de billets', 'vie'],
  borne: ['Borne de recharge', 'vie'],
  musee: ['Musée', 'balade'],
  zoo: ['Zoo ou aquarium', 'balade'],
  parc: ['Parc de loisirs', 'balade'],
  baignade: ['Baignade', 'balade'],
  jeux: ['Aire de jeux', 'balade'],
  morts: ['Monument aux morts', 'balade'],
  horaires: ['Horaires', 'balade'],
  bibliotheque: ['Bibliothèque', 'vie'],
  cinema: ['Cinéma', 'vie'],
  eau: ['Eau potable', 'balade'],
  toilettes: ['Toilettes', 'balade'],
  pique: ['Pique-nique', 'balade'],
  parking: ['Parking', 'balade'],
  vue: ['Point de vue', 'balade'],
  cascade: ['Cascade', 'balade'],
  moulin: ['Moulin', 'balade'],
  lavoir: ['Lavoir', 'balade'],
  arbre: ['Arbre remarquable', 'balade'],
};
export function pointsAutour(J, la, lo, km) {
  // J : les carrés lus ; rend les points à moins de km, du plus proche au plus loin
  const L = [];
  for (const j of J)
    for (const [sorte, P] of Object.entries(j))
      if (POINTS[sorte])
        for (const [a, o, nom, infos] of P) {
          const d = distance(la, lo, a, o);
          if (d <= km * 1000) L.push({ sorte, nom: nom || '', la: a, lo: o, distance: d, ...(infos && { infos }) });
        }
  return L.sort((a, b) => a.distance - b.distance);
}
export function lireServices(L) {
  // par type : combien, et le plus proche (la liste est déjà triée)
  const T = {};
  for (const p of L) {
    const t = (T[p.sorte] ||= { sorte: p.sorte, nom: POINTS[p.sorte][0], n: 0, proche: p.nom, distance: p.distance, la: p.la, lo: p.lo });
    t.n++;
  }
  return Object.keys(POINTS)
    .map(k => T[k])
    .filter(Boolean);
}
export const ESSENCES = { gazole: 'Gazole', e10: 'SP95-E10', sp95: 'SP95', sp98: 'SP98', e85: 'E85', gplc: 'GPL' };
export function lireCarburants(j, la, lo, sorte, maintenant) {
  // un prix de plus de 15 jours n'est plus montré
  return (j?.results || [])
    .map(s => ({
      prix: s[sorte + '_prix'],
      maj: new Date(s[sorte + '_maj']),
      nom: [s.adresse, s.ville].filter(Boolean).map(nomPropre).join(', '),
      la: s.geom?.lat,
      lo: s.geom?.lon,
    }))
    .filter(s => s.prix > 0 && Number.isFinite(s.la) && maintenant - s.maj < 15 * 864e5)
    .map(s => ({ ...s, distance: distance(la, lo, s.la, s.lo) }))
    .sort((a, b) => a.prix - b.prix || a.distance - b.distance);
}
export function lireAir(j, maintenant) {
  // la valeur la plus forte des prochaines 24 h
  const h = j?.hourly;
  if (!h?.time) return null;
  const I = h.time
      .map((t, i) => [new Date(t), i])
      .filter(([t]) => t >= maintenant - 36e5 && t <= +maintenant + 864e5)
      .map(x => x[1]),
    max = k => {
      const v = I.map(i => h[k]?.[i]).filter(Number.isFinite);
      return v.length ? Math.max(...v) : null;
    },
    aqi = max('european_aqi');
  if (aqi === null) return null;
  const P = [
    ['alder_pollen', 'aulne', 10, 100],
    ['birch_pollen', 'bouleau', 10, 100],
    ['grass_pollen', 'graminées', 5, 50],
    ['olive_pollen', 'olivier', 10, 100],
    ['ragweed_pollen', 'ambroisie', 5, 20],
  ]
    .map(([k, nom, peu, fort]) => ({ nom, v: max(k), niveau: max(k) >= fort ? 2 : max(k) >= peu ? 1 : 0 }))
    .filter(p => p.v !== null);
  return {
    aqi: Math.round(aqi),
    mot: ['bon', 'assez bon', 'moyen', 'mauvais', 'très mauvais', 'extrêmement mauvais'][
      Math.min(5, Math.floor(Math.max(0, aqi - 0.01) / 20))
    ],
    pollens: P,
  };
}
export function lireNiveaux(stations, obs, la, lo) {
  // dernier niveau de chaque rivière et ce qu'il a fait depuis un jour
  const D = {};
  for (const o of obs?.data || []) ((D[o.code_station] ||= {})[o.grandeur_hydro] ||= []).push([+new Date(o.date_obs), o.resultat_obs]);
  return (stations?.data || [])
    .filter(s => D[s.code_station]?.H)
    .map(s => {
      const H = D[s.code_station].H.sort((a, b) => b[0] - a[0]),
        Q = D[s.code_station].Q?.sort((a, b) => b[0] - a[0]),
        vieux = H.find(x => H[0][0] - x[0] >= 20 * 36e5);
      return {
        nom: s.libelle_station,
        distance: distance(la, lo, s.latitude_station, s.longitude_station),
        quand: new Date(H[0][0]),
        hauteur: H[0][1] / 1000,
        debit: Q ? Q[0][1] / 1000 : null,
        ecart: vieux ? (H[0][1] - vieux[1]) / 1000 : null,
      };
    })
    .sort((a, b) => a.distance - b.distance);
}
const GRAVITES = ['vigilance', 'alerte', 'alerte_renforcee', 'crise'];
export function lireSecheresse(Z) {
  // l'eau du robinet d'abord, sinon la zone la plus sévère
  const L = (Array.isArray(Z) ? Z : [])
    .filter(z => GRAVITES.includes(z.niveauGravite))
    .sort((a, b) => (b.type === 'AEP') - (a.type === 'AEP') || GRAVITES.indexOf(b.niveauGravite) - GRAVITES.indexOf(a.niveauGravite));
  if (!L.length) return null;
  const net = t =>
      String(t || '')
        .replace(/[’`´]/g, '’')
        .replace(/'/g, '’')
        .replace(/\s+/g, ' ')
        .trim(),
    chez = [
      [/potager/i, 'Arroser le potager'],
      [/pelouse|espaces verts|massifs/i, 'Arroser la pelouse et les fleurs'],
      [/piscines? (non collective|privée|familiale)|piscines non/i, 'Remplir la piscine'],
      [/lavage de véhicules.*(professionnel|station)/i, 'Laver la voiture en station'],
      [/lavage de véhicules.*(chez|particulier|domicile)/i, 'Laver la voiture chez soi'],
      [/façades|terrasses|toitures/i, 'Nettoyer façade et terrasse'],
    ];
  return {
    niveau: L[0].niveauGravite,
    regles: chez.reduce((T, [r, nom]) => {
      const u = (L[0].usages || []).find(x => x.concerneParticulier && r.test(x.nom));
      if (!u) return T;
      const texte = net(u.description),
        deja = T.find(x => x.texte.toLowerCase() === texte.toLowerCase());
      if (deja) deja.nom += ', ' + nom[0].toLowerCase() + nom.slice(1);
      else T.push({ nom, texte });
      return T;
    }, []),
    arrete: L[0].arrete?.cheminFichier || '',
    fin: L[0].arrete?.dateFinValidite || '',
  };
}
export function lireElection(x) {
  if (!x) return null;
  const L = [];
  for (let i = 1; x['Libellé de liste ' + i] || x['Voix ' + i] != null; i++) {
    const v = x['Voix ' + i];
    if (v == null) continue;
    L.push({
      nom: x['Libellé de liste ' + i] || [x['Prénom candidat ' + i], x['Nom candidat ' + i]].filter(Boolean).join(' ') || 'Liste ' + i,
      voix: v,
      sieges: x['Sièges au CM ' + i] || 0,
    });
  }
  return L.length ? { inscrits: x.Inscrits, votants: x.Votants, exprimes: x['Exprimés'], listes: L.sort((a, b) => b.voix - a.voix) } : null;
}
export function marees(j, la, lo, maintenant) {
  // pleines et basses mers, par interpolation des hauteurs heure par heure
  const h = j?.hourly,
    z = h?.sea_level_height_msl;
  if (!z || !z.some(Number.isFinite) || distance(la, lo, j.latitude, j.longitude) > 25000) return null;
  const M = [];
  for (let i = 1; i < z.length - 1; i++) {
    const [a, b, c] = [z[i - 1], z[i], z[i + 1]];
    if (![a, b, c].every(Number.isFinite) || !((b > a && b >= c) || (b < a && b <= c))) continue;
    const d = a - 2 * b + c,
      x = d ? (a - c) / (2 * d) : 0;
    M.push({ quand: new Date((h.time[i] + x * 3600) * 1000), haute: b > a, h: b - ((a - c) * x) / 4 });
  }
  const i = h.time.findIndex(t => t * 1000 > +maintenant - 18e5),
    S = z.filter(Number.isFinite);
  return {
    marees: M.filter(m => m.quand > maintenant),
    amplitude: Math.max(...S) - Math.min(...S),
    eau: h.sea_surface_temperature?.[i] ?? null,
    vagues: h.wave_height?.[i] ?? null,
  };
}

// ── balades ──
const NATURE = {
  vue: 'Point de vue',
  cascade: 'Cascade',
  moulin: 'Moulin',
  lavoir: 'Lavoir',
  arbre: 'Arbre remarquable',
  musee: 'Musée',
  zoo: 'Zoo ou aquarium',
  parc: 'Parc de loisirs',
  baignade: 'Baignade',
};
export const lieuxDePoints = L =>
  L.filter(p => NATURE[p.sorte] && !/^(borne|puisage)\b/i.test(p.nom)).map(p => ({
    id: `osm:${p.la},${p.lo}`,
    nom: majuscule(p.nom),
    famille: { zoo: 'loisir', parc: 'loisir' }[p.sorte] || p.sorte,
    type: NATURE[p.sorte],
    la: p.la,
    lo: p.lo,
    source: 'OpenStreetMap',
    ...(p.infos && { infos: p.infos }),
  }));
// Une envie du moment. Gratuit, poussette et chien ne sont affirmés que si quelqu'un l'a noté sur place.
export const ENVIES = {
  pluie: 'Quand il pleut',
  enfants: 'Avec des enfants',
  gratuit: 'Gratuit',
  poussette: 'En poussette ou en fauteuil',
  chien: 'Avec un chien',
};
export function convient(x, envie) {
  const f = x.famille,
    i = x.infos || {};
  if (envie === 'pluie')
    return (
      f === 'musee' ||
      f === 'grotte' ||
      (f === 'loisir' && /aqua|océan|marin/i.test(x.nom)) ||
      (['chateau', 'religieux'].includes(f) && !!x.article)
    );
  if (envie === 'enfants')
    return (
      ['loisir', 'baignade', 'grotte', 'cascade', 'moulin', 'ruine', 'pratique'].includes(f) ||
      (['chateau', 'fort', 'musee'].includes(f) && !!(x.article || x.infos))
    );
  if (envie === 'gratuit') return i.g === 1 || (i.g === undefined && ['vue', 'cascade', 'lavoir', 'arbre', 'pierre'].includes(f));
  if (envie === 'poussette') return i.r === 1;
  if (envie === 'chien') return i.c === 1;
  return true;
}
export function vers(la, lo, cap, metres) {
  const r = Math.PI / 180,
    d = metres / 6371000;
  return [la + (d * Math.cos(cap * r)) / r, lo + (d * Math.sin(cap * r)) / Math.cos(la * r) / r];
} // point à une distance et une direction données
export function etapesBoucle(L, la, lo, metres, cap) {
  // un tour en cercle qui part d'ici ; chaque étape rejoint un beau lieu s'il y en a un tout près
  const r = metres / (2 * Math.PI) / 1.25,
    [ca, co] = vers(la, lo, cap, r),
    pris = new Set();
  return [cap - 90, cap, cap + 90].map(a => {
    const [x, y] = vers(ca, co, a, r),
      note = l => distance(x, y, l.la, l.lo) / r - (l.photo ? 0.15 : 0) - (l.article ? 0.1 : 0),
      c = L.filter(l => l.nom && !pris.has(l.id) && distance(x, y, l.la, l.lo) < r * 0.5 && distance(la, lo, l.la, l.lo) > r * 0.3).sort(
        (p, q) => note(p) - note(q),
      )[0];
    if (c) pris.add(c.id);
    return c ? { la: c.la, lo: c.lo, lieu: c } : { la: x, lo: y, lieu: null };
  });
}
export const longueur = T => T.reduce((s, p, i) => (i ? s + distance(T[i - 1][1], T[i - 1][0], p[1], p[0]) : 0), 0); // T : [[lon, lat], …]
export function reechantillonner(T, n) {
  // n points à intervalles réguliers
  const D = [0];
  for (let i = 1; i < T.length; i++) D.push(D[i - 1] + distance(T[i - 1][1], T[i - 1][0], T[i][1], T[i][0]));
  const total = D.at(-1),
    R = [];
  if (T.length < 2 || !total) return T.slice(0, 1).map(p => [...p, 0]);
  for (let k = 0, i = 1; k < n; k++) {
    const d = (total * k) / (n - 1);
    while (i < T.length - 1 && D[i] < d) i++;
    const u = (d - D[i - 1]) / (D[i] - D[i - 1] || 1);
    R.push([T[i - 1][0] + (T[i][0] - T[i - 1][0]) * u, T[i - 1][1] + (T[i][1] - T[i - 1][1]) * u, d]);
  }
  return R;
}
export function denivele(Z, seuil = 5) {
  // montée et descente ; les petites bosses de mesure ne comptent pas
  let haut = 0,
    bas = 0,
    ref = Z[0];
  for (const z of Z) {
    if (z - ref >= seuil) {
      haut += z - ref;
      ref = z;
    } else if (ref - z >= seuil) {
      bas += ref - z;
      ref = z;
    }
  }
  return { montee: Math.round(haut), descente: Math.round(bas), min: Math.min(...Z), max: Math.max(...Z) };
}
export const dureeMarche = (metres, montee) => metres / 4500 + montee / 600; // en heures : 4,5 km/h, et une heure de plus tous les 600 m de montée
export function enDuree(h) {
  const m = Math.round(h * 12) * 5;
  return m < 60 ? Math.max(5, m) + ' min' : enHeure(Math.floor(m / 60), m % 60 || null);
}
export function versGpx(nom, T, etapes = []) {
  return `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Alentours" xmlns="http://www.topografix.com/GPX/1/1">\n${etapes.map(e => `<wpt lat="${e.la.toFixed(6)}" lon="${e.lo.toFixed(6)}"><name>${esc(e.nom)}</name></wpt>`).join('\n')}\n<trk><name>${esc(nom)}</name><trkseg>\n${T.map(p => `<trkpt lat="${p[1].toFixed(6)}" lon="${p[0].toFixed(6)}"></trkpt>`).join('\n')}\n</trkseg></trk>\n</gpx>\n`;
}
export function lireGpx(texte) {
  const lire = sorte =>
    [...String(texte).matchAll(new RegExp(`<(?:\\w+:)?${sorte}\\s([^>]*)>`, 'g'))]
      .map(m => [+(/\blon=["']([^"']+)/.exec(m[1])?.[1] ?? NaN), +(/\blat=["']([^"']+)/.exec(m[1])?.[1] ?? NaN)])
      .filter(([o, a]) => Math.abs(o) <= 180 && Math.abs(a) <= 90);
  const T = lire('trkpt'),
    R = T.length > 1 ? T : lire('rtept');
  if (R.length < 2) throw new Error('Ce fichier ne contient pas de tracé.');
  const nom =
    /<trk>[\s\S]*?<name>([^<]*)<\/name>/
      .exec(texte)?.[1]
      ?.replace(/<!\[CDATA\[|\]\]>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, '’') || '';
  return { nom: nom.trim(), trace: R };
}
export function leLong(L, T, ecart) {
  // les lieux à moins de « ecart » mètres du tracé, dans l'ordre du chemin
  const n = Math.min(3000, Math.max(2, Math.ceil(longueur(T) / Math.max(60, ecart / 3)))),
    P = reechantillonner(T, n),
    G = new Map(),
    pasDeg = Math.max(0.01, ecart / 60000),
    cle = (a, o) => Math.floor(a / pasDeg) + '/' + Math.floor(o / pasDeg);
  for (const p of P) {
    const k = cle(p[1], p[0]);
    G.has(k) ? G.get(k).push(p) : G.set(k, [p]);
  }
  const R = [];
  for (const l of L) {
    let m = null;
    const a = Math.floor(l.la / pasDeg),
      o = Math.floor(l.lo / pasDeg);
    for (let i = -2; i <= 2; i++)
      for (let j = -2; j <= 2; j++)
        for (const p of G.get(a + i + '/' + (o + j)) || []) {
          const d = distance(l.la, l.lo, p[1], p[0]);
          if (d <= ecart && (!m || d < m.detour)) m = { detour: d, le: p[2] };
        }
    if (m) R.push({ ...l, ...m });
  }
  return R.sort((x, y) => x.le - y.le);
}
export function repartir(L, total, n) {
  // au plus n lieux, les mieux documentés de chaque morceau du trajet
  if (L.length <= n) return L;
  const note = x =>
      (x.photo ? 2 : 0) + (x.article ? 2 : 0) + ({ chateau: 2, cascade: 2, fort: 1, pierre: 1, vue: 1, ruine: 1 }[x.famille] || 0),
    C = Array.from({ length: n }, () => null);
  for (const l of L) {
    const i = Math.min(n - 1, Math.floor((l.le / total) * n));
    if (!C[i] || note(l) > note(C[i])) C[i] = l;
  }
  return C.filter(Boolean);
}

// ── carnet ──
export function badges(carnet) {
  // [nom, combien, objectif]
  const V = Object.values(carnet).filter(x => x.statut === 'visite'),
    f = (...k) => V.filter(x => k.includes(x.famille)).length,
    deps = new Set(V.map(x => x.dep).filter(Boolean)).size,
    palier = (n, P) => P.find(p => n < p) || P.at(-1);
  return [
    ['Lieux visités', V.length, [1, 5, 10, 25, 50, 100, 250, 500]],
    ['Départements', deps, [1, 3, 5, 10, 25, 50, 101]],
    ['Châteaux', f('chateau'), [1, 5, 10, 25, 50]],
    ['Églises et abbayes', f('religieux'), [1, 5, 10, 25, 50]],
    ['Ruines et forts', f('ruine', 'fort'), [1, 5, 10, 25]],
    ['Points de vue et cascades', f('vue', 'cascade'), [1, 5, 10, 25]],
    ['Moulins, lavoirs, arbres', f('moulin', 'lavoir', 'arbre'), [1, 5, 10, 25]],
    ['Mégalithes et grottes', f('pierre', 'grotte'), [1, 5, 10]],
    ['Lieux avec tes photos', V.filter(x => x.photos?.length).length, [1, 5, 10, 25, 50]],
  ].map(([nom, n, P]) => ({ nom, n, but: palier(n, P), gagne: P.filter(p => n >= p).length }));
}
export function positionPhoto(tampon) {
  // latitude et longitude écrites dans une photo JPEG, ou null
  const v = new DataView(tampon);
  if (v.byteLength < 12 || v.getUint16(0) !== 0xffd8) return null;
  try {
    for (let i = 2; i < v.byteLength - 10;) {
      if (v.getUint8(i) !== 0xff) return null;
      const m = v.getUint8(i + 1),
        n = v.getUint16(i + 2);
      if (m === 0xda) return null;
      if (m === 0xe1 && v.getUint32(i + 4) === 0x45786966) {
        const t = i + 10,
          le = v.getUint16(t) === 0x4949,
          u16 = o => v.getUint16(t + o, le),
          u32 = o => v.getUint32(t + o, le),
          champs = o => Object.fromEntries(Array.from({ length: u16(o) }, (_, k) => [u16(o + 2 + k * 12), o + 2 + k * 12])),
          gps = champs(u32(4))[0x8825];
        if (gps === undefined) return null;
        const G = champs(u32(gps + 8)),
          angle = k => {
            const o = u32(G[k] + 8),
              f = a => u32(o + a) / (u32(o + a + 4) || 1);
            return f(0) + f(8) / 60 + f(16) / 3600;
          },
          lettre = k => String.fromCharCode(v.getUint8(t + G[k] + 8));
        if (!G[2] || !G[4]) return null;
        const la = angle(2) * (lettre(1) === 'S' ? -1 : 1),
          lo = angle(4) * (lettre(3) === 'W' ? -1 : 1);
        return Number.isFinite(la) && Number.isFinite(lo) && (la || lo) ? { la, lo } : null;
      }
      i += 2 + n;
    }
  } catch {
    /* photo abîmée */
  }
  return null;
}

export function lirePhotosRue(j, la, lo) {
  // les plus proches, une par endroit ; seulement depuis les serveurs connus et sous licence libre
  const L = (j?.features || [])
      .flatMap(f => {
        const image = f.assets?.sd?.href,
          p = f.properties || {},
          [o, a] = f.geometry?.coordinates || [];
        return /^https:\/\/(panoramax\.(openstreetmap|ign)\.fr|panoramax-storage-public-fast\.s3\.gra\.perf\.cloud\.ovh\.net)\//.test(
          image || '',
        ) && /^(CC-BY|etalab|CC0|ODbL)/i.test(p.license || '')
          ? [
              {
                image,
                date: p.datetime
                  ? new Date(p.datetime).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
                  : '',
                auteur: p['geovisio:producer'] || f.providers?.[0]?.name || 'anonyme',
                licence: p.license
                  .replace(/-SA-4\.0|-4\.0/, m => (m.includes('SA') ? '-SA 4.0' : ' 4.0'))
                  .replace('etalab-2.0', 'Licence ouverte'),
                la: a,
                lo: o,
                cap: p['view:azimuth'] || 0,
                distance: distance(la, lo, a, o),
              },
            ]
          : [];
      })
      .sort((a, b) => a.distance - b.distance),
    R = [];
  for (const x of L)
    if (R.length < 8 && !R.some(r => distance(r.la, r.lo, x.la, x.lo) < 15 && Math.abs(((r.cap - x.cap + 540) % 360) - 180) < 60))
      R.push(x);
  return R;
}

// ── événements, occupation du sol, nuit ──
export function evenementsAutour(E, la, lo, km) {
  // E : [nom, date ou année, latitude, longitude, article, sorte]
  return E.map(([nom, date, a, o, article, sorte]) => ({
    nom: majuscule(nom),
    date,
    annee: +date.split('-')[0],
    article,
    sorte,
    la: a,
    lo: o,
    distance: distance(la, lo, a, o),
  }))
    .filter(x => x.distance <= km * 1000)
    .sort((a, b) => a.annee - b.annee);
}
// Couleurs officielles de l'inventaire européen CORINE Land Cover, regroupées en six familles.
export const SOLS = [
  'Villes, routes et zones d’activité',
  'Champs et prés',
  'Vignes et vergers',
  'Forêts',
  'Landes, maquis et rochers',
  'Eau et marais',
];
const PALETTE = [
  ['e6004d,ff0000,cc4df2,cc0000,e6cccc,e6cce6,a600cc,a64d00,ff4dff,ffa6ff,ffe6ff'],
  ['ffffa8,ffff00,e6e600,e6e64d,ffe6a6,ffe64d,e6cc4d,f2cca6'],
  ['e68000,f2a64d,e6a600'],
  ['80ff00,00a600,4dff00'],
  ['ccf24d,a6ff80,a6e64d,a6f200,e6e6e6,cccccc,ccffcc,000000,a6e6cc'],
  ['a6a6ff,4d4dff,ccccff,e6e6ff,a6a6e6,00ccf2,80f2e6,00ffa6,a6ffe6,e6f2ff'],
].flatMap(([t], f) => t.split(',').map(h => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4), 16), f]));
export function familleSol(r, v, b) {
  let m = 200,
    f = -1;
  for (const [R, V, B, F] of PALETTE) {
    const d = (R - r) ** 2 + (V - v) ** 2 + (B - b) ** 2;
    if (d < m) {
      m = d;
      f = F;
    }
  }
  return f;
}
export function occupation(P, dedans) {
  // P : points d'une image (r, v, b, a) ; dedans : 1 si le point est dans la commune. Rend la part de chaque famille.
  const N = [0, 0, 0, 0, 0, 0],
    lus = new Map();
  let total = 0,
    connus = 0;
  for (let i = 0; i < dedans.length; i++)
    if (dedans[i]) {
      total++;
      const k = (P[i * 4] << 16) | (P[i * 4 + 1] << 8) | P[i * 4 + 2];
      if (!P[i * 4 + 3]) continue;
      if (!lus.has(k)) lus.set(k, familleSol(k >> 16, (k >> 8) & 255, k & 255));
      const f = lus.get(k);
      if (f >= 0) {
        N[f]++;
        connus++;
      }
    }
  return total && connus > total * 0.6 ? N.map(n => n / connus) : null;
}
// Lumière des villes dans le ciel, d'après la formule de Walker : elle grandit avec la population et baisse vite avec la distance. 1 = autant de lumière que le ciel naturel. Réglée pour retrouver l'ordre de grandeur des atlas publiés (Paris ≈ 40, Fontainebleau ≈ 3, Lozère < 0,1).
export function lueur(V, la, lo) {
  const kx = 111.2 * Math.cos((la * Math.PI) / 180);
  let s = 0;
  for (const [a, o, p] of V) {
    const d2 = ((a - la) * 111.2) ** 2 + ((o - lo) * kx) ** 2;
    if (d2 < 6400) s += 0.0011 * p * Math.max(d2, 4 + p / 40000) ** -1.25;
  }
  return s;
}
export const motLueur = l =>
  l < 0.1
    ? 'ciel très noir'
    : l < 0.4
      ? 'ciel bien noir'
      : l < 1.5
        ? 'ciel de campagne'
        : l < 8
          ? 'ciel éclairé par les villes'
          : 'ciel de ville';
export function endroitsSombres(V, P, la, lo) {
  // P : points accessibles ; rend au plus un endroit par distance, chacun nettement plus sombre que le précédent
  const pres = V.filter(v => Math.abs(v[0] - la) < 1.3 && Math.abs(v[1] - lo) < 1.8),
    ici = lueur(pres, la, lo),
    R = [];
  let mieux = ici;
  for (const [min, max] of [
    [0, 10],
    [10, 25],
    [25, 45],
  ]) {
    let m = null;
    for (const p of P) {
      if (p.distance < min * 1000 || p.distance >= max * 1000) continue;
      const l = lueur(pres, p.la, p.lo);
      if (!m || l < m.lueur) m = { ...p, lueur: l };
    }
    if (m && m.lueur < mieux * 0.65) {
      R.push(m);
      mieux = m.lueur;
    }
  }
  return { ici, endroits: R };
}

// Texte partagé depuis une autre application (Google Maps, OpenStreetMap, un message…) : { la, lo, nom } si une position s'y trouve, sinon { recherche }.
export function lirePartage(texte) {
  let t = String(texte || '').slice(0, 4000);
  for (let i = 0; i < 2; i++)
    try {
      t = decodeURIComponent(t);
    } catch {
      break;
    }
  const N = '(-?\\d{1,2}\\.\\d+)',
    O = '(-?\\d{1,3}\\.\\d+)',
    bon = m => {
      if (!m) return null;
      const la = +m[1],
        lo = +m[2];
      return Math.abs(la) <= 90 && Math.abs(lo) <= 180 && (la || lo) ? { la, lo } : null;
    };
  const lignes = t
      .split(/\n/)
      .map(l => l.replace(/\b(https?|geo):\S*/g, '').trim())
      .filter(Boolean),
    lieu = t.match(/\/place\/([^/@?\n]+)/)?.[1].replace(/\+/g, ' '),
    entre = t.match(/^geo:[^(\n]*\(([^)\n]+)\)/)?.[1].replace(/\+/g, ' ');
  const nom = (entre || lieu || (lignes[0] && !/^-?\d+\.\d+/.test(lignes[0]) ? lignes[0] : '') || '')
      .replace(/^["«\s]+|["»\s]+$/g, '')
      .slice(0, 80),
    q = t
      .match(/[?&]q=([^&\n(]+)/)?.[1]
      .replace(/\+/g, ' ')
      .trim();
  const p =
    bon(t.match(new RegExp(`!3d${N}!4d${O}`))) ||
    bon(t.match(new RegExp(`[?&](?:q|query|ll|destination)=(?:loc:)?${N},\\s*${O}`))) ||
    bon(t.match(new RegExp(`mlat=${N}&mlon=${O}`))) ||
    bon(t.match(new RegExp(`geo:${N},${O}`))) ||
    bon(t.match(new RegExp(`@${N},${O}`))) ||
    bon(t.match(new RegExp(`#map=[\\d.]+/${N}/${O}`))) ||
    bon(t.match(new RegExp(`(?:^|\\s|/)${N}\\s*,\\s*${O}(?!\\d)`)));
  if (p) return { ...p, nom };
  const recherche = nom || (q && !/^-?\d/.test(q) ? q.slice(0, 80) : '');
  return recherche.length > 2 ? { recherche } : null;
}
export const enFrance = (la, lo) =>
  (la > 41 && la < 51.4 && lo > -5.6 && lo < 9.9) || (la > -22 && la < 18.6 && ((lo > -63.5 && lo < -51) || (lo > 44.5 && lo < 56)));
// Lieux à signaler pendant une balade : ceux du carnet « à voir », puis les plus intéressants autour ; jamais ceux déjà visités.
export function aSignaler(L, carnet, la, lo, km = 25, max = 1200) {
  const R = new Map();
  for (const x of [...Object.values(carnet).filter(x => x.statut === 'avoir'), ...L]) {
    if (
      carnet[x.id]?.statut === 'visite' ||
      R.has(x.id) ||
      (!carnet[x.id] && (interet(x) < 1 || !x.nom)) ||
      !(x.article || x.photo || carnet[x.id] || ['cascade', 'moulin', 'vue', 'grotte', 'chateau', 'ruine', 'musee'].includes(x.famille))
    )
      continue;
    const d = distance(la, lo, x.la, x.lo);
    if (d <= km * 1000)
      R.set(x.id, { id: x.id, nom: x.nom || x.type, la: x.la, lo: x.lo, type: FAMILLES[x.famille]?.[0] || '', famille: x.famille, d });
  }
  return [...R.values()]
    .sort((a, b) => a.d - b.d)
    .slice(0, max)
    .map(({ d, ...x }) => x);
}
