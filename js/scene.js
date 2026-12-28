// La scène 3D : de la Terre vue de l'espace jusqu'au relief réel, sans coupure. 1 unité = 1 km.
// Le lieu choisi est au point 0,0,0 ; x va vers l'est, z vers le sud, y vers le haut.
import * as S from './sources.js';
import { former, hauteurDans, dansPolygone } from './terrain.js';
import { completer } from './vie3d.js';

const Q = window.THREE,
  RT = 6371,
  rad = Math.PI / 180;
const mel = (a, b, k) => a + (b - a) * k,
  borne = x => Math.max(0, Math.min(1, x)),
  doux = x => {
    x = borne(x);
    return x * x * x * (x * (x * 6 - 15) + 10);
  },
  pas = (a, b, x) => {
    x = borne((x - a) / (b - a));
    return x * x * (3 - 2 * x);
  };
const hasard = i => {
  const s = Math.sin(i * 127.1 + 3) * 43758.5;
  return s - Math.floor(s);
};
const my = la => Math.log(Math.tan(Math.PI / 4 + (la * rad) / 2)) * 6378.137;

export function creer(toile, etiquettes, voile, { surLieu, surEtat, surLenteur, surSol }) {
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches,
    tactile = matchMedia('(pointer: coarse)').matches;
  const R = new Q.WebGLRenderer({ canvas: toile, antialias: true });
  let finesse = Math.min(devicePixelRatio, 2);
  R.setPixelRatio(finesse);
  R.outputEncoding = Q.sRGBEncoding;
  R.autoClear = false;
  const cam = new Q.PerspectiveCamera(40, 1, 0.01, 1e5),
    loin = new Q.Scene(),
    pres = new Q.Scene();
  const chargeur = new Q.TextureLoader();
  chargeur.setCrossOrigin('anonymous');
  const texture = u =>
    new Promise((ok, ko) => {
      const m = setTimeout(() => ko(new Error('trop long')), 25000);
      chargeur.load(
        u,
        z => {
          clearTimeout(m);
          z.encoding = Q.sRGBEncoding;
          z.anisotropy = R.capabilities.getMaxAnisotropy();
          ok(z);
        },
        undefined,
        () => {
          clearTimeout(m);
          ko(new Error('image'));
        },
      );
    });

  // ── la Terre ──
  const terre = new Q.Group();
  terre.position.y = -RT;
  loin.add(terre);
  const UT = { j: { value: null }, n: { value: null }, s: { value: new Q.Vector3(-0.45, 0.75, 0.5).normalize() }, alt: { value: 1 } };
  const VS =
    'varying vec2 u;varying vec3 N,E;void main(){u=uv;vec4 w=modelMatrix*vec4(position,1.);N=normalize(mat3(modelMatrix)*normal);E=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}';
  terre.add(
    new Q.Mesh(
      new Q.SphereGeometry(RT, 128, 96),
      new Q.ShaderMaterial({
        uniforms: UT,
        vertexShader: VS,
        fragmentShader:
          'uniform sampler2D j,n;uniform vec3 s;uniform float alt;varying vec2 u;varying vec3 N,E;void main(){float l=dot(N,s),d=smoothstep(-.12,.3,l);vec3 a=texture2D(j,u).rgb*(.3+1.1*max(l,0.));vec3 c=mix(texture2D(n,u).rgb*1.7,a,d);c+=vec3(.3,.6,1.)*pow(1.-max(dot(N,E),0.),3.)*(.3+d)*alt;gl_FragColor=vec4(c,1.);}',
      }),
    ),
  );
  const air = new Q.Mesh(
    new Q.SphereGeometry(RT * 1.075, 96, 64),
    new Q.ShaderMaterial({
      uniforms: { o: { value: 1 } },
      side: Q.BackSide,
      transparent: true,
      depthWrite: false,
      blending: Q.AdditiveBlending,
      vertexShader: VS,
      fragmentShader:
        'uniform float o;varying vec3 N,E;void main(){float f=pow(max(-dot(N,E),0.)*2.4,3.);gl_FragColor=vec4(.3,.6,1.,1.)*f*.75*o;}',
    }),
  );
  air.position.y = -RT;
  loin.add(air);
  const P = [];
  for (let i = 0; i < 2200; i++) {
    const a = hasard(i) * 6.283,
      b = Math.acos(2 * hasard(i + 3000) - 1);
    P.push(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
  }
  const gE = new Q.BufferGeometry();
  gE.setAttribute('position', new Q.Float32BufferAttribute(P, 3));
  const astres = new Q.Points(
    gE,
    new Q.PointsMaterial({ color: 0xffffff, size: 1.9, sizeAttenuation: false, transparent: true, depthWrite: false }),
  );
  loin.add(astres);
  // rotation du globe qui amène un point au sommet, le nord vers le haut de l'écran
  function tourner(la, lo) {
    const a = la * rad,
      b = (lo + 90) * rad,
      haut = new Q.Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)),
      sud = new Q.Vector3(Math.sin(a) * Math.sin(b), -Math.cos(a), Math.sin(a) * Math.cos(b));
    return new Q.Quaternion().setFromRotationMatrix(
      new Q.Matrix4().makeBasis(new Q.Vector3().crossVectors(haut, sud), haut, sud).transpose(),
    );
  }

  // ── le sol ──
  const soleil = new Q.DirectionalLight(),
    voute = new Q.HemisphereLight('#d5e6ff', '#4a463c', 0.5);
  pres.add(soleil, voute);
  const JOUR = new Q.Color('#9dc0d8'),
    NUIT = new Q.Color('#070d22'),
    ESPACE = new Q.Color('#030509'),
    brume = (pres.fog = new Q.Fog('#9dc0d8', 1, 100));
  const dessin = (n, f) => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    f(c.getContext('2d'));
    return new Q.CanvasTexture(c);
  };
  const bords = dessin(256, g => {
    const d = g.createRadialGradient(128, 128, 70, 128, 128, 127);
    d.addColorStop(0, '#fff');
    d.addColorStop(1, '#000');
    g.fillStyle = d;
    g.fillRect(0, 0, 256, 256);
  });
  const rond = dessin(64, g => {
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(32, 32, 30, 0, 7);
    g.fill();
  });
  const nuage = dessin(256, g => {
    for (let i = 0; i < 46; i++) {
      const a = hasard(i) * 6.28,
        r = hasard(i + 60) * 62,
        X = 128 + Math.cos(a) * r * 1.25,
        Y = 128 + Math.sin(a) * r * 0.6,
        z = 22 + hasard(i + 90) * 34,
        d = g.createRadialGradient(X, Y, 0, X, Y, z);
      d.addColorStop(0, '#ffffff30');
      d.addColorStop(1, '#ffffff00');
      g.fillStyle = d;
      g.fillRect(0, 0, 256, 256);
    }
  });
  const nuages = [];
  for (let i = 0; i < 34; i++) {
    const s = new Q.Sprite(
      new Q.SpriteMaterial({ map: nuage, transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 }),
    );
    s.userData = { h: 1.2 * 60 ** hasard(i), a: hasard(i + 40) * 6.28, r: 0.12 + hasard(i + 80) * 0.55, t: 0.6 + hasard(i + 20) * 0.9 };
    s.renderOrder = 50;
    s.visible = false;
    nuages.push(s);
    pres.add(s);
  }

  let centre = null,
    base = 0,
    nappes = [],
    A = null,
    limite = null,
    envergure = 0,
    pointsLieux = null,
    liste = [],
    nommes = [],
    demande = 0,
    demEpoque = 0;
  // A : grand carré du paysage. N : carrés de plus en plus fins autour du point regardé, jusqu'à la finesse maximale de l'IGN
  // (photo : 20 cm par point ; hauteurs : 50 cm). « seuil » : distance de la vue, en km, sous laquelle le carré est chargé.
  const FINS = [
      { km: 4.7, n: 320, px: 2048, seuil: 90 },
      { km: 1.25, n: 512, px: 2048, seuil: 9 },
      { km: 0.5, n: 500, px: 2500, seuil: 2.6 },
      { km: 0.2, n: 400, px: 1000, seuil: 0.9 },
    ],
    N = [],
    charges = [];
  let qualite = navigator.connection?.saveData ? 'eco' : 'normal';
  const econome = () => qualite === 'eco',
    tous = () => [A, ...N].filter(Boolean);
  const U = { foyer: { value: new Q.Vector2() }, rv: { value: 0 }, rideau: { value: -1 } }; // l'époque nouvelle s'étend en cercle autour du point regardé
  const place = (la, lo) => {
    const cs = Math.cos(centre.la * rad);
    return [(lo - centre.lo) * rad * 6378.137 * cs, -(my(la) - my(centre.la)) * cs];
  };
  const hauteur = (x, z) => {
    for (let i = N.length - 1; i >= 0; i--) {
      const h = hauteurDans(N[i], x, z);
      if (h !== null) return h;
    }
    return hauteurDans(A, x, z) ?? A?.plancher ?? 0;
  };

  // Les trous d'une source (mer, zone pas encore relevée) sont comblés par la suivante ; ce qui reste vide vaut NaN.
  async function altitudes(couches, la, lo, km, n) {
    let v = null;
    for (const c of couches)
      try {
        const arret = new AbortController(),
          m = setTimeout(() => arret.abort(), 25000),
          r = await fetch(S.carre(c, la, lo, km, n, S.ALTITUDES), { signal: arret.signal }).finally(() => clearTimeout(m));
        const b = r.ok && (await r.arrayBuffer());
        if (!b || b.byteLength !== n * n * 4) continue;
        const w = new Float32Array(b);
        let vides = 0;
        for (let i = 0; i < w.length; i++) {
          if (!(w[i] > -60 && w[i] < 5000)) w[i] = NaN;
          if (v && !Number.isNaN(v[i])) w[i] = v[i];
          if (Number.isNaN(w[i])) vides++;
        }
        v = w;
        if (vides < n * n * 0.02) break;
      } catch {
        /* couche suivante */
      }
    if (!v || !v.some(x => !Number.isNaN(x))) throw new Error('altitudes');
    return v;
  }
  const milieu = v => {
    const n = Math.sqrt(v.length),
      m = v[n * (n >> 1) + (n >> 1)];
    return Number.isNaN(m) ? v.find(x => !Number.isNaN(x)) : m;
  };
  const triangles = new Map();
  function maillage(n) {
    // le même découpage sert à tous les carrés de même taille
    if (!triangles.has(n)) {
      const I = new Uint32Array((n - 1) * (n - 1) * 6);
      let k = 0;
      for (let j = 0; j < n - 1; j++)
        for (let i = 0; i < n - 1; i++) {
          const a = j * n + i,
            b = a + n;
          I[k++] = a;
          I[k++] = b;
          I[k++] = a + 1;
          I[k++] = b;
          I[k++] = b + 1;
          I[k++] = a + 1;
        }
      triangles.set(n, I);
    }
    return triangles.get(n);
  }
  // Les calculs se font à côté de la page ; si l'appareil ne le permet pas, dans la page.
  let ouvrier = null,
    numero = 0;
  const reponses = new Map(),
    abandon = () => {
      ouvrier = null;
      for (const f of reponses.values()) f(null);
      reponses.clear();
    };
  try {
    ouvrier = new Worker(new URL('./ouvrier.js', import.meta.url), { type: 'module' });
    ouvrier.onmessage = ({ data }) => {
      const f = reponses.get(data.id);
      reponses.delete(data.id);
      f?.(data.r || null);
    };
    ouvrier.onerror = abandon;
  } catch {
    ouvrier = null;
  }
  const calculer = demande =>
    !ouvrier
      ? Promise.resolve(former(demande))
      : new Promise(ok => {
          const id = ++numero;
          reponses.set(id, ok);
          ouvrier.postMessage({ id, demande });
        }).then(r => r || former(demande));
  async function monter(photo, V, n, x, z, km, parent, bati) {
    const t = km * Math.cos(centre.la * rad),
      q = t / (n - 1),
      F = await calculer({
        V,
        n,
        x,
        z,
        t,
        base,
        parent: parent && { H: parent.H, n: parent.n, x: parent.x, z: parent.z, t: parent.t },
        bati,
      }),
      { H, plancher } = F;
    const g = new Q.BufferGeometry(),
      at = (nom, T, c) => g.setAttribute(nom, new Q.BufferAttribute(T, c));
    at('position', F.P, 3);
    at('normal', F.NO, 3);
    at('uv', F.UV, 2);
    at('hp', F.hp, 1);
    at('mur', F.mur, 1);
    g.setIndex(new Q.BufferAttribute(F.I || maillage(n), 1));
    const u = {
      ...U,
      autre: { value: new Q.Vector2() },
      /* 1 si l'image montrée n'est pas la photo d'aujourd'hui */ p0: { value: photo },
      mB: { value: photo },
      pousse: { value: calme ? 1 : 0 },
      trou: { value: new Q.Vector3(0, 0, 0) },
      murs: { value: q < 0.004 ? 1 : 0 },
    };
    const m = new Q.MeshStandardMaterial({
      map: photo,
      roughness: 1,
      transparent: true,
      /* pour passer après les photos à plat */ polygonOffset: !!parent,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    m.extensions = { derivatives: true };
    m.onBeforeCompile = h => {
      Object.assign(h.uniforms, u);
      h.vertexShader =
        'attribute float hp,mur;uniform float pousse;varying vec3 sol;varying float fm;\n' +
        h.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=vec3(position);transformed.y=mix(hp,position.y,pousse);sol=transformed;fm=mur;',
        );
      // La photo est prise du ciel : sur une pente raide elle s'étire, on l'adoucit. « fm » : 0 le sol, 1 près d'un bâtiment, 2 à 3 un mur (du bas vers le haut).
      // Un mur prend une couleur unie : celle, moyenne, de son bâtiment, éclaircie. Les vraies façades ne sont pas photographiées.
      h.fragmentShader =
        `uniform sampler2D p0,mB;uniform vec2 foyer,autre;uniform float rv,murs,rideau;uniform vec3 trou;varying vec3 sol;varying float fm;
        vec4 lue(sampler2D s,vec2 p,float raide){vec4 a=texture2D(s,p);if(raide<=0.)return a;vec4 b=texture2D(s,p,fm>.5?5.:3.5);vec3 m=mix(b.rgb,vec3(.80,.765,.70),.68)*(fm>1.5?mix(.74,1.,clamp(fm-2.,0.,1.)):.86);return vec4(mix(a.rgb,mix(b.rgb,m,smoothstep(.3,.9,fm)),raide),a.a);}
        ` +
        h.fragmentShader.replace(
          '#include <map_fragment>',
          `if(abs(sol.x-trou.x)<trou.z&&abs(sol.z-trou.y)<trou.z)discard;
        vec3 fn=normalize(cross(dFdx(sol),dFdy(sol)));float raide=fm>1.5?1.:murs*(1.-smoothstep(.3,.62,abs(fn.y)));
        float kk=rideau>=0.?step(gl_FragCoord.x,rideau):rv>0.?1.-smoothstep(rv*.9,rv,distance(sol.xz,foyer)):0.;vec4 c0=lue(p0,vUv,raide);c0.rgb=mix(c0.rgb,vec3(.33,.37,.376),smoothstep(.88,.99,min(c0.r,min(c0.g,c0.b)))*(1.-murs));
        vec4 ca=lue(map,vUv,raide),cb=lue(mB,vUv,raide);vec4 cc=mix(mix(c0,ca,ca.a*autre.x),mix(c0,cb,cb.a*autre.y),kk);cc.a=1.;cc.rgb+=vec3(1.,.92,.75)*kk*(1.-kk)*3.;diffuseColor*=mapTexelToLinear(cc);`,
        );
    };
    m.shadowSide = Q.FrontSide;
    const o = new Q.Mesh(g, m);
    o.frustumCulled = false;
    o.receiveShadow = o.castShadow = true;
    const om = (o.customDepthMaterial = new Q.MeshDepthMaterial({ depthPacking: Q.RGBADepthPacking }));
    om.onBeforeCompile = h => {
      // le trou laissé au carré plus fin ne fait pas d'ombre
      Object.assign(h.uniforms, { pousse: u.pousse, trou: u.trou });
      h.vertexShader =
        'attribute float hp;uniform float pousse;varying vec3 sol;\n' +
        h.vertexShader.replace(
          '#include <begin_vertex>',
          'vec3 transformed=vec3(position);transformed.y=mix(hp,position.y,pousse);sol=transformed;',
        );
      h.fragmentShader =
        'uniform vec3 trou;varying vec3 sol;\n' +
        h.fragmentShader.replace('#include <map_fragment>', 'if(abs(sol.x-trou.x)<trou.z&&abs(sol.z-trou.y)<trou.z)discard;');
    };
    return { o, m, u, H, n, x, z, t, km, plancher, photo, epoques: { 0: photo }, om };
  }
  function jeter(D) {
    if (!D) return;
    pres.remove(D.o);
    D.o.geometry.dispose();
    D.m.dispose();
    D.om.dispose();
    Object.values(D.epoques).forEach(z => z.dispose());
  }
  const troue = (D, E) => {
    D.u.trou.value.set(E ? E.x : 0, E ? E.z : 0, E ? E.t * 0.485 : 0);
  };

  function vider() {
    vie.vider();
    for (const n of nappes) {
      pres.remove(n);
      n.geometry.dispose();
      n.material.map.dispose();
      n.material.dispose();
    }
    tous().forEach(jeter);
    nappes = [];
    A = null;
    N.length = charges.length = 0;
    if (limite) {
      pres.remove(limite);
      limite.geometry.dispose();
      limite = null;
    }
    envergure = 0;
    base = 0;
    if (pointsLieux) {
      pres.remove(pointsLieux);
      pointsLieux.geometry.dispose();
      pointsLieux = null;
    }
    epoque = 0;
    U.rv.value = 0;
    trace = null;
    dessinerTrace();
  }
  const versPoint = (x, z) => {
    const cs = Math.cos(centre.la * rad),
      y = my(centre.la) - z / cs;
    return [(2 * Math.atan(Math.exp(y / 6378.137)) - Math.PI / 2) / rad, centre.lo + x / (rad * 6378.137 * cs)];
  };

  // Charge les carrés fins utiles autour du point regardé. Un carré déjà bien placé reste ; les autres se remplacent sans trou.
  const contient = (P, x, z, t) => Math.abs(P.x - x) + t / 2 < P.t * 0.47 && Math.abs(P.z - z) + t / 2 < P.t * 0.47;
  function affiner() {
    if (!centre || (vol && vol.type === 'montee')) return;
    const d = vie.distance(but().d),
      { x, z } = cible;
    FINS.forEach((f, i) => {
      if (d > f.seuil || (econome() && i > 1)) return;
      const c = charges[i];
      if (!c || Math.max(Math.abs(c.x - x), Math.abs(c.z - z)) > f.km * 0.2) charger(i, x, z);
    });
  }
  // Contours des bâtiments, en kilomètres autour du centre ; sans eux le relief s'affiche quand même.
  async function contours(la, lo, km) {
    const arret = new AbortController(),
      m = setTimeout(() => arret.abort(), 9000);
    try {
      const r = await fetch(S.batiments(la, lo, km), { signal: arret.signal }),
        F = (await r.json()).features;
      return F.flatMap(f =>
        f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : f.geometry ? [f.geometry.coordinates] : [],
      ).map(p => p.map(a => a.map(([o, l]) => place(l, o))));
    } catch {
      return [];
    } finally {
      clearTimeout(m);
    }
  }
  let minuterie;
  const bientot = () => {
    clearTimeout(minuterie);
    minuterie = setTimeout(affiner, 350);
  };
  function charger(i, x, z) {
    const f = FINS[i],
      j = { x, z, dem: demande },
      px = i === 1 && qualite === 'max' && R.capabilities.maxTextureSize >= 4096 ? 4096 : f.px,
      avant = i ? charges[i - 1]?.fini : grand,
      [la, lo] = versPoint(x, z),
      km = f.km / Math.cos(centre.la * rad),
      valide = () => charges[i] === j && j.dem === demande;
    charges[i] = j;
    const deuxFois = f =>
      f().catch(() =>
        new Promise(r => setTimeout(r, 1500)).then(() => {
          if (!valide()) throw new Error('ancien');
          return f();
        }),
      );
    const lu = Promise.all([
      deuxFois(() => texture(S.carre(S.EPOQUES[0][1], la, lo, km, px))),
      deuxFois(() => altitudes([S.LASER, S.SURFACE, S.TERRAIN], la, lo, km, f.n)),
      i === 1 ? (j.bati = contours(la, lo, f.km)) : i ? charges[1]?.bati : null,
      i > 1 ? altitudes([S.TERRAIN], la, lo, km, f.n).catch(() => null) : null,
    ]);
    lu.catch(() => {});
    j.fini = (async () => {
      const [photo, H, bati, nu] = await lu;
      if (nu) for (let k = 0; k < H.length; k++) if (H[k] - nu[k] < 2.6 && H[k] > nu[k]) H[k] = nu[k]; // voitures, passants, parasols : mesurés trop grossièrement, ils feraient des cônes
      await avant;
      if (!valide()) return photo.dispose();
      const parent =
        N.slice(0, i)
          .reverse()
          .find(P => P && contient(P, x, z, f.km)) || A;
      if (!parent) base = milieu(H);
      const D = await monter(photo, H, f.n, x, z, km, parent, bati);
      if (!valide()) return jeter(D);
      pres.add(D.o);
      jeter(N[i]);
      N[i] = D;
      if (i === 1) vie.bati = bati || [];
      if (!i) vie.eaux();
      for (let k = i + 1; k < FINS.length; k++)
        if (N[k] && !contient(D, N[k].x, N[k].z, N[k].t)) {
          jeter(N[k]);
          N[k] = null;
          if (charges[k] && charges[k].x === D.x && charges[k].z === D.z) continue;
          charges[k] = null;
        }
      vie.sale();
      reperer();
      if (epoque) changerEpoque(epoque, true);
      bientot();
      reveiller();
    })().catch(() => {
      if (valide() && i < 2) surEtat('detail');
    });
  }
  // Hors de France, l'image de l'IGN est toute blanche : on la remplace par un gris de brume (même règle dans le relief, plus haut).
  function sansBlanc(z) {
    const c = document.createElement('canvas'),
      n = (c.width = c.height = z.image.width),
      g = c.getContext('2d');
    g.drawImage(z.image, 0, 0);
    const d = g.getImageData(0, 0, n, n),
      p = d.data;
    for (let i = 0; i < p.length; i += 4)
      if (p[i] > 252 && p[i + 1] > 252 && p[i + 2] > 252) {
        p[i] = 84;
        p[i + 1] = 94;
        p[i + 2] = 96;
      }
    g.putImageData(d, 0, 0);
    const t2 = new Q.CanvasTexture(c);
    t2.encoding = Q.sRGBEncoding;
    t2.anisotropy = R.capabilities.getMaxAnisotropy();
    z.dispose();
    return t2;
  }
  let grand = Promise.resolve();
  function preparerSol(km) {
    const moi = demande,
      { la, lo } = centre,
      cs = Math.cos(la * rad);
    const nappe = (w, rang) =>
      texture(S.carre(S.EPOQUES[0][1], la, lo, w, 1024)).then(z => {
        if (moi !== demande) return z.dispose();
        z = sansBlanc(z);
        const m = new Q.Mesh(
          new Q.PlaneGeometry(w * cs, w * cs).rotateX(-Math.PI / 2),
          new Q.MeshBasicMaterial({ map: z, alphaMap: bords, transparent: true, depthWrite: false, depthTest: false, opacity: 0 }),
        );
        m.renderOrder = rang - 20;
        m.userData = { w: w * cs, v: 0 };
        nappes.push(m);
        pres.add(m);
        reveiller();
      });
    const premiere = nappe(600, 0);
    nappe(110, 1).catch(() => {});
    chargerGrand(km);
    fetch(S.contour(la, lo))
      .then(r => r.json())
      .then(j => {
        if (moi !== demande || !j[0]) return;
        const g = j[0].contour;
        nomCommune = j[0].nom;
        anneau = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.map(q => q[0]).sort((a, b) => b.length - a.length)[0];
        tracer();
        surEtat('commune');
      })
      .catch(() => {});
    return premiere;
  }
  const largeur = km => Math.max(26, (2.4 * km) / Math.cos(centre.la * rad));
  function chargerGrand(km) {
    const moi = demande,
      { la, lo } = centre;
    grand = (async () => {
      const w = largeur(km),
        [photo, V] = await Promise.all([texture(S.carre(S.EPOQUES[0][1], la, lo, w, 2048)), altitudes([S.TERRAIN], la, lo, w, 256)]);
      if (moi !== demande) return;
      if (!A) base = milieu(V);
      const n = await monter(photo, V, 256, 0, 0, w, null);
      if (moi !== demande) return jeter(n);
      pres.add(n.o);
      jeter(A);
      A = n;
      tracer();
      reperer();
      if (epoque) changerEpoque(epoque, true);
      reveiller();
    })().catch(() => {
      if (moi === demande) surEtat('sol');
    });
  }
  let anneau = null,
    nomCommune = '';
  function tracer() {
    if (!anneau || !centre) return;
    if (limite) {
      pres.remove(limite);
      limite.geometry.dispose();
    }
    const pasP = Math.max(1, Math.floor(anneau.length / 400)),
      Z = anneau
        .filter((_, i) => i % pasP === 0)
        .map(([lo, la]) => {
          const [x, z] = place(la, lo);
          return new Q.Vector3(x, (hauteurDans(A, x, z) ?? A?.plancher ?? 0) + 0.02, z);
        });
    if (Z.length < 4) return;
    envergure = Math.max(...Z.map(v => Math.hypot(v.x, v.z)));
    limite = new Q.Mesh(
      new Q.TubeGeometry(new Q.CatmullRomCurve3(Z, true), Math.min(1600, Z.length * 4), Math.max(0.012, envergure * 0.009), 6, true),
      new Q.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, fog: false, depthTest: false }),
    );
    limite.renderOrder = 30;
    limite.frustumCulled = false;
    pres.add(limite);
  }
  function reperer() {
    dessinerTrace();
    if (pointsLieux) {
      pres.remove(pointsLieux);
      pointsLieux.geometry.dispose();
      pointsLieux.material.dispose();
      pointsLieux = null;
    }
    if (!centre) return;
    const X = [],
      K = [],
      c = new Q.Color();
    for (const l of liste) {
      const [x, z] = place(l.la, l.lo);
      l.p = new Q.Vector3(x, hauteur(x, z) + 0.012, z);
      X.push(l.p.x, l.p.y, l.p.z);
      c.set(l.couleur).convertSRGBToLinear();
      K.push(c.r, c.g, c.b);
    }
    if (!X.length) return;
    const g = new Q.BufferGeometry();
    g.setAttribute('position', new Q.Float32BufferAttribute(X, 3));
    g.setAttribute('color', new Q.Float32BufferAttribute(K, 3));
    pointsLieux = new Q.Points(
      g,
      new Q.PointsMaterial({
        size: 11 * finesse,
        sizeAttenuation: false,
        map: rond,
        vertexColors: true,
        transparent: true,
        alphaTest: 0.4,
        depthTest: false,
        fog: false,
      }),
    );
    pointsLieux.renderOrder = 40;
    pointsLieux.frustumCulled = false;
    pres.add(pointsLieux);
    reveiller();
  }

  // ── tracés : des points serrés posés sur le relief ──
  let trace = null,
    dessinTrace = null;
  function dessinerTrace() {
    if (dessinTrace) {
      pres.remove(dessinTrace);
      dessinTrace.geometry.dispose();
      dessinTrace.material.dispose();
      dessinTrace = null;
    }
    if (!trace || !centre) return;
    const X = [],
      Z = trace.map(([lo, la]) => place(la, lo)),
      total = Z.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - Z[i - 1][0], p[1] - Z[i - 1][1]) : 0), 0),
      ecart = Math.max(0.006, total / 9000);
    for (let i = 1, reste = 0; i < Z.length; i++) {
      const [a, b] = Z[i - 1],
        [c, d] = Z[i],
        l = Math.hypot(c - a, d - b);
      for (; reste < l; reste += ecart) {
        const u = reste / l,
          x = mel(a, c, u),
          z = mel(b, d, u);
        X.push(x, hauteur(x, z) + 0.003, z);
      }
      reste -= l;
    }
    if (!X.length) return;
    const g = new Q.BufferGeometry();
    g.setAttribute('position', new Q.Float32BufferAttribute(X, 3));
    dessinTrace = new Q.Points(
      g,
      new Q.PointsMaterial({
        color: '#ffd23f',
        size: 5.5 * finesse,
        sizeAttenuation: false,
        map: rond,
        transparent: true,
        alphaTest: 0.4,
        depthTest: false,
        fog: false,
      }),
    );
    dessinTrace.renderOrder = 35;
    dessinTrace.frustumCulled = false;
    pres.add(dessinTrace);
    reveiller();
  }

  // ── époques ──
  let epoque = 0;
  const blanche = z => {
    const c = document.createElement('canvas');
    c.width = c.height = 16;
    const g = c.getContext('2d');
    g.drawImage(z.image, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data;
    let a = 255,
      b = 0;
    for (let i = 0; i < d.length; i += 4) {
      a = Math.min(a, d[i]);
      b = Math.max(b, d[i]);
    }
    return b - a < 4;
  };
  async function changerEpoque(i, silence) {
    const moi = ++demEpoque,
      dem = demande,
      D = tous();
    if (!D.length) return 'attente';
    const T = await Promise.all(
      D.map(async d => {
        if (d.epoques[i]) return true;
        const [la, lo] = versPoint(d.x, d.z);
        try {
          const z = await texture(S.carre(S.EPOQUES[i][1], la, lo, d.km, 1024, S.EPOQUES[i][2]));
          if (blanche(z)) {
            z.dispose();
            return false;
          }
          d.epoques[i] = z;
          return true;
        } catch {
          return null;
        }
      }),
    );
    if (moi !== demEpoque || dem !== demande) return 'ancien';
    if (!T.includes(true)) return T.includes(null) ? 'panne' : 'vide';
    U.foyer.value.set(V.x, V.z); // chaque carré garde sa photo d'aujourd'hui si l'époque lui manque
    for (const d of D) {
      if (U.rv.value > 0) d.m.map = d.u.mB.value;
      d.u.mB.value = d.epoques[i] || d.photo;
    }
    U.rv.value = silence || calme ? 1e4 : 0.001;
    epoque = i;
    if (partage !== null) rideau(partage);
    reveiller();
    return 'ok';
  }

  // Avant / après : l'époque choisie à gauche du rideau, aujourd'hui à droite. « part » : place du rideau dans l'image, de 0 à 1.
  let partage = null;
  function rideau(part) {
    const avant = partage;
    partage = part;
    U.rideau.value = part === null ? -1 : part * R.domElement.width;
    reveiller();
    if (part === null) {
      if (avant !== null) for (const d of tous()) d.m.map = d.epoques[epoque] || d.photo;
      return;
    }
    U.rv.value = 0;
    for (const d of tous()) {
      d.m.map = d.photo;
      d.u.mB.value = d.epoques[epoque] || d.photo;
    }
  }

  // ── caméra et voyages ──
  const LOIN = () => 17500 * (H > L ? 1.35 : 1);
  let L = 1,
    H = 1,
    t = 0,
    nuit = 0,
    ambiance = 'explorer',
    vol = null,
    tour = 0,
    marge = { gauche: 0, bas: 0 },
    mG = 0,
    mB = 0,
    zoom = 1,
    tire = { a: 0, b: 0 },
    serre = false;
  const PRES = 0.09;
  let ronde = 0,
    manuel = false; // la vue tourne doucement toute seule jusqu'au premier geste
  const V = { d: 17500 * 3, i: 0, a: 0, x: 0, z: 0, y: 0 },
    cible = { x: 0, z: 0 };
  const REGLAGE = { explorer: [1.25, 60, 0.05], commune: [3, 46, 0], ciel: [1.7, 84, 0.4], temps: [1.6, 45, 0.02] };
  const vie = completer({
    Q,
    R,
    S,
    pres,
    toile,
    V,
    cible,
    calme,
    rad,
    place,
    versPoint,
    hauteur,
    hauteurDans,
    dansPolygone,
    altitudes,
    rond,
    surSol: p => surSol?.(p),
    reveiller: () => reveiller(),
    bientot: () => bientot(),
    viser: l => api.viser(l),
    tourne: a => {
      ronde += a;
    },
    get A() {
      return A;
    },
    get N() {
      return N;
    },
    get centre() {
      return centre;
    },
    get base() {
      return base;
    },
    get demande() {
      return demande;
    },
    get vol() {
      return vol;
    },
    get L() {
      return L;
    },
    get H() {
      return H;
    },
    get liste() {
      return liste;
    },
    get epoque() {
      return epoque || partage !== null;
    },
    get finesse() {
      return finesse;
    },
    get qualite() {
      return qualite;
    },
    cam,
  });
  function but() {
    if (!centre) return { d: LOIN(), i: 0, a: 0, x: 0, z: 0, y: 0 };
    let [d, i, y] = REGLAGE[ambiance];
    if (serre && ambiance === 'explorer') d *= 0.5;
    if (ambiance === 'commune' && envergure) d = Math.max(2, Math.min(90, envergure * 3.4));
    const x = ambiance === 'commune' ? 0 : cible.x,
      z = ambiance === 'commune' ? 0 : cible.z,
      dd = Math.max(PRES, Math.min(400, d * zoom * (H > L ? 1.35 : 1)));
    return {
      d: dd,
      i: Math.max(4, Math.min(86, i + tire.b)) * rad,
      a: ronde + tire.a,
      x,
      z,
      y: mel(hauteurDans(A, x, z) ?? 0, hauteur(x, z), pas(1.4, 0.5, dd)) + y * Math.min(1, dd),
    };
  }
  const debutVol = (duree, fin) =>
    new Promise(ok => {
      vol = {
        t: 0,
        attendu: 0,
        duree: calme ? 0.001 : duree,
        dep: { ...V },
        q0: terre.quaternion.clone(),
        fin: () => {
          fin?.();
          ok();
        },
      };
      reveiller();
    });
  function avancer(dt) {
    if (vie.avancer(dt)) return;
    if (!calme && !manuel) ronde += dt * 0.06;
    const G = but();
    if (!vol) {
      const k = calme ? 1 : 1 - Math.exp(-dt * 1.9);
      V.d = Math.exp(mel(Math.log(V.d), Math.log(G.d), k));
      for (const c of ['i', 'x', 'z', 'y']) V[c] = mel(V[c], G[c], k);
      V.a = centre ? G.a : mel(V.a, 0, k);
      if (!centre) {
        tour += dt * 0.09;
        terre.quaternion.copy(tourner(Math.max(-60, Math.min(70, 28 + tire.b * 0.6)), 2.5 + Math.sin(tour) * 38 - tire.a * 57));
      }
      return;
    }
    if (vol.type === 'plongee' && vol.duree > 1 && vol.attendu < 6 && ((V.d < 90 && !A) || (V.d < 7 && !N[0]))) {
      vol.attendu += dt;
      dt *= 0.15;
    } // ralentir plutôt que montrer une image floue
    vol.t += dt;
    const s = borne(vol.t / vol.duree),
      D = vol.dep;
    if (vol.type === 'plongee') {
      const k = doux(s),
        z = pas(0.78, 1, k);
      terre.quaternion.copy(vol.q0).slerp(tourner(centre.la, centre.lo), pas(0, 0.34, s));
      V.d = Math.exp(mel(Math.log(D.d), Math.log(G.d), k));
      V.i = mel(0, G.i, z);
      V.a = G.a * z;
      V.x = V.z = 0;
      V.y = G.y * z;
    } else if (vol.type === 'montee') {
      const k = doux(s);
      V.d = Math.exp(mel(Math.log(D.d), Math.log(vol.haut), k));
      V.i = D.i * (1 - pas(0, 0.5, k));
      V.a = D.a * (1 - k);
      V.x = D.x * (1 - k);
      V.z = D.z * (1 - k);
      V.y = D.y * (1 - k);
    } else {
      const k = doux(s),
        saut = Math.sin(Math.PI * k) * Math.min(12, Math.hypot(G.x - D.x, G.z - D.z) * 0.45);
      V.d = Math.exp(mel(Math.log(D.d), Math.log(G.d), k)) + saut;
      V.i = mel(D.i, G.i, k);
      V.a = mel(D.a, G.a, k);
      V.x = mel(D.x, G.x, k);
      V.z = mel(D.z, G.z, k);
      V.y = mel(D.y, G.y, k);
    }
    if (s >= 1) {
      const f = vol.fin;
      vol = null;
      f();
    }
  }

  const plat = new Q.Color();
  function image(dt) {
    avancer(dt);
    const lisse = calme ? 1 : 1 - Math.exp(-dt * 3);
    mG = mel(mG, marge.gauche, lisse);
    mB = mel(mB, marge.bas, lisse);
    nuit = mel(nuit, centre && ambiance === 'ciel' && !vol ? 1 : 0, calme ? 1 : 1 - Math.exp(-dt * 1.4));
    const si = Math.sin(V.i),
      co = Math.cos(V.i),
      sa = Math.sin(V.a),
      ca = Math.cos(V.a);
    cam.position.set(V.x + V.d * si * sa, V.y + V.d * co, V.z + V.d * si * ca);
    cam.up.set(-co * sa, si, -co * ca);
    if (centre && V.d < 40 && !vie.pied) {
      const sol = hauteur(cam.position.x, cam.position.z) + 0.012 + nuit * 0.25;
      if (cam.position.y < sol) cam.position.y = sol;
    } // ne jamais passer sous le sol
    if (!vie.regarder(cam)) cam.lookAt(V.x, V.y, V.z);
    cam.setViewOffset(L, H, -mG / 2, mB / 2 - nuit * (H - mB) * 0.26, L, H); // la nuit, on regarde plus haut
    const alt = Math.max(0.02, cam.position.y - V.y),
      sol = 1 - pas(25, 400, V.d);
    const fond = ESPACE.clone().lerp(vie.fond(JOUR.clone().lerp(NUIT, nuit)), sol);
    R.setClearColor(fond);
    R.clear();
    astres.position.copy(cam.position);
    astres.scale.setScalar(V.d * 4 + 9000);
    astres.material.opacity = Math.max(1 - sol, nuit);
    UT.alt.value = 1 - sol;
    air.material.uniforms.o.value = 1 - pas(0.2, 1, sol);
    cam.near = Math.max(alt * 0.2, 0.05);
    cam.far = V.d * 7 + 20000;
    cam.updateProjectionMatrix();
    terre.visible = V.d > 30;
    R.render(loin, cam);
    if (!centre || V.d > 4000) {
      placer(false);
      voile.style.opacity = 0;
      return;
    }
    const h = t * 0.05 + 1;
    soleil.position.set(Math.cos(h), 0.72 + 0.2 * Math.sin(h * 0.6), Math.sin(h)).normalize();
    soleil.color.set('#fff1d8').lerp(new Q.Color('#7f9dff'), nuit);
    soleil.intensity = mel(1.25, 0.26, nuit);
    voute.intensity = mel(0.5, 0.07, nuit);
    vie.eclairer(soleil, voute, dt);
    plat
      .copy(soleil.color)
      .multiplyScalar(soleil.intensity * vie.pente(soleil))
      .add(voute.color.clone().multiplyScalar(voute.intensity)); // les photos à plat reçoivent la même lumière que le relief
    for (const n of nappes) {
      const w = n.userData.w;
      n.userData.v = calme ? 1 : Math.min(1, n.userData.v + dt * 1.6);
      n.position.y = A ? A.plancher : 0;
      n.material.opacity = pas(w * 7, w * 2.2, V.d) * n.userData.v;
      n.material.color.copy(plat);
    }
    const T = tous();
    for (const D of T) {
      D.u.autre.value.set(D.m.map === D.photo ? 0 : 1, D.u.mB.value === D.photo ? 0 : 1);
      D.u.pousse.value = calme ? 1 : Math.min(1, D.u.pousse.value + dt * 0.9);
      D.o.visible = D === A || V.d < D.t * 14;
    }
    const vus = T.filter(D => D.o.visible);
    vus.forEach((D, i) => troue(D, vus[i + 1])); // chaque carré laisse la place au suivant, plus fin
    if (limite) {
      limite.material.opacity = mel(
        limite.material.opacity,
        ambiance === 'commune' && !vol ? 0.7 + 0.3 * Math.sin(t * 3) : 0,
        calme ? 1 : 1 - Math.exp(-dt * 5),
      );
      limite.visible = limite.material.opacity > 0.01;
    }
    if (U.rv.value > 0) {
      U.rv.value *= 1 + dt * 2.6;
      U.rv.value += dt * 0.25;
      if (U.rv.value > (A ? A.t : 30)) {
        for (const D of T) D.m.map = D.u.mB.value;
        U.rv.value = 0;
      }
    }
    if (pointsLieux) {
      pointsLieux.visible = ambiance === 'explorer' && !vol && V.d < 400;
    }
    brume.color.copy(fond);
    brume.near = V.d * 1.6 + 4;
    brume.far = V.d < 12 ? V.d * 5 + 45 : 1e6;
    vie.dessiner(dt, t, cam, brume);
    let blanc = 0;
    for (const s of nuages) {
      const u = s.userData,
        e = alt - u.h,
        w = vol && vol.type !== 'local' ? pas(0, u.h * 0.35, e) * (1 - pas(u.h * 2, u.h * 9, alt)) : 0;
      s.visible = w > 0.01;
      if (s.visible) {
        const r = u.r * u.h;
        s.position.set(Math.cos(u.a) * r, u.h, Math.sin(u.a) * r);
        s.scale.set(u.h * u.t * 1.7, u.h * u.t, 1);
        s.material.opacity = w * (u.r < 0.3 ? 0.3 : 0.6);
      }
      if (vol && Math.abs(e) < u.h * 0.18 && u.r < 0.3) blanc = Math.max(blanc, 0.16 * (1 - Math.abs(e) / (u.h * 0.18)));
    }
    voile.style.opacity = blanc;
    R.clearDepth();
    cam.near = vie.pied ? 0.0003 : Math.max(V.d * 0.02, 0.001);
    cam.far = V.d * 6 + 900;
    cam.updateProjectionMatrix();
    R.render(pres, cam);
    placer(true);
  }

  function cadrerTrace(T) {
    // toute la balade à l'écran
    if (!centre) return;
    const P = T.map(([lo, la]) => place(la, lo)),
      xs = P.map(p => p[0]),
      zs = P.map(p => p[1]),
      m = f => T => T.reduce((a, b) => f(a, b)),
      x0 = m(Math.min)(xs),
      x1 = m(Math.max)(xs),
      z0 = m(Math.min)(zs),
      z1 = m(Math.max)(zs),
      lim = A ? A.t * 0.46 : 12,
      b = v => Math.max(-lim, Math.min(lim, v));
    cible.x = b((x0 + x1) / 2);
    cible.z = b((z0 + z1) / 2);
    serre = false;
    zoom = Math.max(0.1, Math.min(120, (Math.max(x1 - x0, z1 - z0, 0.2) * 1.9) / REGLAGE.explorer[0]));
    tire.b = -22;
    bientot();
    reveiller();
  }

  // ── étiquettes ──
  const boites = new Map(),
    v3 = new Q.Vector3();
  let ecran = [];
  function placer(oui) {
    const vus = oui && !vol && ambiance === 'explorer',
      pris = [[L - 120, 0, L, 250]];
    ecran = []; // sous les boutons de vue, pas d'étiquette
    if (vus)
      for (const l of liste) {
        if (!l.p) continue;
        v3.copy(l.p).project(cam);
        if (v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05) ecran.push({ l, x: ((v3.x + 1) / 2) * L, y: ((1 - v3.y) / 2) * H });
      }
    for (const id of nommes) {
      let e = boites.get(id);
      const p = ecran.find(q => q.l.id === id);
      if (!e && p) {
        e = document.createElement('div');
        e.className = 'rep';
        e.append(document.createElement('span'));
        e.firstChild.textContent = p.l.nom;
        etiquettes.append(e);
        boites.set(id, e);
        e.w = e.firstChild.offsetWidth;
      }
      if (!e) continue;
      const b = p && [p.x - e.w / 2 - 4, p.y - 86, p.x + e.w / 2 + 4, p.y - 44],
        ok =
          b &&
          b[0] > mG &&
          b[2] < L &&
          b[1] > 70 &&
          p.y < H - mB &&
          !pris.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      if (ok) {
        pris.push(b);
        p.boite = b;
        e.style.transform = `translate(${p.x}px,${p.y}px)`;
      }
      e.style.opacity = ok ? 1 : 0;
    }
    if (!vus) for (const e of boites.values()) e.style.opacity = 0;
  }
  function touche(x, y) {
    const b = ecran.find(p => p.boite && x > p.boite[0] && x < p.boite[2] && y > p.boite[1] && y < p.boite[3]);
    if (b) return b.l.id;
    const q = ecran.map(p => [Math.hypot(p.x - x, p.y - y), p.l.id]).sort((a, c) => a[0] - c[0])[0];
    return q && q[0] < 24 ? q[1] : null;
  }

  // ── gestes : un doigt déplace, deux doigts tournent, penchent et rapprochent (souris : bouton droit pour tourner) ──
  const doigts = new Map();
  let bouge = 0,
    ecart = 0,
    angle = 0,
    haut = 0,
    tourneSouris = false;
  const tournerVue = (da, db) => {
    tire.a += da;
    tire.b = Math.max(-58, Math.min(30, tire.b + db));
  };
  function glisser(dx, dy) {
    const e = (2 * Math.tan((cam.fov * rad) / 2) * V.d) / H,
      sa = Math.sin(V.a),
      ca = Math.cos(V.a),
      a = -dx * e,
      b = (-dy * e) / Math.max(0.4, Math.cos(V.i)),
      x = a * ca + b * sa,
      z = -a * sa + b * ca,
      m = A ? A.t * 0.46 : 3;
    for (const [c, v] of [
      ['x', x],
      ['z', z],
    ]) {
      const n = Math.max(-m, Math.min(m, cible[c] + v));
      V[c] += n - cible[c];
      cible[c] = n;
    }
    bientot();
  }
  toile.addEventListener('contextmenu', e => e.preventDefault());
  toile.addEventListener('pointerdown', e => {
    doigts.set(e.pointerId, [e.clientX, e.clientY]);
    toile.setPointerCapture(e.pointerId);
    if (doigts.size === 1) bouge = 0;
    ecart = 0;
    tourneSouris = e.button === 2 || e.ctrlKey || e.shiftKey;
    reveiller();
  });
  toile.addEventListener('pointermove', e => {
    const p = doigts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p[0],
      dy = e.clientY - p[1];
    doigts.set(e.pointerId, [e.clientX, e.clientY]);
    bouge += Math.abs(dx) + Math.abs(dy);
    reveiller();
    if (centre && bouge > 8 && !manuel) manuel = true;
    if (vie.pied) {
      if (doigts.size === 1) vie.tourner(dx, dy);
      return;
    }
    if (doigts.size === 1) {
      if (!centre || ambiance === 'commune' || tourneSouris) tournerVue(-dx * 0.006, -dy * 0.16);
      else if (!vol) glisser(dx, dy);
    } else {
      const [a, b] = [...doigts.values()],
        n = Math.hypot(a[0] - b[0], a[1] - b[1]),
        g = Math.atan2(b[1] - a[1], b[0] - a[0]),
        h = (a[1] + b[1]) / 2;
      if (ecart) {
        rapprocher(ecart / n);
        let da = g - angle;
        if (da > Math.PI) da -= 2 * Math.PI;
        if (da < -Math.PI) da += 2 * Math.PI;
        tournerVue(da, -(h - haut) * 0.16);
      }
      ecart = n;
      angle = g;
      haut = h;
    }
  });
  toile.addEventListener('pointerup', e => {
    if (doigts.size === 1 && bouge < 8) {
      const r = toile.getBoundingClientRect(),
        x = e.clientX - r.left,
        y = e.clientY - r.top,
        id = touche(x, y);
      if (id && !vie.capture) surLieu(id);
      else if (centre && !vol) vie.toucher(x, y);
    }
    doigts.delete(e.pointerId);
    ecart = 0;
  });
  toile.addEventListener('pointercancel', e => {
    doigts.delete(e.pointerId);
    ecart = 0;
  });
  toile.addEventListener(
    'wheel',
    e => {
      e.preventDefault();
      rapprocher(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.004));
    },
    { passive: false },
  );
  function rapprocher(k) {
    if (!centre || vie.pied) return;
    const d = V.d * k;
    if ((k > 1 && d > 300) || (k < 1 && d < PRES)) return;
    zoom = Math.max(0.03, Math.min(250, zoom * k));
    bientot();
    reveiller();
  }

  // ── boucle : en pause écran caché, plan affiché, ou sans geste depuis 40 secondes ──
  let marche = false,
    avant = 0,
    actif = 0,
    pause = false,
    lents = 0,
    mesures = 0;
  function reveiller() {
    actif = performance.now();
    if (!marche && !pause) {
      marche = true;
      avant = 0;
      requestAnimationFrame(boucle);
    }
  }
  function boucle(z) {
    if (pause || document.hidden || (!vol && !vie.actif && z - actif > (calme ? 1500 : 40000))) {
      marche = false;
      return;
    }
    const ecoule = avant ? z - avant : 16;
    avant = z;
    const dt = Math.min(0.06, ecoule / 1000);
    t += dt;
    if (vol && (A || V.d > 90)) vol.t += Math.min(0.3, ecoule / 1000) - dt; // un appareil lent saute des images, son vol ne dure pas plus longtemps
    image(dt);
    if (ecoule < 400) {
      mesures++;
      if (ecoule > 42) lents++;
      if (mesures >= 90) {
        if (lents > 55) {
          if (finesse > 0.8) {
            finesse = finesse > 1 ? 1 : 0.75;
            R.setPixelRatio(finesse);
            taille();
          } else surLenteur();
        }
        mesures = lents = 0;
      }
    }
    requestAnimationFrame(boucle);
  }
  addEventListener('pointerdown', () => reveiller());
  toile.addEventListener('pointerdown', () => vie.finSurvol());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) reveiller();
  });
  function taille() {
    L = toile.clientWidth || 1;
    H = toile.clientHeight || 1;
    R.setSize(L, H, false);
    cam.aspect = L / H;
    cam.fov = H > L ? 46 : 40;
    if (partage !== null) rideau(partage);
    reveiller();
  }
  new ResizeObserver(taille).observe(toile);
  toile.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    surEtat('perdue');
  });

  const prete = Promise.all([texture('images/terre.jpg'), texture('images/nuit.jpg')]).then(([a, b]) => {
    UT.j.value = a;
    UT.n.value = b;
    taille();
  });
  let enVoyage = 0;
  const api = {
    prete,
    vie,
    get nomCommune() {
      return nomCommune;
    },
    etat: () => ({
      vol: !!vol,
      d: V.d,
      sol: [A, N[0], N[1]].map(Boolean),
      fins: FINS.map((_, i) => !!N[i]),
      x: cible.x,
      z: cible.z,
      epoque,
      centre,
    }),
    async aller(e, km, rapide) {
      // voyage vers un nouvel endroit ; rend faux si un autre voyage l'a remplacé
      const moi = ++enVoyage;
      await prete;
      if (moi !== enVoyage) return false;
      liste = [];
      nommes = [];
      boites.forEach(b => b.remove());
      boites.clear();
      serre = false;
      if (centre && V.d < 3500) {
        const p = debutVol(3.2);
        Object.assign(vol, { type: 'montee', haut: 4200 });
        await p;
        if (moi !== enVoyage) return false;
      }
      demande++;
      vider();
      anneau = null;
      nomCommune = '';
      centre = { la: e.la, lo: e.lo };
      zoom = 1;
      tire = { a: -ronde, b: 0 };
      manuel = false;
      cible.x = cible.z = 0;
      V.x = V.z = V.y = 0;
      if (rapide) V.d = 6000;
      const premiere = preparerSol(km);
      affiner();
      await Promise.race([premiere.catch(() => {}), new Promise(r => setTimeout(r, 2500))]);
      if (moi !== enVoyage) return false;
      const p = debutVol(rapide ? 5.5 : 8);
      vol.type = 'plongee';
      await p;
      if (moi !== enVoyage) return false;
      affiner();
      return true;
    },
    passer() {
      if (vol) vol.t = vol.duree;
      reveiller();
    },
    async espace() {
      const moi = ++enVoyage;
      liste = [];
      nommes = [];
      boites.forEach(b => b.remove());
      boites.clear();
      if (centre) {
        const p = debutVol(4.5);
        Object.assign(vol, { type: 'montee', haut: LOIN() });
        await p;
        if (moi !== enVoyage) return;
      }
      demande++;
      vider();
      centre = null;
      tour = 0;
      tire = { a: 0, b: 0 };
      zoom = 1;
      reveiller();
    },
    viser(l) {
      // aller regarder un lieu des environs de près
      if (!centre) return;
      const [x, z] = l ? place(l.la, l.lo) : [0, 0];
      serre = !!l;
      if (Math.hypot(x - cible.x, z - cible.z) < 0.02) {
        zoom = 1;
        reveiller();
        return;
      }
      cible.x = x;
      cible.z = z;
      zoom = 1;
      tire.b = 0;
      if (vol && vol.type !== 'local') return;
      affiner();
      debutVol(Math.min(5, 2.2 + Math.hypot(x - V.x, z - V.z) * 0.2));
      vol.type = 'local';
    },
    qualite(q) {
      if (q === qualite) return;
      const avant = qualite;
      qualite = q;
      finesse = q === 'eco' ? 1 : Math.min(devicePixelRatio, q === 'max' ? 3 : 2);
      R.setPixelRatio(finesse);
      taille();
      lents = mesures = 0;
      if (q === 'eco')
        for (const i of [2, 3]) {
          jeter(N[i]);
          N[i] = charges[i] = null;
        }
      else if (q === 'max' || avant === 'max') charges[1] = null;
      vie.sale();
      bientot();
      reveiller();
    },
    rayon(km) {
      if (centre && A && largeur(km) > A.km + 0.1) chargerGrand(km);
    },
    ambiance(o) {
      if (o === ambiance) return;
      ambiance = o;
      zoom = 1;
      tire.b = 0;
      if (o !== 'temps' && epoque) changerEpoque(0);
      bientot();
      reveiller();
    },
    lieux(l, noms) {
      liste = l;
      for (const [id, b] of boites)
        if (!noms.includes(id)) {
          b.remove();
          boites.delete(id);
        }
      nommes = noms;
      reperer();
    },
    photographier() {
      if (!pause) image(0);
    },
    nbLieux: () => liste.length,
    epoque: changerEpoque,
    rideau,
    tracer(T) {
      trace = T;
      dessinerTrace();
      if (T) cadrerTrace(T);
    },
    rapprocher,
    reveiller,
    marge(g, b) {
      marge = { gauche: g, bas: b };
      reveiller();
    },
    pause(p) {
      pause = p;
      if (!p) {
        taille();
      }
    },
  };
  return api;
}
