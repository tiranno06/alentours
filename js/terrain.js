// Calculs de forme : le relief d'un carré, l'horizon, les surfaces. Sans page ni réseau ; tourne aussi dans ouvrier.js.
import { murs } from './murs.js';
const mel = (a, b, k) => a + (b - a) * k,
  pas = (a, b, x) => {
    x = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
export function hauteurDans(D, x, z) {
  if (!D) return null;
  const n = D.n,
    i = ((x - D.x) / D.t + 0.5) * (n - 1),
    j = ((z - D.z) / D.t + 0.5) * (n - 1);
  if (!(i >= 0 && j >= 0 && i <= n - 1 && j <= n - 1)) return null;
  const a = Math.min(n - 2, i | 0),
    b = Math.min(n - 2, j | 0),
    u = i - a,
    v = j - b,
    H = D.H;
  return mel(mel(H[b * n + a], H[b * n + a + 1], u), mel(H[(b + 1) * n + a], H[(b + 1) * n + a + 1], u), v);
}

// V : altitudes en mètres (n × n, NaN si inconnues) ; t : côté en km ; base : altitude du point 0. Rend de quoi dessiner le carré.
export function former({ V, n, x, z, t, base, parent, bati }) {
  const q = t / (n - 1),
    H = new Float32Array(n * n),
    hpS = new Float32Array(n * n),
    bord = parent ? 0.06 : 0.14;
  let bas = Infinity;
  for (const v of V) if (v < bas) bas = v;
  const plancher = (bas - base) / 1000;
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      const u = i / (n - 1),
        v = j / (n - 1);
      hpS[k] = parent ? (hauteurDans(parent, x - t / 2 + i * q, z - t / 2 + j * q) ?? plancher) : plancher;
      H[k] = Number.isNaN(V[k]) ? hpS[k] : mel(hpS[k], (V[k] - base) / 1000, pas(0, bord, Math.min(u, 1 - u, v, 1 - v)));
    }
  const M = bati?.length ? murs(bati, H, hpS, n, x, z, t) : null,
    total = n * n + (M?.nb || 0),
    P = new Float32Array(total * 3),
    NO = new Float32Array(total * 3),
    UV = new Float32Array(total * 2),
    hp = new Float32Array(total),
    mur = new Float32Array(total);
  hp.set(hpS);
  for (let j = 0, k = 0; j < n; j++)
    for (let i = 0; i < n; i++, k++) {
      const v = (oui, m) => H[oui && (!M || M.couvert[m] === M.couvert[k]) ? m : k],
        a = v(i, k - 1) - v(i < n - 1, k + 1),
        b = v(j, k - n) - v(j < n - 1, k + n),
        /* pas de mélange entre toit et rue */ l = Math.hypot(a, 2 * q, b);
      NO[k * 3] = a / l;
      NO[k * 3 + 1] = (2 * q) / l;
      NO[k * 3 + 2] = b / l;
      P[k * 3] = x - t / 2 + i * q;
      P[k * 3 + 1] = H[k];
      P[k * 3 + 2] = z - t / 2 + j * q;
      UV[k * 2] = i / (n - 1);
      UV[k * 2 + 1] = 1 - j / (n - 1);
    }
  if (M) {
    const d = n * n;
    P.set(M.P, d * 3);
    NO.set(M.NO, d * 3);
    UV.set(M.UV, d * 2);
    hp.set(M.hp, d);
    mur.set(M.mur, d);
    mur.set(M.couvert);
  }
  return { H, plancher, P, NO, UV, hp, mur, I: M ? new Uint32Array(M.I) : null };
}

export function dansPolygone(x, z, anneaux) {
  let dedans = false;
  for (const a of anneaux)
    for (let i = 1; i < a.length; i++) {
      const [ax, az] = a[i - 1],
        [bx, bz] = a[i];
      if (az > z !== bz > z && x < ax + ((z - az) / (bz - az)) * (bx - ax)) dedans = !dedans;
    }
  return dedans;
}
export function mesures(P) {
  // P : points [x, y, z] en km
  let sol = 0,
    reel = 0,
    aire = 0,
    montee = 0;
  P.forEach((p, i) => {
    const q = P[(i + 1) % P.length];
    aire += p[0] * q[2] - q[0] * p[2];
    if (i < P.length - 1) {
      const h = Math.hypot(q[0] - p[0], q[2] - p[2]);
      sol += h;
      reel += Math.hypot(h, q[1] - p[1]);
    }
  });
  montee = P.length > 1 ? P.at(-1)[1] - P[0][1] : 0;
  return {
    distance: sol * 1000,
    reelle: reel * 1000,
    denivele: montee * 1000,
    pente: sol ? (montee / sol) * 100 : 0,
    surface: P.length > 2 ? (Math.abs(aire) / 2) * 1e6 : 0,
  };
}
// Ce que l'on voit à la ronde. grilles : du plus près au plus loin, { V (altitudes en m), n, t (côté en km) }, toutes centrées sur l'œil ; oeil : altitude de l'œil.
// La Terre est ronde : à 30 km, un sommet perd environ 60 m (l'air courbe un peu la lumière, d'où le 0,87).
const chute = r => ((r * r) / 12742) * 0.87 * 1000; // r en km, résultat en m
export function horizon(grilles, oeil, parts = 720) {
  const angle = new Float32Array(parts).fill(-90),
    loin = new Float32Array(parts),
    G = grilles.map(g => ({ H: g.V, n: g.n, x: 0, z: 0, t: g.t })),
    max = (G.at(-1).t / 2) * 0.98;
  for (let k = 0; k < parts; k++) {
    const a = (k / parts) * 2 * Math.PI,
      sx = Math.sin(a),
      sz = -Math.cos(a);
    for (let r = 0.03; r < max; r += Math.max(0.008, r * 0.008)) {
      let h = null;
      for (const g of G)
        if (r < (g.t / 2) * 0.97) {
          h = hauteurDans(g, sx * r, sz * r);
          break;
        }
      if (h === null || Number.isNaN(h)) continue;
      const e = (Math.atan((h - chute(r) - oeil) / (r * 1000)) * 180) / Math.PI;
      if (e > angle[k]) {
        angle[k] = e;
        loin[k] = r;
      }
    }
  }
  return { angle, loin };
}
export function sommetsVus(sommets, grilles, oeil) {
  // sommets : { nom, x, z (km), importance }
  const G = grilles.map(g => ({ H: g.V, n: g.n, x: 0, z: 0, t: g.t })),
    lire = (x, z) => {
      const r = Math.max(Math.abs(x), Math.abs(z));
      for (const g of G) if (r < (g.t / 2) * 0.97) return hauteurDans(g, x, z);
      return null;
    },
    haut = G.at(-1);
  return sommets
    .flatMap(s => {
      const r = Math.hypot(s.x, s.z);
      if (r < 0.4) return [];
      let h = -Infinity;
      const q = haut.t / (haut.n - 1);
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) h = Math.max(h, hauteurDans(haut, s.x + i * q, s.z + j * q) ?? -Infinity);
      if (!Number.isFinite(h)) return [];
      const e = (h - chute(r) - oeil) / (r * 1000);
      for (let u = 0.03; u < r - Math.max(0.25, r * 0.02); u += Math.max(0.01, u * 0.01)) {
        const g = lire((s.x / r) * u, (s.z / r) * u);
        if (g !== null && (g - chute(u) - oeil) / (u * 1000) > e + 0.0002) return [];
      }
      return [
        {
          ...s,
          altitude: Math.round(h),
          distance: r,
          angle: (Math.atan(e) * 180) / Math.PI,
          cap: ((Math.atan2(s.x, -s.z) * 180) / Math.PI + 360) % 360,
        },
      ];
    })
    .sort((a, b) => a.importance - b.importance || b.altitude / b.distance ** 0.5 - a.altitude / a.distance ** 0.5);
}
