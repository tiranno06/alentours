// Calculs des sorties : événements du week-end, randonnées balisées, programme de deux jours, guidage, horaires, risques. Fonctions pures.
import { distance, interet, longueur, majuscule } from './calculs.js';

// ── le week-end qui vient (ou celui qui a commencé), à l'heure de Paris ──
const jourParis = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris' }),
  plus = (j, n) => new Date(Date.parse(j + 'T12:00:00Z') + n * 864e5).toISOString().slice(0, 10);
export function weekEnd(maintenant) {
  const j = jourParis.format(maintenant),
    n = new Date(j + 'T12:00:00Z').getUTCDay(),
    samedi = plus(j, n === 0 ? -1 : 6 - n);
  return { samedi, dimanche: plus(samedi, 1), commence: n === 0 || n === 6 };
}

// ── événements (OpenAgenda) : seulement ceux qui ont vraiment lieu entre les deux jours ──
export function lireSorties(j, la, lo, du, au, maintenant) {
  const debut = Math.max(+maintenant, Date.parse(du + 'T00:00:00+01:00')),
    fin = Date.parse(au + 'T23:59:59+01:00'),
    vus = new Set();
  return (j?.results || [])
    .flatMap(x => {
      let T;
      try {
        T = JSON.parse(x.timings || '[]');
      } catch {
        return [];
      }
      const p = x.location_coordinates;
      if (!x.title_fr || !Number.isFinite(p?.lat)) return [];
      let etat, mode;
      try {
        etat = JSON.parse(x.status || '{}').id;
        mode = JSON.parse(x.attendancemode || '{}').id;
      } catch {
        /* sans précision : programmé, sur place */
      }
      if (etat > 4 || mode === 2) return []; // reporté, complet ou annulé ; ou en ligne
      const H = T.map(t => [Date.parse(t.begin), Date.parse(t.end)])
        .filter(([a, b]) => a <= fin && b >= debut)
        .sort((a, b) => a[0] - b[0]);
      if (!H.length) return [];
      const cle = (x.title_fr + x.location_name).toLowerCase();
      if (vus.has(cle)) return [];
      vus.add(cle);
      return [
        {
          nom: majuscule(x.title_fr.trim()),
          quand: new Date(H[0][0]),
          longue: T.length > 12,
          dates: x.daterange_fr || '',
          lieu: x.location_name || '',
          ville: x.location_city || '',
          prix: String(x.conditions_fr || '').slice(0, 90),
          gratuit: /gratuit|entrée libre|accès libre/i.test(x.conditions_fr || ''),
          url: /^https:\/\/openagenda\.com\//.test(x.canonicalurl) ? x.canonicalurl : '',
          la: p.lat,
          lo: p.lon,
          distance: distance(la, lo, p.lat, p.lon),
        },
      ];
    })
    .sort((a, b) => a.longue - b.longue || a.quand - b.quand || a.distance - b.distance);
}

// ── randonnées balisées (IGN) ──
export function lireRandos(j) {
  const K = new Map();
  for (const f of j?.features || []) {
    const p = f.properties || {},
      nom = String(p.toponyme || '').trim();
    if (!nom) continue;
    const k = nom.toLowerCase();
    if (!K.has(k))
      K.set(k, { nom: majuscule(nom), sorte: p.nature_detaillee || '', velo: /cyclable|vélo|VTT/i.test(p.nature || ''), ids: [] });
    K.get(k).ids.push(p.cleabs);
  }
  return [...K.values()].sort((a, b) => a.nom.localeCompare(b.nom, 'fr', { numeric: true }));
}
// Recolle des morceaux de chemin donnés en désordre : on part du morceau le plus proche, puis on prend à chaque fois celui qui touche le bout.
export function assembler(morceaux, la, lo, trou = 60) {
  const R = morceaux.filter(m => m.length > 1).map(m => m.map(p => [p[0], p[1]]));
  if (!R.length) return [];
  const d = (p, q) => distance(p[1], p[0], q[1], q[0]),
    prendre = i => R.splice(i, 1)[0],
    ici = [lo, la];
  let k = 0,
    mieux = Infinity;
  R.forEach((m, i) => {
    for (const p of m) {
      const x = d(p, ici);
      if (x < mieux) {
        mieux = x;
        k = i;
      }
    }
  });
  let T = prendre(k);
  for (;;) {
    let c = null;
    R.forEach((m, i) => {
      for (const [bout, p] of [
        [0, T[0]],
        [1, T.at(-1)],
      ])
        for (const [sens, q] of [
          [0, m[0]],
          [1, m.at(-1)],
        ]) {
          const x = d(p, q);
          if (x <= trou && (!c || x < c.x)) c = { x, i, bout, sens };
        }
    });
    if (!c) break;
    const m = prendre(c.i);
    if (c.bout) T = T.concat(c.sens ? m.reverse() : m);
    else T = (c.sens ? m : m.reverse()).concat(T);
  }
  return T;
}
export function garderAutour(T, la, lo, metres) {
  // d'un très long chemin (GR), ne garde que le passage du coin
  const I = T.map((p, i) => (distance(la, lo, p[1], p[0]) <= metres ? i : -1)).filter(i => i >= 0);
  if (!I.length) return T;
  let a = I[0],
    b = I[0],
    debut = a;
  for (let i = 1; i <= I.length; i++)
    if (i === I.length || I[i] - I[i - 1] > 30) {
      if (I[i - 1] - debut > b - a) {
        a = debut;
        b = I[i - 1];
      }
      debut = I[i];
    }
  return b > a ? T.slice(a, b + 1) : T;
}

// ── deux jours tout prêts : de beaux lieux variés, un côté le samedi, l'autre le dimanche ──
export function programme(L, la, lo, n = 6) {
  const P = L.filter(x => x.nom && interet(x) >= 3 && !/sublacustre|sous-marin|submerg|épave/i.test(x.nom)),
    choisis = [],
    cap = x => Math.atan2((x.lo - lo) * Math.cos((la * Math.PI) / 180), x.la - la);
  while (choisis.length < n && P.length) {
    let k = 0,
      max = -Infinity;
    P.forEach((x, i) => {
      const memes = choisis.filter(y => y.famille === x.famille).length,
        colle = choisis.some(y => distance(x.la, x.lo, y.la, y.lo) < 150),
        v = interet(x) - memes * 1.6 - x.distance / 14000 - (colle ? 3 : 0);
      if (v > max) {
        max = v;
        k = i;
      }
    });
    choisis.push(P.splice(k, 1)[0]);
  }
  const tri = choisis.sort((a, b) => cap(a) - cap(b)),
    m = Math.ceil(tri.length / 2);
  let tour = 0,
    court = Infinity; // le partage qui fait rouler le moins
  const ordonner = J => {
      const R = [],
        X = [...J];
      let p = { la, lo };
      while (X.length) {
        X.sort((a, b) => distance(p.la, p.lo, a.la, a.lo) - distance(p.la, p.lo, b.la, b.lo));
        p = X.shift();
        R.push(p);
      }
      return R;
    },
    route = J =>
      J.reduce((s, x, i) => s + distance(x.la, x.lo, (J[i - 1] || { la }).la, i ? J[i - 1].lo : lo), 0) +
      (J.length ? distance(la, lo, J.at(-1).la, J.at(-1).lo) : 0);
  const partage = i => {
    const T = [...tri.slice(i), ...tri.slice(0, i)];
    return [ordonner(T.slice(0, m)), ordonner(T.slice(m))];
  };
  for (let i = 0; i < tri.length; i++) {
    const [a, b] = partage(i),
      r = route(a) + route(b);
    if (r < court) {
      court = r;
      tour = i;
    }
  }
  return tri.length ? partage(tour) : [[], []];
}

// ── guidage : où en est-on sur le tracé ? ──
export function surTrace(T, la, lo, depart = 0) {
  // depart : mètres déjà faits, pour ne pas confondre l'aller et le retour d'une boucle
  const kx = 111320 * Math.cos((la * Math.PI) / 180),
    ky = 111320,
    total = longueur(T);
  let fait = 0,
    r = null;
  for (let i = 1; i < T.length; i++) {
    const ax = (T[i - 1][0] - lo) * kx,
      ay = (T[i - 1][1] - la) * ky,
      bx = (T[i][0] - lo) * kx,
      by = (T[i][1] - la) * ky,
      l2 = (bx - ax) ** 2 + (by - ay) ** 2,
      u = l2 ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / l2)) : 0,
      x = ax + u * (bx - ax),
      y = ay + u * (by - ay),
      l = Math.sqrt(l2),
      ecart = Math.hypot(x, y),
      f = fait + u * l;
    const note = ecart + (f < depart - 80 ? 200 : 0) + Math.max(0, f - depart - 400) / 20;
    if (!r || note < r.note) r = { note, ecart, fait: f, i, cap: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360 };
    fait += l;
  }
  return r ? { ecart: r.ecart, fait: r.fait, reste: Math.max(0, total - r.fait), i: r.i, retour: r.cap } : null;
}
export function prochainVirage(T, fait) {
  // le prochain vrai changement de direction : { dans, cote }
  let d = 0;
  const cap = (p, q) => (Math.atan2((q[0] - p[0]) * Math.cos((p[1] * Math.PI) / 180), q[1] - p[1]) * 180) / Math.PI,
    avant = (m, s) => {
      let l = 0;
      for (let k = m; k > 0 && k < T.length - 1; k += s) {
        l += distance(T[k][1], T[k][0], T[k + s][1], T[k + s][0]);
        if (l > 25) return T[k + s];
      }
      return T[s > 0 ? T.length - 1 : 0];
    };
  for (let i = 1; i < T.length - 1; i++) {
    d += distance(T[i - 1][1], T[i - 1][0], T[i][1], T[i][0]);
    if (d < fait + 12) continue;
    const a = ((cap(T[i], avant(i, 1)) - cap(avant(i, -1), T[i]) + 540) % 360) - 180;
    if (Math.abs(a) > 42) return { dans: d - fait, cote: Math.abs(a) > 150 ? 'demi-tour' : a > 0 ? 'à droite' : 'à gauche' };
  }
  return null;
}
export function ajouterPosition(P, p) {
  // enregistrement d'une marche : [lon, lat, heure] ; les positions floues et le tremblement sur place sont écartés
  if (!(p.precision <= 35)) return false;
  const z = P.at(-1);
  if (z) {
    const d = distance(z[1], z[0], p.la, p.lo),
      s = (p.quand - z[2]) / 1000;
    if (s <= 0 || d < Math.max(6, p.precision / 3)) return false;
    if (d / s > 60) {
      if (P.length > 1) return false;
      P.length = 0;
    }
  } // un bond impossible : position fausse ; si c'était la toute première, on repart de la nouvelle
  P.push([+p.lo.toFixed(6), +p.la.toFixed(6), p.quand]);
  return true;
}

// ── horaires écrits à la façon d'OpenStreetMap : « Mo-Fr 10:00-18:00; Tu off » ──
export function horairesFr(s) {
  if (!s) return '';
  if (/^24\/7$/.test(s.trim())) return 'ouvert jour et nuit';
  const M = {
    Mo: 'lun.',
    Tu: 'mar.',
    We: 'mer.',
    Th: 'jeu.',
    Fr: 'ven.',
    Sa: 'sam.',
    Su: 'dim.',
    PH: 'jours fériés',
    SH: 'vacances scolaires',
    Jan: 'janv.',
    Feb: 'févr.',
    Mar: 'mars',
    Apr: 'avril',
    May: 'mai',
    Jun: 'juin',
    Jul: 'juil.',
    Aug: 'août',
    Sep: 'sept.',
    Oct: 'oct.',
    Nov: 'nov.',
    Dec: 'déc.',
    off: 'fermé',
    closed: 'fermé',
    easter: 'Pâques',
    sunrise: 'lever du soleil',
    sunset: 'coucher du soleil',
  };
  return s
    .replace(/"[^"]*"/g, '')
    .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d\d?)(?![\d:])/g, (_, m, j) => `${+j === 1 ? '1er' : +j} ${m}`)
    .replace(
      /\b(Mo|Tu|We|Th|Fr|Sa|Su|PH|SH|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|off|closed|easter|sunrise|sunset)\b/g,
      m => M[m],
    )
    .replace(/(\d\d?):(\d\d)/g, (_, h, m) => `${+h}\u00a0h${m === '00' ? '' : '\u00a0' + m}`)
    .replace(/([.\p{L}\d])\s*-\s*(?=[\p{L}\d])/gu, '$1 à ')
    .replace(/\|\|/g, ';')
    .replace(/\s*;\s*/g, ' ; ')
    .replace(/,(?=\S)/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

// ── risques officiels (Géorisques) ──
export function lireRisques({ liste, seisme, radon, argile, arretes }) {
  const codes = new Set((liste?.data?.[0]?.risques_detail || []).map(r => String(r.num_risque))),
    a = p => [...codes].some(c => c.startsWith(p)),
    R = [];
  const N = (nom, detail, fort) => R.push({ nom, detail, fort: !!fort });
  if (a('11'))
    N(
      'Inondation',
      [
        codes.has('113') && 'crue de torrent',
        codes.has('112') && 'crue lente',
        codes.has('114') && 'ruissellement et coulées de boue',
        codes.has('116') && 'remontée de nappe',
        codes.has('117') && 'submersion par la mer',
      ]
        .filter(Boolean)
        .join(', '),
      1,
    );
  if (a('12'))
    N(
      'Mouvement de terrain',
      [
        (codes.has('121') || codes.has('122')) && 'affaissement',
        codes.has('126') && 'recul de la côte',
        codes.has('123') && 'chutes de pierres',
        codes.has('124') && 'glissement',
        codes.has('127') && 'tassement',
      ]
        .filter(Boolean)
        .join(', '),
      1,
    );
  if (a('16')) N('Feu de forêt', '', 1);
  if (a('14')) N('Avalanche', '', 1);
  if (a('17')) N('Phénomènes liés au climat', 'tempête, cyclone ou neige');
  if (a('15')) N('Volcan', '', 1);
  if (a('3')) N('Anciennes mines', '', 1);
  if (a('211') || a('212') || a('213') || codes.has('21')) N('Industrie', 'une usine à risque à proximité');
  if (a('22')) N('Nucléaire', 'commune proche d’une centrale');
  if (a('23')) N('Rupture de barrage', '');
  if (a('24')) N('Transport de matières dangereuses', 'par la route, le rail ou des conduites');
  const z = seisme?.data?.[0];
  if (z) {
    const [n, mot] = String(z.zone_sismicite || '').split(' - ');
    if (mot) N('Séisme', `zone ${n} sur 5, ${mot.toLowerCase()}`, +z.code_zone >= 4);
  }
  const cl = Math.max(0, ...(radon?.data || []).map(r => +r.classe_potentiel || 0));
  if (cl)
    N(
      'Radon, gaz naturel du sol',
      ['', 'potentiel faible', 'potentiel faible, plus élevé par endroits', 'potentiel élevé : aère bien les pièces du bas'][cl] || '',
      cl === 3,
    );
  if (argile?.exposition)
    N(
      'Argile sous les maisons, ici même',
      argile.exposition
        .toLowerCase()
        .replace(/^exposition /, 'risque de fissures ')
        .replace('fissures nulle', 'fissures nul')
        .replace('fissures moyenne', 'fissures moyen'),
      /forte/i.test(argile.exposition),
    );
  const D = (arretes?.data || [])
    .map(x => ({ quoi: String(x.libelle_risque_jo || ''), annee: +String(x.date_debut_evt || '').slice(-4) }))
    .filter(x => x.annee);
  return { risques: R, catastrophes: arretes?.results || 0, derniere: D.sort((a, b) => b.annee - a.annee)[0] || null };
}
