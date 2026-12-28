// Calculs du ciel, sans page ni réseau. A : bibliothèque astronomy-engine ; T : bibliothèque satellite.js (toutes deux dans vendor/).
const MIN = 6e4,
  H = 36e5,
  JOUR = 864e5,
  rad = Math.PI / 180;
export const PLANETES = { Venus: 'Vénus', Jupiter: 'Jupiter', Mars: 'Mars', Saturn: 'Saturne', Mercury: 'Mercure' };
const COTES = ['au nord', 'au nord-est', 'à l’est', 'au sud-est', 'au sud', 'au sud-ouest', 'à l’ouest', 'au nord-ouest'];
export const cote = az => COTES[Math.round((((az % 360) + 360) % 360) / 45) % 8];

export function position(A, corps, quand, obs) {
  // hauteur et direction dans le ciel, en degrés
  const t = A.MakeTime(quand),
    e = A.Equator(A.Body[corps], t, obs, true, true),
    h = A.Horizon(t, obs, e.ra, e.dec, 'normal');
  return { h: h.altitude, az: h.azimuth };
}
// La nuit en cours, ou la prochaine.
export function nuit(A, la, lo, maintenant) {
  const obs = new A.Observer(la, lo, 0),
    jour = position(A, 'Sun', maintenant, obs).h > -0.83,
    S = A.Body.Sun;
  const coucher = A.SearchRiseSet(S, obs, -1, jour ? maintenant : new Date(+maintenant - 17 * H), 1)?.date;
  if (!coucher) return null;
  const lever = A.SearchRiseSet(S, obs, 1, coucher, 1)?.date,
    sombre = d => A.SearchAltitude(S, obs, d, d < 0 ? coucher : new Date((+coucher + +lever) / 2), 1, -6)?.date,
    noir = A.SearchAltitude(S, obs, -1, coucher, 0.7, -18)?.date;
  return { obs, coucher, lever, debut: sombre(-1), fin: sombre(1), noir: noir && noir < lever ? noir : null, jour };
}
export function lune(A, N, quand) {
  const age = A.MoonPhase(quand),
    part = A.Illumination(A.Body.Moon, quand).phase_fraction,
    L = A.Body.Moon;
  const nom =
    age < 7 || age > 353
      ? 'Nouvelle lune'
      : age < 83
        ? 'Premier croissant'
        : age < 97
          ? 'Premier quartier'
          : age < 173
            ? 'Lune gibbeuse croissante'
            : age <= 187
              ? 'Pleine lune'
              : age < 263
                ? 'Lune gibbeuse décroissante'
                : age < 277
                  ? 'Dernier quartier'
                  : 'Dernier croissant';
  const levee = position(A, 'Moon', N.coucher, N.obs).h > 0,
    d = new Date(+N.coucher);
  return {
    age,
    part,
    nom,
    levee,
    lever: levee ? null : A.SearchRiseSet(L, N.obs, 1, d, 1)?.date,
    coucher: A.SearchRiseSet(L, N.obs, -1, d, 1.2)?.date,
  };
}
export function planetes(A, N) {
  const R = [];
  for (const [corps, nom] of Object.entries(PLANETES)) {
    let debut = null,
      fin = null,
      mieux = null;
    const bas = corps === 'Mercury' ? 6 : 10;
    for (let t = +N.debut; t <= +N.fin; t += 10 * MIN) {
      const p = position(A, corps, new Date(t), N.obs);
      if (p.h >= bas) {
        debut ??= t;
        fin = t;
        if (!mieux || p.h > mieux.h) mieux = { ...p, t };
      }
    }
    if (mieux && fin - debut >= 20 * MIN)
      R.push({
        corps,
        nom,
        debut: new Date(debut),
        fin: new Date(fin),
        h: mieux.h,
        az: mieux.az,
        quand: new Date(mieux.t),
        eclat: A.Illumination(A.Body[corps], new Date(mieux.t)).mag,
      });
  }
  return R.sort((a, b) => a.eclat - b.eclat);
}
// Passages visibles : la station au-dessus de l'horizon, éclairée par le soleil, alors qu'il fait nuit au sol.
export function passages(A, T, tle, la, lo, depuis, jours = 5) {
  const sat = T.twoline2satrec(tle.line1, tle.line2),
    moi = { latitude: la * rad, longitude: lo * rad, height: 0 },
    obs = new A.Observer(la, lo, 0),
    R = [];
  let p = null;
  const voir = t => {
    const d = new Date(t),
      g = T.gstime(d),
      e = T.propagate(sat, d).position;
    if (!e) return null;
    const v = T.ecfToLookAngles(moi, T.eciToEcf(e, g)),
      h = v.elevation / rad;
    if (h < 10) return { h, bon: false };
    if (position(A, 'Sun', d, obs).h > -6) return { h, bon: false };
    const s = A.GeoVector(A.Body.Sun, d, true),
      n = Math.hypot(s.x, s.y, s.z),
      k = (e.x * s.x + e.y * s.y + e.z * s.z) / n,
      ecart = Math.sqrt(Math.max(0, e.x ** 2 + e.y ** 2 + e.z ** 2 - k * k));
    return { h, az: v.azimuth / rad, bon: k > 0 || ecart > 6378 };
  };
  for (let t = +depuis, fin = t + jours * JOUR; t < fin;) {
    const v = voir(t);
    if (v?.bon) {
      p ||= { debut: new Date(t), de: v.az, h: 0 };
      if (v.h > p.h) {
        p.h = v.h;
        p.az = v.az;
      }
      p.fin = new Date(t);
      p.vers = v.az;
    } else if (p) {
      if (p.fin - p.debut >= 6e4) R.push(p);
      p = null;
    }
    t += v && v.h > 0 ? 1e4 : v && v.h > -25 ? 3e4 : 2 * MIN;
  }
  return R;
}
// Les étoiles filantes reviennent chaque année : [nom, mois, jour du maximum]
const ESSAIMS = [
  ['Quadrantides', 1, 3],
  ['Lyrides', 4, 22],
  ['Êta aquarides', 5, 6],
  ['Perséides', 8, 12],
  ['Orionides', 10, 21],
  ['Léonides', 11, 17],
  ['Géminides', 12, 14],
  ['Ursides', 12, 22],
];
export function calendrier(A, la, lo, depuis, jours = 400) {
  const obs = new A.Observer(la, lo, 0),
    fin = +depuis + jours * JOUR,
    R = [],
    mettre = (quand, nom, detail, genre) => {
      if (+quand >= +depuis - JOUR / 2 && +quand < fin) R.push({ quand: new Date(quand), nom, detail, genre });
    };
  for (let t = depuis; ;) {
    const p = A.SearchMoonPhase(180, t, 40)?.date;
    if (!p || +p > fin) break;
    mettre(p, 'Pleine lune', '', 'lune');
    t = new Date(+p + 20 * JOUR);
  }
  for (const an of [depuis.getUTCFullYear(), depuis.getUTCFullYear() + 1]) {
    for (const [nom, m, j] of ESSAIMS) {
      const d = new Date(Date.UTC(an, m - 1, j, 23)),
        l = A.Illumination(A.Body.Moon, d).phase_fraction;
      mettre(
        d,
        'Étoiles filantes : ' + nom,
        l < 0.35 ? 'peu de lune, bonnes conditions' : l < 0.7 ? 'lune un peu gênante' : 'lune gênante',
        'filantes',
      );
    }
    const s = A.Seasons(an);
    for (const [k, nom] of [
      ['mar_equinox', 'Printemps'],
      ['jun_solstice', 'Été, jour le plus long'],
      ['sep_equinox', 'Automne'],
      ['dec_solstice', 'Hiver, jour le plus court'],
    ])
      mettre(s[k].date, nom, '', 'saison');
  }
  for (let e = A.SearchLunarEclipse(depuis); +e.peak.date < fin; e = A.NextLunarEclipse(e.peak))
    if (e.kind !== 'penumbral' && position(A, 'Moon', e.peak.date, obs).h > 2)
      mettre(
        e.peak.date,
        e.kind === 'total' ? 'Éclipse totale de lune' : 'Éclipse partielle de lune',
        'visible à l’œil nu, sans danger',
        'eclipse',
      );
  for (
    let e = A.SearchLocalSolarEclipse(depuis, obs), n = 0;
    n < 4 && +e.peak.time.date < fin;
    e = A.NextLocalSolarEclipse(e.peak.time, obs), n++
  )
    if (e.peak.altitude > 1)
      mettre(
        e.peak.time.date,
        e.kind === 'total' ? 'Éclipse totale de soleil' : 'Éclipse de soleil',
        `soleil caché à ${Math.round(e.obscuration * 100)} % ici ; jamais sans lunettes spéciales`,
        'eclipse',
      );
  return R.sort((a, b) => a.quand - b.quand);
}
// Note du soir : les nuages comptent d'abord, puis la lune. null si la météo ne couvre pas cette nuit.
export function noteDuSoir(series, N, L) {
  const de = Math.max(+N.debut, 0),
    a = Math.min(+N.fin, de + 5 * H),
    X = (series || []).filter(t => {
      const q = +new Date(t.time);
      return q >= de - H && q <= a;
    }),
    n = X.map(t => t.data?.instant?.details?.cloud_area_fraction).filter(Number.isFinite);
  if (!n.length) return null;
  const nuages = Math.round(n.reduce((x, y) => x + y, 0) / n.length),
    pluie = X.some(t => (t.data.next_1_hours || t.data.next_6_hours)?.details?.precipitation_amount > 0.1);
  const mot = pluie
    ? 'Pluie annoncée : pas ce soir'
    : nuages < 25
      ? 'Beau ciel ce soir'
      : nuages < 60
        ? 'Des éclaircies ce soir'
        : 'Trop de nuages ce soir';
  return { nuages, pluie, mot, bon: !pluie && nuages < 60, lune: L.part > 0.6 && nuages < 60 };
}
// Coordonnées du ciel → repère du lieu : x est, y nord, z haut.
export function versLieu(ra, dec, siderale, la) {
  // degrés ; siderale en heures, déjà corrigée de la longitude
  const h = (siderale * 15 - ra) * rad,
    d = dec * rad,
    p = la * rad;
  return [
    -Math.cos(d) * Math.sin(h),
    Math.sin(d) * Math.cos(p) - Math.cos(d) * Math.sin(p) * Math.cos(h),
    Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(h),
  ];
}
export function reperes(alpha, beta, gamma) {
  // téléphone tenu : droite, haut et avant de l'écran dans le repère du lieu
  const a = alpha * rad,
    b = beta * rad,
    g = gamma * rad,
    [ca, sa, cb, sb, cg, sg] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(g), Math.sin(g)];
  return {
    d: [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg],
    h: [-sa * cb, ca * cb, sb],
    a: [-(ca * sg + sa * sb * cg), -(sa * sg - ca * sb * cg), -cb * cg],
  };
}
