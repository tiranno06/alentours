// « Reconnaître le ciel » : le téléphone sert de fenêtre sur les étoiles. Sans capteur, on déplace le ciel du doigt.
import * as A from '../vendor/astronomie/astronomie.js';
import { versLieu, reperes, position, PLANETES, cote } from './astre.js';
const D = document.getElementById('viseur'),
  toile = D.querySelector('canvas'),
  mot = D.querySelector('p'),
  g = toile.getContext('2d'),
  rad = Math.PI / 180;
let ciel = null,
  ici = null,
  marche = false,
  capteur = false,
  vue = { az: 180, h: 35 },
  R = null,
  cibleR = null,
  E = [],
  calcule = 0,
  doigt = null,
  ecart = 65;
const scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  unite = v => {
    const n = Math.hypot(...v) || 1;
    return v.map(x => x / n);
  },
  croix = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function aLaMain() {
  const a = vue.az * rad,
    h = vue.h * rad;
  return {
    a: [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)],
    d: [Math.cos(a), -Math.sin(a), 0],
    h: [-Math.sin(a) * Math.sin(h), -Math.cos(a) * Math.sin(h), Math.cos(h)],
  };
}
function recu(e) {
  const alpha = e.webkitCompassHeading !== undefined ? 360 - e.webkitCompassHeading : e.absolute ? e.alpha : null;
  if (alpha === null || e.beta === null) return;
  const r = reperes(alpha, e.beta, e.gamma),
    o = (screen.orientation?.angle || 0) * rad,
    c = Math.cos(o),
    s = Math.sin(o);
  if (!capteur) {
    capteur = true;
    mot.textContent = 'Pointe le téléphone vers le ciel. Si le ciel est décalé, dessine un 8 dans l’air avec le téléphone.';
  }
  cibleR = { a: r.a, d: r.d.map((x, i) => x * c + r.h[i] * s), h: r.h.map((x, i) => x * c - r.d[i] * s) };
}
export async function ouvrir(endroit) {
  ici = endroit;
  capteur = false;
  cibleR = R = null;
  calcule = 0;
  mot.textContent = 'Déplace le ciel du doigt.';
  D.showModal();
  taille();
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission)
      await DeviceOrientationEvent.requestPermission();
  } catch {
    /* refusé : on déplace du doigt */
  }
  for (const n of ['deviceorientationabsolute', 'deviceorientation']) addEventListener(n, recu);
  try {
    ciel ||= await (await fetch('donnees/ciel/etoiles.json')).json();
  } catch {
    mot.textContent = 'La carte des étoiles ne se charge pas.';
    return;
  }
  if (D.open && !marche) {
    marche = true;
    requestAnimationFrame(boucle);
  }
}
D.addEventListener('close', () => {
  marche = false;
  for (const n of ['deviceorientationabsolute', 'deviceorientation']) removeEventListener(n, recu);
});
D.querySelector('button').addEventListener('click', () => D.close());
addEventListener('resize', () => D.open && taille());
function taille() {
  const k = Math.min(2, devicePixelRatio);
  toile.width = innerWidth * k;
  toile.height = innerHeight * k;
  g.setTransform(k, 0, 0, k, 0, 0);
}
toile.addEventListener('pointerdown', e => {
  doigt = [e.clientX, e.clientY];
  toile.setPointerCapture(e.pointerId);
});
toile.addEventListener('pointermove', e => {
  if (!doigt || capteur) return;
  const k = ecart / innerHeight;
  vue.az -= ((e.clientX - doigt[0]) * k) / Math.max(0.3, Math.cos(vue.h * rad));
  vue.h = Math.max(-10, Math.min(89, vue.h + (e.clientY - doigt[1]) * k));
  doigt = [e.clientX, e.clientY];
});
toile.addEventListener('pointerup', () => {
  doigt = null;
});
toile.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    ecart = Math.max(25, Math.min(95, ecart * Math.exp(e.deltaY * 0.001)));
  },
  { passive: false },
);
function calculer() {
  const q = new Date(),
    t = A.SiderealTime(q) + ici.lo / 15,
    obs = new A.Observer(ici.la, ici.lo, 0),
    v = (x, y) => versLieu(x, y, t, ici.la),
    astre = c => {
      const p = position(A, c, q, obs),
        a = p.az * rad,
        h = p.h * rad;
      return [Math.sin(a) * Math.cos(h), Math.cos(a) * Math.cos(h), Math.sin(h)];
    };
  E = {
    S: ciel.etoiles.map(s => ({ v: v(s[0], s[1]), m: s[2], nom: s[3] })),
    C: ciel.constellations.map(c => ({ nom: c[0], v: v(c[1], c[2]), rang: c[3], L: c[4].map(l => l.map(p => v(p[0], p[1]))) })),
    P: [
      ...Object.entries(PLANETES).map(([k, nom]) => ({ nom, v: astre(k) })),
      { nom: 'Lune', v: astre('Moon'), gros: 1 },
      { nom: 'Soleil', v: astre('Sun'), gros: 1 },
    ],
  };
  calcule = Date.now();
}
function boucle() {
  if (!marche) return;
  if (Date.now() - calcule > 2e4) calculer();
  const W = innerWidth,
    H = innerHeight,
    f = H / 2 / Math.tan((ecart / 2) * rad);
  const b = capteur && cibleR ? cibleR : aLaMain();
  if (!R || !capteur) R = b;
  else {
    const m = (x, y) => x.map((c, i) => c + (y[i] - c) * 0.18),
      a = unite(m(R.a, b.a)),
      h0 = m(R.h, b.h),
      d = unite(croix(a, h0));
    R = { a, d, h: croix(d, a) };
  }
  const voir = v => {
      const z = scal(v, R.a);
      return z < 0.12 ? null : [W / 2 + (scal(v, R.d) / z) * f, H / 2 - (scal(v, R.h) / z) * f];
    },
    dans = p => p && p[0] > -40 && p[0] < W + 40 && p[1] > -40 && p[1] < H + 40;
  g.fillStyle = '#04070f';
  g.fillRect(0, 0, W, H);
  g.font = '600 13px Manrope, sans-serif';
  g.textAlign = 'center';
  g.strokeStyle = '#5f86b066';
  g.lineWidth = 1.2;
  g.beginPath();
  for (const c of E.C)
    for (const l of c.L) {
      let avant = null;
      for (const v of l) {
        const p = v[2] > -0.05 ? voir(v) : null;
        if (p && avant) {
          g.moveTo(...avant);
          g.lineTo(...p);
        }
        avant = p;
      }
    }
  g.stroke();
  for (const s of E.S) {
    if (s.v[2] < 0) continue;
    const p = voir(s.v);
    if (!dans(p)) continue;
    g.fillStyle = `rgba(255,255,255,${Math.max(0.35, 1 - s.m / 7)})`;
    g.beginPath();
    g.arc(p[0], p[1], Math.max(0.7, 3.1 - s.m * 0.5), 0, 7);
    g.fill();
    if (s.nom) {
      g.fillStyle = '#dfe9f3';
      g.fillText(s.nom, p[0], p[1] + 18);
    }
  }
  g.fillStyle = '#8fb3d8';
  for (const c of E.C) {
    if (c.rang > 2 || c.v[2] < 0.02) continue;
    const p = voir(c.v);
    if (dans(p)) g.fillText(c.nom, ...p);
  }
  for (const x of E.P) {
    if (x.v[2] < -0.02) continue;
    const p = voir(x.v);
    if (!dans(p)) continue;
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(p[0], p[1], x.gros ? 13 : 5, 0, 7);
    g.fill();
    g.font = '800 15px Manrope, sans-serif';
    g.fillText(x.nom, p[0], p[1] + 32);
    g.font = '600 13px Manrope, sans-serif';
  }
  g.strokeStyle = '#ffffff80';
  g.beginPath();
  let avant = null;
  for (let a = 0; a <= 360; a += 3) {
    const p = voir([Math.sin(a * rad), Math.cos(a * rad), 0]);
    if (p && avant) {
      g.moveTo(...avant);
      g.lineTo(...p);
    }
    avant = p;
  }
  g.stroke();
  g.fillStyle = '#fff';
  g.font = '800 16px Manrope, sans-serif';
  for (let a = 0; a < 360; a += 45) {
    const p = voir([Math.sin(a * rad), Math.cos(a * rad), 0]);
    if (dans(p))
      g.fillText(
        cote(a)
          .replace(/^(au |à l’)/, '')
          .replace(/^./, c => c.toUpperCase()),
        p[0],
        p[1] + 24,
      );
  }
  requestAnimationFrame(boucle);
}
