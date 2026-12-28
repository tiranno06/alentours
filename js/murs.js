// Murs droits : les hauteurs mesurées font une pente entre le toit et la rue ; le contour officiel du bâtiment dit où est le mur.
// B : liste de bâtiments (anneaux de points [x, z]) ; H : hauteurs du carré (n × n, de côté t, centré en x, z), modifiées sur place ; hp : hauteurs du carré parent. Tout en kilomètres.
export function murs(B, H, hp, n, x, z, t) {
  const q = t / (n - 1),
    x0 = x - t / 2,
    z0 = z - t / 2,
    qui = new Int32Array(n * n),
    garde = [];
  B.forEach((anneaux, b) => {
    let bas = Infinity,
      haut = -Infinity,
      g = Infinity,
      d = -Infinity;
    for (const [px, pz] of anneaux[0]) {
      bas = Math.min(bas, pz);
      haut = Math.max(haut, pz);
      g = Math.min(g, px);
      d = Math.max(d, px);
    }
    if (d < x0 || g > x0 + t || haut < z0 || bas > z0 + t) return;
    garde.push(b);
    for (let j = Math.max(0, Math.ceil((bas - z0) / q)); j <= Math.min(n - 1, Math.floor((haut - z0) / q)); j++) {
      // remplissage ligne par ligne
      const l = z0 + j * q,
        C = [];
      for (const a of anneaux)
        for (let i = 1; i < a.length; i++) {
          const [ax, az] = a[i - 1],
            [bx, bz] = a[i];
          if (az > l !== bz > l) C.push(ax + ((l - az) / (bz - az)) * (bx - ax));
        }
      C.sort((u, v) => u - v);
      for (let c = 0; c + 1 < C.length; c += 2)
        for (let i = Math.max(0, Math.ceil((C[c] - x0) / q)); i <= Math.min(n - 1, Math.floor((C[c + 1] - x0) / q)); i++)
          qui[j * n + i] = b + 1;
    }
  });
  // Au pied du mur, la hauteur du sol voisin ; au bord du toit, celle du toit. Portée : environ 3 m dans la rue (le contour officiel est parfois décalé), 1,5 m sur le toit.
  const portee = Math.max(1, Math.min(7, Math.round(0.003 / q))),
    touche = new Uint8Array(n * n),
    croix = [1, -1, n, -n],
    autour = [...croix, n + 1, n - 1, 1 - n, -1 - n];
  const chaque = f => {
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) f(j * n + i);
  };
  for (let tour = 0; tour < portee; tour++) {
    const A = H.slice(),
      T = touche.slice();
    chaque(k => {
      if ((qui[k] && tour >= portee / 2) || !croix.some(v => qui[k + v] !== qui[k] || (T[k + v] && qui[k + v] === qui[k]))) return;
      let h = A[k];
      for (const v of croix) if (qui[k + v] === qui[k]) h = qui[k] ? Math.max(h, A[k + v]) : Math.min(h, A[k + v]);
      H[k] = h;
      touche[k] = 1;
    });
  }
  // Le toit déborde d'un point au-dessus du mur ; dessous, une copie du sol va jusque derrière le mur : ni trou ni pente.
  const sol = H.slice(),
    couvert = new Uint8Array(n * n);
  for (let k = 0; k < n * n; k++)
    if (qui[k]) {
      couvert[k] = 1;
      sol[k] = Infinity;
    }
  for (let tour = 0; tour < 2; tour++) {
    const A = sol.slice();
    chaque(k => {
      if (A[k] === Infinity) for (const v of autour) sol[k] = Math.min(sol[k], A[k + v]);
    });
  }
  chaque(k => {
    if (!qui[k]) {
      let h = -Infinity;
      for (const v of autour) if (qui[k + v]) h = Math.max(h, H[k + v]);
      if (h > sol[k] + 0.0012) {
        couvert[k] = 1;
        H[k] = h;
      }
    }
  });
  const P = [],
    NO = [],
    UV = [],
    HP = [],
    mur = [],
    I = [],
    copies = new Map(),
    debut = n * n;
  const copie = k => {
    if (!couvert[k]) return k;
    if (!copies.has(k)) {
      copies.set(k, debut + mur.length);
      const i = k % n,
        j = (k - i) / n;
      P.push(x0 + i * q, sol[k] === Infinity ? H[k] : sol[k], z0 + j * q);
      NO.push(0, 1, 0);
      UV.push(i / (n - 1), 1 - j / (n - 1));
      HP.push(hp[k]);
      mur.push(0);
    }
    return copies.get(k);
  };
  const triangle = (a, b, c) => {
    const s = couvert[a] + couvert[b] + couvert[c];
    if (s === 0 || s === 3) I.push(a, b, c);
    if (s && (!qui[a] || !qui[b] || !qui[c])) I.push(copie(a), copie(b), copie(c));
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i,
        b = a + n;
      triangle(a, b, a + 1);
      triangle(b, b + 1, a + 1);
    }

  const lire = (px, pz) => {
      const i = Math.round((px - x0) / q),
        j = Math.round((pz - z0) / q);
      return i < 0 || j < 0 || i >= n || j >= n ? null : j * n + i;
    },
    dessous = k => (qui[k] ? H[k] : sol[k]);
  const dedans = q * 0.9 + 0.0002,
    maille = Math.max(0.002, q * 1.5);
  for (const b of garde) {
    const A = B[b][0];
    let cx = 0,
      cz = 0;
    for (const p of A) {
      cx += p[0] / A.length;
      cz += p[1] / A.length;
    }
    const uv = [Math.max(0, Math.min(1, (cx - x0) / t)), 1 - Math.max(0, Math.min(1, (cz - z0) / t))];
    for (const a of B[b]) {
      let aire = 0;
      for (let i = 1; i < a.length; i++) aire += a[i - 1][0] * a[i][1] - a[i][0] * a[i - 1][1];
      const s = (aire > 0 ? 1 : -1) * (a === A ? 1 : -1); // de quel côté est la rue
      for (let i = 1; i < a.length; i++) {
        const [ax, az] = a[i - 1],
          [bx, bz] = a[i],
          l = Math.hypot(bx - ax, bz - az);
        if (l < 1e-5) continue;
        const nx = ((bz - az) / l) * s,
          nz = (-(bx - ax) / l) * s,
          m = Math.max(1, Math.ceil(l / maille)),
          C = [];
        for (let c = 0; c <= m; c++) {
          // hauteurs du toit et de la rue de part et d'autre
          const e = Math.min(0.0005 / l, 0.5),
            u = Math.max(e, Math.min(1 - e, c / m)),
            px = ax + (bx - ax) * u,
            pz = az + (bz - az) * u,
            T = lire(px - nx * dedans, pz - nz * dedans),
            R = lire(px + nx * dedans, pz + nz * dedans);
          C.push(T === null || R === null ? null : [ax + ((bx - ax) * c) / m, az + ((bz - az) * c) / m, H[T], dessous(R), hp[R]]);
        }
        for (let c = 0; c < m; c++) {
          const e = C[c],
            f = C[c + 1];
          if (!e || !f || Math.max(e[2] - e[3], f[2] - f[3]) < 0.0012) continue;
          const d = debut + mur.length;
          for (const [g, w] of [
            [e, 0],
            [e, 1],
            [f, 0],
            [f, 1],
          ]) {
            P.push(g[0], w ? Math.max(g[2], g[3]) : g[3] - 0.0005, g[1]);
            NO.push(nx, 0, nz);
            UV.push(...uv);
            HP.push(g[4]);
            mur.push(2 + w);
          }
          if (s > 0) I.push(d, d + 1, d + 2, d + 2, d + 1, d + 3);
          else I.push(d, d + 2, d + 1, d + 2, d + 3, d + 1);
        }
      }
    }
  }
  return { nb: mur.length, P, NO, UV, hp: HP, mur, I, couvert };
}
