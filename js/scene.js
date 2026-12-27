// La scène 3D : de la Terre vue de l'espace jusqu'au relief réel, sans coupure. 1 unité = 1 km.
// Le lieu choisi est au point 0,0,0 ; x va vers l'est, z vers le sud, y vers le haut.
import * as S from './sources.js';

const Q = window.THREE, RT = 6371, rad = Math.PI / 180, GONFLE = 1.2; // relief un peu accentué
const mel = (a, b, k) => a + (b - a) * k, borne = x => Math.max(0, Math.min(1, x)), doux = x => { x = borne(x); return x * x * x * (x * (x * 6 - 15) + 10); }, pas = (a, b, x) => { x = borne((x - a) / (b - a)); return x * x * (3 - 2 * x); };
const hasard = i => { const s = Math.sin(i * 127.1 + 3) * 43758.5; return s - Math.floor(s); };
const my = la => Math.log(Math.tan(Math.PI / 4 + la * rad / 2)) * 6378.137;

export function creer(toile, etiquettes, voile, { surLieu, surEtat, surLenteur }) {
  const calme = matchMedia('(prefers-reduced-motion: reduce)').matches, tactile = matchMedia('(pointer: coarse)').matches;
  const R = new Q.WebGLRenderer({ canvas: toile, antialias: true });
  let finesse = Math.min(devicePixelRatio, tactile ? 1.6 : 1.75);
  R.setPixelRatio(finesse); R.outputEncoding = Q.sRGBEncoding; R.autoClear = false;
  const cam = new Q.PerspectiveCamera(40, 1, .01, 1e5), loin = new Q.Scene(), pres = new Q.Scene();
  const chargeur = new Q.TextureLoader(); chargeur.setCrossOrigin('anonymous');
  const texture = u => new Promise((ok, ko) => { const m = setTimeout(() => ko(new Error('trop long')), 25000); chargeur.load(u, z => { clearTimeout(m); z.encoding = Q.sRGBEncoding; z.anisotropy = 8; ok(z); }, undefined, () => { clearTimeout(m); ko(new Error('image')); }); });

  // ── la Terre ──
  const terre = new Q.Group(); terre.position.y = -RT; loin.add(terre);
  const UT = { j: { value: null }, n: { value: null }, s: { value: new Q.Vector3(-.45, .75, .5).normalize() }, alt: { value: 1 } };
  const VS = 'varying vec2 u;varying vec3 N,E;void main(){u=uv;vec4 w=modelMatrix*vec4(position,1.);N=normalize(mat3(modelMatrix)*normal);E=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}';
  terre.add(new Q.Mesh(new Q.SphereGeometry(RT, 128, 96), new Q.ShaderMaterial({ uniforms: UT, vertexShader: VS, fragmentShader: 'uniform sampler2D j,n;uniform vec3 s;uniform float alt;varying vec2 u;varying vec3 N,E;void main(){float l=dot(N,s),d=smoothstep(-.12,.3,l);vec3 a=texture2D(j,u).rgb*(.3+1.1*max(l,0.));vec3 c=mix(texture2D(n,u).rgb*1.7,a,d);c+=vec3(.3,.6,1.)*pow(1.-max(dot(N,E),0.),3.)*(.3+d)*alt;gl_FragColor=vec4(c,1.);}' })));
  const air = new Q.Mesh(new Q.SphereGeometry(RT * 1.075, 96, 64), new Q.ShaderMaterial({ uniforms: { o: { value: 1 } }, side: Q.BackSide, transparent: true, depthWrite: false, blending: Q.AdditiveBlending, vertexShader: VS, fragmentShader: 'uniform float o;varying vec3 N,E;void main(){float f=pow(max(-dot(N,E),0.)*2.4,3.);gl_FragColor=vec4(.3,.6,1.,1.)*f*.75*o;}' }));
  air.position.y = -RT; loin.add(air);
  const P = []; for (let i = 0; i < 2200; i++) { const a = hasard(i) * 6.283, b = Math.acos(2 * hasard(i + 3000) - 1); P.push(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); }
  const gE = new Q.BufferGeometry(); gE.setAttribute('position', new Q.Float32BufferAttribute(P, 3));
  const astres = new Q.Points(gE, new Q.PointsMaterial({ color: 0xffffff, size: 1.9, sizeAttenuation: false, transparent: true, depthWrite: false })); loin.add(astres);
  // rotation du globe qui amène un point au sommet, le nord vers le haut de l'écran
  function tourner(la, lo) {
    const a = la * rad, b = (lo + 90) * rad, haut = new Q.Vector3(Math.cos(a) * Math.sin(b), Math.sin(a), Math.cos(a) * Math.cos(b)), sud = new Q.Vector3(Math.sin(a) * Math.sin(b), -Math.cos(a), Math.sin(a) * Math.cos(b));
    return new Q.Quaternion().setFromRotationMatrix(new Q.Matrix4().makeBasis(new Q.Vector3().crossVectors(haut, sud), haut, sud).transpose());
  }

  // ── le sol ──
  const soleil = new Q.DirectionalLight(), voute = new Q.HemisphereLight('#d5e6ff', '#4a463c', .5); pres.add(soleil, voute);
  const JOUR = new Q.Color('#9dc0d8'), NUIT = new Q.Color('#070d22'), ESPACE = new Q.Color('#030509'), brume = pres.fog = new Q.Fog('#9dc0d8', 1, 100);
  const dessin = (n, f) => { const c = document.createElement('canvas'); c.width = c.height = n; f(c.getContext('2d')); return new Q.CanvasTexture(c); };
  const bords = dessin(256, g => { const d = g.createRadialGradient(128, 128, 70, 128, 128, 127); d.addColorStop(0, '#fff'); d.addColorStop(1, '#000'); g.fillStyle = d; g.fillRect(0, 0, 256, 256); });
  const rond = dessin(64, g => { g.fillStyle = '#fff'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); });
  const nuage = dessin(256, g => { for (let i = 0; i < 46; i++) { const a = hasard(i) * 6.28, r = hasard(i + 60) * 62, X = 128 + Math.cos(a) * r * 1.25, Y = 128 + Math.sin(a) * r * .6, z = 22 + hasard(i + 90) * 34, d = g.createRadialGradient(X, Y, 0, X, Y, z); d.addColorStop(0, '#ffffff30'); d.addColorStop(1, '#ffffff00'); g.fillStyle = d; g.fillRect(0, 0, 256, 256); } });
  const nuages = []; for (let i = 0; i < 34; i++) { const s = new Q.Sprite(new Q.SpriteMaterial({ map: nuage, transparent: true, depthWrite: false, depthTest: false, fog: false, opacity: 0 })); s.userData = { h: 1.2 * 60 ** hasard(i), a: hasard(i + 40) * 6.28, r: .12 + hasard(i + 80) * .55, t: .6 + hasard(i + 20) * .9 }; s.renderOrder = 50; s.visible = false; nuages.push(s); pres.add(s); }

  let centre = null, base = 0, nappes = [], A = null, B = null, C = null, limite = null, envergure = 0, pointsLieux = null, liste = [], nommes = [], demande = 0, visee = 0, demEpoque = 0;
  const U = { foyer: { value: new Q.Vector2() }, rv: { value: 0 } }; // l'époque nouvelle s'étend en cercle autour du point regardé
  const place = (la, lo) => { const cs = Math.cos(centre.la * rad); return [(lo - centre.lo) * rad * 6378.137 * cs, -(my(la) - my(centre.la)) * cs]; };
  function hauteurDans(D, x, z) { if (!D) return null; const n = D.n, i = ((x - D.x) / D.t + .5) * (n - 1), j = ((z - D.z) / D.t + .5) * (n - 1); if (i < 0 || j < 0 || i > n - 1 || j > n - 1) return null; const a = Math.min(n - 2, i | 0), b = Math.min(n - 2, j | 0), u = i - a, v = j - b, H = D.H; return mel(mel(H[b * n + a], H[b * n + a + 1], u), mel(H[(b + 1) * n + a], H[(b + 1) * n + a + 1], u), v); }
  const hauteur = (x, z) => hauteurDans(C, x, z) ?? hauteurDans(B, x, z) ?? hauteurDans(A, x, z) ?? A?.plancher ?? 0;

  async function altitudes(couches, la, lo, km, n) {
    for (const c of couches) try {
      const arret = new AbortController(), m = setTimeout(() => arret.abort(), 20000), r = await fetch(S.carre(c, la, lo, km, n, S.ALTITUDES), { signal: arret.signal }).finally(() => clearTimeout(m));
      const b = r.ok && await r.arrayBuffer(); if (!b || b.byteLength !== n * n * 4) continue;
      const v = new Float32Array(b); let bas = Infinity, vides = 0; for (const x of v) if (x > -60 && x < 5000) bas = Math.min(bas, x); else vides++;
      if (vides > n * n * .6) continue;
      for (let i = 0; i < v.length; i++) if (!(v[i] > -60 && v[i] < 5000)) v[i] = bas; // mer et trous : au plus bas
      return v;
    } catch { /* couche suivante */ }
    throw new Error('altitudes');
  }
  function monter(photo, V, n, x, z, km, parent) {
    const t = km * Math.cos(centre.la * rad), g = new Q.PlaneGeometry(t, t, n - 1, n - 1).rotateX(-Math.PI / 2).translate(x, 0, z), p = g.attributes.position, H = new Float32Array(n * n), hp = new Float32Array(n * n), bord = parent ? .06 : .14;
    let bas = Infinity; for (const v of V) bas = Math.min(bas, v);
    const plancher = (bas - base) * GONFLE / 1000;
    for (let i = 0; i < n * n; i++) { const u = i % n / (n - 1), v = Math.floor(i / n) / (n - 1), k = pas(0, bord, Math.min(u, 1 - u, v, 1 - v)); hp[i] = parent ? hauteurDans(parent, p.getX(i), p.getZ(i)) ?? plancher : plancher; H[i] = mel(hp[i], (V[i] - base) * GONFLE / 1000, k); p.setY(i, H[i]); }
    g.computeVertexNormals(); g.setAttribute('hp', new Q.BufferAttribute(hp, 1));
    const u = { ...U, autre: { value: new Q.Vector2() }, /* 1 si l'image montrée n'est pas la photo d'aujourd'hui */ p0: { value: photo }, mB: { value: photo }, pousse: { value: calme ? 1 : 0 }, trou: { value: new Q.Vector3(0, 0, 0) } };
    const m = new Q.MeshStandardMaterial({ map: photo, roughness: 1, transparent: true, /* pour passer après les photos à plat */ polygonOffset: !!parent, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    m.onBeforeCompile = h => {
      Object.assign(h.uniforms, u);
      h.vertexShader = 'attribute float hp;uniform float pousse;varying vec2 sol;\n' + h.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=vec3(position);transformed.y=mix(hp,position.y,pousse);sol=position.xz;');
      h.fragmentShader = 'uniform sampler2D p0,mB;uniform vec2 foyer,autre;uniform float rv;uniform vec3 trou;varying vec2 sol;\n' + h.fragmentShader.replace('#include <map_fragment>', 'if(abs(sol.x-trou.x)<trou.z&&abs(sol.y-trou.y)<trou.z)discard;float kk=rv>0.?1.-smoothstep(rv*.9,rv,distance(sol,foyer)):0.;vec4 c0=texture2D(p0,vUv);c0.rgb=mix(c0.rgb,vec3(.33,.37,.376),smoothstep(.88,.99,min(c0.r,min(c0.g,c0.b))));vec4 ca=texture2D(map,vUv),cb=texture2D(mB,vUv);vec4 cc=mix(mix(c0,ca,ca.a*autre.x),mix(c0,cb,cb.a*autre.y),kk);cc.a=1.;cc.rgb+=vec3(1.,.92,.75)*kk*(1.-kk)*3.;diffuseColor*=mapTexelToLinear(cc);');
    };
    const o = new Q.Mesh(g, m); o.frustumCulled = false; pres.add(o);
    return { o, m, u, H, n, x, z, t, km, plancher, photo, epoques: { 0: photo } };
  }
  function jeter(D) { if (!D) return; pres.remove(D.o); D.o.geometry.dispose(); D.m.dispose(); Object.values(D.epoques).forEach(z => z.dispose()); }
  const troue = (D, E) => { if (D) D.u.trou.value.set(E ? E.x : 0, E ? E.z : 0, E ? E.t * .485 : 0); };

  function vider() {
    for (const n of nappes) { pres.remove(n); n.geometry.dispose(); n.material.map.dispose(); n.material.dispose(); }
    [A, B, C].forEach(jeter); nappes = []; A = B = C = null; if (limite) { pres.remove(limite); limite.geometry.dispose(); limite = null; } envergure = 0; base = 0;
    if (pointsLieux) { pres.remove(pointsLieux); pointsLieux.geometry.dispose(); pointsLieux = null; } epoque = 0; U.rv.value = 0;
  }
  const versPoint = (x, z) => { const cs = Math.cos(centre.la * rad), y = my(centre.la) - z / cs; return [(2 * Math.atan(Math.exp(y / 6378.137)) - Math.PI / 2) / rad, centre.lo + x / (rad * 6378.137 * cs)]; };

  // Le détail (bâtiments) autour du point regardé
  async function detailler(x, z) {
    const moi = ++visee, dem = demande, [la, lo] = versPoint(x, z), nC = tactile ? 420 : 512;
    const lire = async (km, n, px) => { const [photo, V] = await Promise.all([texture(S.carre(S.EPOQUES[0][1], la, lo, km, px)), altitudes([S.LASER, S.TERRAIN], la, lo, km, n)]); return { photo, V, km, n }; };
    const lB = lire(6.5, 320, 2048), lC = lire(1.7, nC, 2048); lC.catch(() => {});
    const poser = (l, parent) => { if (!A && !B) base = l.V[l.n * (l.n >> 1) + (l.n >> 1)]; return monter(l.photo, l.V, l.n, x, z, l.km, parent); };
    try { const l = await lB; if (moi !== visee || dem !== demande) return; await grand; if (moi !== visee || dem !== demande) return; const nB = poser(l, A); jeter(B); jeter(C); C = null; B = nB; troue(A, B); troue(B, null); } catch { if (moi === visee) surEtat('detail'); }
    try { const l = await lC; if (moi !== visee || dem !== demande) return; const nC2 = poser(l, B || A); jeter(C); C = nC2; troue(B || A, C); reperer(); reveiller(); if (epoque) changerEpoque(epoque, true); } catch { if (moi === visee) surEtat('detail'); }
  }
  // Hors de France, l'image de l'IGN est toute blanche : on la remplace par un gris de brume (même règle dans le relief, plus haut).
  function sansBlanc(z) {
    const c = document.createElement('canvas'), n = c.width = c.height = z.image.width, g = c.getContext('2d'); g.drawImage(z.image, 0, 0); const d = g.getImageData(0, 0, n, n), p = d.data;
    for (let i = 0; i < p.length; i += 4) if (p[i] > 252 && p[i + 1] > 252 && p[i + 2] > 252) { p[i] = 84; p[i + 1] = 94; p[i + 2] = 96; }
    g.putImageData(d, 0, 0); const t2 = new Q.CanvasTexture(c); t2.encoding = Q.sRGBEncoding; t2.anisotropy = 8; z.dispose(); return t2;
  }
  let grand = Promise.resolve();
  function preparerSol(km) {
    const moi = demande, { la, lo } = centre, cs = Math.cos(la * rad);
    const nappe = (w, rang) => texture(S.carre(S.EPOQUES[0][1], la, lo, w, 1024)).then(z => { if (moi !== demande) return z.dispose(); z = sansBlanc(z); const m = new Q.Mesh(new Q.PlaneGeometry(w * cs, w * cs).rotateX(-Math.PI / 2), new Q.MeshBasicMaterial({ map: z, alphaMap: bords, transparent: true, depthWrite: false, depthTest: false, opacity: 0 })); m.renderOrder = rang - 20; m.userData = { w: w * cs, v: 0 }; nappes.push(m); pres.add(m); reveiller(); });
    const premiere = nappe(600, 0); nappe(110, 1).catch(() => {});
    chargerGrand(km);
    fetch(S.contour(la, lo)).then(r => r.json()).then(j => { if (moi !== demande || !j[0]) return; const g = j[0].contour; nomCommune = j[0].nom; anneau = g.type === 'Polygon' ? g.coordinates[0] : g.coordinates.map(q => q[0]).sort((a, b) => b.length - a.length)[0]; tracer(); surEtat('commune'); }).catch(() => {});
    return premiere;
  }
  const largeur = km => Math.max(26, 2.4 * km / Math.cos(centre.la * rad));
  function chargerGrand(km) {
    const moi = demande, { la, lo } = centre;
    grand = (async () => {
      const w = largeur(km), [photo, V] = await Promise.all([texture(S.carre(S.EPOQUES[0][1], la, lo, w, 2048)), altitudes([S.TERRAIN], la, lo, w, 256)]);
      if (moi !== demande) return; base = V[128 * 256 + 128]; const n = monter(photo, V, 256, 0, 0, w, null); jeter(A); A = n; if (B) troue(A, B); tracer(); reperer(); if (epoque) changerEpoque(epoque, true); reveiller();
    })().catch(() => { if (moi === demande) surEtat('sol'); });
  }
  let anneau = null, nomCommune = '';
  function tracer() {
    if (!anneau || !centre) return; if (limite) { pres.remove(limite); limite.geometry.dispose(); }
    const pasP = Math.max(1, Math.floor(anneau.length / 400)), Z = anneau.filter((_, i) => i % pasP === 0).map(([lo, la]) => { const [x, z] = place(la, lo); return new Q.Vector3(x, (hauteurDans(A, x, z) ?? A?.plancher ?? 0) + .02, z); });
    if (Z.length < 4) return; envergure = Math.max(...Z.map(v => Math.hypot(v.x, v.z)));
    limite = new Q.Mesh(new Q.TubeGeometry(new Q.CatmullRomCurve3(Z, true), Math.min(1600, Z.length * 4), Math.max(.012, envergure * .009), 6, true), new Q.MeshBasicMaterial({ color: '#fff', transparent: true, opacity: 0, fog: false, depthTest: false })); limite.renderOrder = 30; limite.frustumCulled = false; pres.add(limite);
  }
  function reperer() {
    if (pointsLieux) { pres.remove(pointsLieux); pointsLieux.geometry.dispose(); pointsLieux.material.dispose(); pointsLieux = null; }
    if (!centre) return; const X = [], K = [], c = new Q.Color();
    for (const l of liste) { const [x, z] = place(l.la, l.lo); l.p = new Q.Vector3(x, hauteur(x, z) + .012, z); X.push(l.p.x, l.p.y, l.p.z); c.set(l.couleur).convertSRGBToLinear(); K.push(c.r, c.g, c.b); }
    if (!X.length) return; const g = new Q.BufferGeometry(); g.setAttribute('position', new Q.Float32BufferAttribute(X, 3)); g.setAttribute('color', new Q.Float32BufferAttribute(K, 3));
    pointsLieux = new Q.Points(g, new Q.PointsMaterial({ size: 11 * finesse, sizeAttenuation: false, map: rond, vertexColors: true, transparent: true, alphaTest: .4, depthTest: false, fog: false })); pointsLieux.renderOrder = 40; pointsLieux.frustumCulled = false; pres.add(pointsLieux); reveiller();
  }

  // ── époques ──
  let epoque = 0;
  const blanche = z => { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.drawImage(z.image, 0, 0, 16, 16); const d = g.getImageData(0, 0, 16, 16).data; let a = 255, b = 0; for (let i = 0; i < d.length; i += 4) { a = Math.min(a, d[i]); b = Math.max(b, d[i]); } return b - a < 4; };
  async function changerEpoque(i, silence) {
    const moi = ++demEpoque, dem = demande, D = [A, B, C].filter(Boolean); if (!D.length) return 'attente';
    const T = await Promise.all(D.map(async d => { if (d.epoques[i]) return true; const [la, lo] = versPoint(d.x, d.z); try { const z = await texture(S.carre(S.EPOQUES[i][1], la, lo, d.km, 1024, S.EPOQUES[i][2])); if (blanche(z)) { z.dispose(); return false; } d.epoques[i] = z; return true; } catch { return null; } }));
    if (moi !== demEpoque || dem !== demande) return 'ancien';
    if (!T.includes(true)) return T.includes(null) ? 'panne' : 'vide';
    U.foyer.value.set(V.x, V.z); // chaque carré garde sa photo d'aujourd'hui si l'époque lui manque
    for (const d of D) { if (U.rv.value > 0) d.m.map = d.u.mB.value; d.u.mB.value = d.epoques[i] || d.photo; }
    U.rv.value = silence || calme ? 1e4 : .001; epoque = i; reveiller(); return 'ok';
  }

  // ── caméra et voyages ──
  const LOIN = () => 17500 * (H > L ? 1.35 : 1);
  let L = 1, H = 1, t = 0, nuit = 0, ambiance = 'explorer', vol = null, tour = 0, marge = { gauche: 0, bas: 0 }, mG = 0, mB = 0, zoom = 1, tire = { a: 0, b: 0 }, serre = false;
  const V = { d: 17500 * 3, i: 0, a: 0, x: 0, z: 0, y: 0 }, cible = { x: 0, z: 0 };
  const REGLAGE = { explorer: [1.25, 60, .05], commune: [3, 46, 0], ciel: [1.7, 84, .4], temps: [1.6, 45, .02] };
  function but() {
    if (!centre) return { d: LOIN(), i: 0, a: 0, x: 0, z: 0, y: 0 };
    let [d, i, y] = REGLAGE[ambiance]; if (serre && ambiance === 'explorer') d *= .5; if (ambiance === 'commune' && envergure) d = Math.max(2, Math.min(90, envergure * 3.4));
    const x = ambiance === 'commune' ? 0 : cible.x, z = ambiance === 'commune' ? 0 : cible.z, dd = Math.max(.15, Math.min(400, d * zoom * (H > L ? 1.35 : 1)));
    return { d: dd, i: Math.max(4, Math.min(86, i + tire.b)) * rad, a: (calme ? 0 : t * .06) + tire.a, x, z, y: (hauteurDans(A, x, z) ?? 0) + y };
  }
  const debutVol = (duree, fin) => new Promise(ok => { vol = { t: 0, attendu: 0, duree: calme ? .001 : duree, dep: { ...V }, q0: terre.quaternion.clone(), fin: () => { fin?.(); ok(); } }; reveiller(); });
  function avancer(dt) {
    const G = but();
    if (!vol) {
      const k = calme ? 1 : 1 - Math.exp(-dt * 1.9); V.d = Math.exp(mel(Math.log(V.d), Math.log(G.d), k)); for (const c of ['i', 'x', 'z', 'y']) V[c] = mel(V[c], G[c], k); V.a = centre ? G.a : mel(V.a, 0, k);
      if (!centre) { tour += dt * .09; terre.quaternion.copy(tourner(Math.max(-60, Math.min(70, 28 + tire.b * .6)), 2.5 + Math.sin(tour) * 38 - tire.a * 57)); }
      return;
    }
    if (vol.type === 'plongee' && vol.duree > 1 && vol.attendu < 6 && ((V.d < 90 && !A) || (V.d < 7 && !B))) { vol.attendu += dt; dt *= .15; } // ralentir plutôt que montrer une image floue
    vol.t += dt; const s = borne(vol.t / vol.duree), D = vol.dep;
    if (vol.type === 'plongee') { const k = doux(s), z = pas(.78, 1, k); terre.quaternion.copy(vol.q0).slerp(tourner(centre.la, centre.lo), pas(0, .34, s)); V.d = Math.exp(mel(Math.log(D.d), Math.log(G.d), k)); V.i = mel(0, G.i, z); V.a = G.a * z; V.x = V.z = 0; V.y = G.y * z; }
    else if (vol.type === 'montee') { const k = doux(s); V.d = Math.exp(mel(Math.log(D.d), Math.log(vol.haut), k)); V.i = D.i * (1 - pas(0, .5, k)); V.a = D.a * (1 - k); V.x = D.x * (1 - k); V.z = D.z * (1 - k); V.y = D.y * (1 - k); }
    else { const k = doux(s), saut = Math.sin(Math.PI * k) * Math.min(12, Math.hypot(G.x - D.x, G.z - D.z) * .45); V.d = Math.exp(mel(Math.log(D.d), Math.log(G.d), k)) + saut; V.i = mel(D.i, G.i, k); V.a = mel(D.a, G.a, k); V.x = mel(D.x, G.x, k); V.z = mel(D.z, G.z, k); V.y = mel(D.y, G.y, k); }
    if (s >= 1) { const f = vol.fin; vol = null; f(); }
  }

  const plat = new Q.Color();
  function image(dt) {
    avancer(dt); const lisse = calme ? 1 : 1 - Math.exp(-dt * 3); mG = mel(mG, marge.gauche, lisse); mB = mel(mB, marge.bas, lisse);
    nuit = mel(nuit, centre && ambiance === 'ciel' && !vol ? 1 : 0, calme ? 1 : 1 - Math.exp(-dt * 1.4));
    const si = Math.sin(V.i), co = Math.cos(V.i), sa = Math.sin(V.a), ca = Math.cos(V.a);
    cam.position.set(V.x + V.d * si * sa, V.y + V.d * co, V.z + V.d * si * ca); cam.up.set(-co * sa, si, -co * ca);
    if (centre && V.d < 40) { const sol = hauteur(cam.position.x, cam.position.z) + .03 + nuit * .25; if (cam.position.y < sol) cam.position.y = sol; } // ne jamais passer sous le sol
    cam.lookAt(V.x, V.y, V.z); cam.setViewOffset(L, H, -mG / 2, mB / 2 - nuit * (H - mB) * .26, L, H); // la nuit, on regarde plus haut
    const alt = Math.max(.02, cam.position.y - V.y), sol = 1 - pas(25, 400, V.d);
    const fond = ESPACE.clone().lerp(JOUR.clone().lerp(NUIT, nuit), sol); R.setClearColor(fond); R.clear();
    astres.position.copy(cam.position); astres.scale.setScalar(V.d * 4 + 9000); astres.material.opacity = Math.max(1 - sol, nuit);
    UT.alt.value = 1 - sol; air.material.uniforms.o.value = 1 - pas(.2, 1, sol);
    cam.near = Math.max(alt * .2, .05); cam.far = V.d * 7 + 20000; cam.updateProjectionMatrix(); terre.visible = V.d > 30; R.render(loin, cam);
    if (!centre || V.d > 4000) { placer(false); voile.style.opacity = 0; return; }
    const h = t * .05 + 1; soleil.position.set(Math.cos(h), .72 + .2 * Math.sin(h * .6), Math.sin(h)).normalize(); soleil.color.set('#fff1d8').lerp(new Q.Color('#7f9dff'), nuit); soleil.intensity = mel(1.25, .26, nuit); voute.intensity = mel(.5, .07, nuit);
    plat.copy(soleil.color).multiplyScalar(soleil.intensity * soleil.position.y).add(voute.color.clone().multiplyScalar(voute.intensity)); // les photos à plat reçoivent la même lumière que le relief
    for (const n of nappes) { const w = n.userData.w; n.userData.v = calme ? 1 : Math.min(1, n.userData.v + dt * 1.6); n.position.y = A ? A.plancher : 0; n.material.opacity = pas(w * 7, w * 2.2, V.d) * n.userData.v; n.material.color.copy(plat); }
    for (const D of [A, B, C]) if (D) { D.u.autre.value.set(D.m.map === D.photo ? 0 : 1, D.u.mB.value === D.photo ? 0 : 1); D.u.pousse.value = calme ? 1 : Math.min(1, D.u.pousse.value + dt * .9); D.o.visible = D === A || V.d < D.t * 14; }
    troue(A, B?.o.visible ? B : B ? null : C); troue(B, C?.o.visible ? C : null);
    if (limite) { limite.material.opacity = mel(limite.material.opacity, ambiance === 'commune' && !vol ? .7 + .3 * Math.sin(t * 3) : 0, calme ? 1 : 1 - Math.exp(-dt * 5)); limite.visible = limite.material.opacity > .01; }
    if (U.rv.value > 0) { U.rv.value *= 1 + dt * 2.6; U.rv.value += dt * .25; if (U.rv.value > (A ? A.t : 30)) { for (const D of [A, B, C]) if (D) D.m.map = D.u.mB.value; U.rv.value = 0; } }
    if (pointsLieux) { pointsLieux.visible = ambiance === 'explorer' && !vol && V.d < 400; }
    brume.color.copy(fond); brume.near = V.d * 1.6 + 4; brume.far = V.d < 12 ? V.d * 5 + 45 : 1e6;
    let blanc = 0; for (const s of nuages) { const u = s.userData, e = alt - u.h, w = vol && vol.type !== 'local' ? pas(0, u.h * .35, e) * (1 - pas(u.h * 2, u.h * 9, alt)) : 0; s.visible = w > .01; if (s.visible) { const r = u.r * u.h; s.position.set(Math.cos(u.a) * r, u.h, Math.sin(u.a) * r); s.scale.set(u.h * u.t * 1.7, u.h * u.t, 1); s.material.opacity = w * (u.r < .3 ? .3 : .6); } if (vol && Math.abs(e) < u.h * .18 && u.r < .3) blanc = Math.max(blanc, .16 * (1 - Math.abs(e) / (u.h * .18))); } voile.style.opacity = blanc;
    R.clearDepth(); cam.near = Math.max(V.d * .02, .002); cam.far = V.d * 6 + 900; cam.updateProjectionMatrix(); R.render(pres, cam); placer(true);
  }

  // ── étiquettes ──
  const boites = new Map(), v3 = new Q.Vector3(); let ecran = [];
  function placer(oui) {
    const vus = oui && !vol && ambiance === 'explorer', pris = [[L - 120, 0, L, 250]]; ecran = []; // sous les boutons de vue, pas d'étiquette
    if (vus) for (const l of liste) { if (!l.p) continue; v3.copy(l.p).project(cam); if (v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05) ecran.push({ l, x: (v3.x + 1) / 2 * L, y: (1 - v3.y) / 2 * H }); }
    for (const id of nommes) {
      let e = boites.get(id); const p = ecran.find(q => q.l.id === id); if (!e && p) { e = document.createElement('div'); e.className = 'rep'; e.append(document.createElement('span')); e.firstChild.textContent = p.l.nom; etiquettes.append(e); boites.set(id, e); e.w = e.firstChild.offsetWidth; } if (!e) continue;
      const b = p && [p.x - e.w / 2 - 4, p.y - 86, p.x + e.w / 2 + 4, p.y - 44], ok = b && b[0] > mG && b[2] < L && b[1] > 70 && p.y < H - mB && !pris.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      if (ok) { pris.push(b); p.boite = b; e.style.transform = `translate(${p.x}px,${p.y}px)`; } e.style.opacity = ok ? 1 : 0;
    }
    if (!vus) for (const e of boites.values()) e.style.opacity = 0;
  }
  function touche(x, y) { const b = ecran.find(p => p.boite && x > p.boite[0] && x < p.boite[2] && y > p.boite[1] && y < p.boite[3]); if (b) return b.l.id; const q = ecran.map(p => [Math.hypot(p.x - x, p.y - y), p.l.id]).sort((a, c) => a[0] - c[0])[0]; return q && q[0] < 24 ? q[1] : null; }

  // ── gestes : tourner, pencher, rapprocher, toucher un lieu ──
  const doigts = new Map(); let bouge = 0, ecart = 0;
  toile.addEventListener('pointerdown', e => { doigts.set(e.pointerId, [e.clientX, e.clientY]); toile.setPointerCapture(e.pointerId); if (doigts.size === 1) bouge = 0; ecart = 0; reveiller(); });
  toile.addEventListener('pointermove', e => {
    const p = doigts.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; doigts.set(e.pointerId, [e.clientX, e.clientY]); bouge += Math.abs(dx) + Math.abs(dy); reveiller();
    if (doigts.size === 1) { tire.a -= dx * .006; tire.b = Math.max(-58, Math.min(30, tire.b - dy * .16)); }
    else { const [a, b] = [...doigts.values()], n = Math.hypot(a[0] - b[0], a[1] - b[1]); if (ecart) rapprocher(ecart / n); ecart = n; }
  });
  toile.addEventListener('pointerup', e => { if (doigts.size === 1 && bouge < 8) { const r = toile.getBoundingClientRect(), id = touche(e.clientX - r.left, e.clientY - r.top); if (id) surLieu(id); } doigts.delete(e.pointerId); ecart = 0; });
  toile.addEventListener('pointercancel', e => { doigts.delete(e.pointerId); ecart = 0; });
  toile.addEventListener('wheel', e => { e.preventDefault(); rapprocher(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * .004)); }, { passive: false });
  function rapprocher(k) { if (!centre) return; const d = V.d * k; if ((k > 1 && d > 300) || (k < 1 && d < .15)) return; zoom = Math.max(.1, Math.min(250, zoom * k)); reveiller(); }

  // ── boucle : en pause écran caché, plan affiché, ou sans geste depuis 40 secondes ──
  let marche = false, avant = 0, actif = 0, pause = false, lents = 0, mesures = 0;
  function reveiller() { actif = performance.now(); if (!marche && !pause) { marche = true; avant = 0; requestAnimationFrame(boucle); } }
  function boucle(z) {
    if (pause || document.hidden || (!vol && z - actif > (calme ? 1500 : 40000))) { marche = false; return; }
    const ecoule = avant ? z - avant : 16; avant = z; const dt = Math.min(.06, ecoule / 1000); t += dt; if (vol && (A || V.d > 90)) vol.t += Math.min(.3, ecoule / 1000) - dt; // un appareil lent saute des images, son vol ne dure pas plus longtemps
    image(dt);
    if (ecoule < 400) { mesures++; if (ecoule > 42) lents++; if (mesures >= 90) { if (lents > 55) { if (finesse > .8) { finesse = finesse > 1 ? 1 : .75; R.setPixelRatio(finesse); taille(); } else surLenteur(); } mesures = lents = 0; } }
    requestAnimationFrame(boucle);
  }
  addEventListener('pointerdown', () => reveiller());
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reveiller(); });
  function taille() { L = toile.clientWidth || 1; H = toile.clientHeight || 1; R.setSize(L, H, false); cam.aspect = L / H; cam.fov = H > L ? 46 : 40; reveiller(); }
  new ResizeObserver(taille).observe(toile);
  toile.addEventListener('webglcontextlost', e => { e.preventDefault(); surEtat('perdue'); });

  const prete = Promise.all([texture('images/terre.jpg'), texture('images/nuit.jpg')]).then(([a, b]) => { UT.j.value = a; UT.n.value = b; taille(); });
  let enVoyage = 0;
  const api = {
    prete, get nomCommune() { return nomCommune; }, etat: () => ({ vol: !!vol, d: V.d, sol: [A, B, C].map(Boolean), epoque, centre }),
    async aller(e, km, rapide) { // voyage vers un nouvel endroit ; rend faux si un autre voyage l'a remplacé
      const moi = ++enVoyage; await prete; if (moi !== enVoyage) return false;
      liste = []; nommes = []; boites.forEach(b => b.remove()); boites.clear(); serre = false;
      if (centre && V.d < 3500) { const p = debutVol(3.2); Object.assign(vol, { type: 'montee', haut: 4200 }); await p; if (moi !== enVoyage) return false; }
      demande++; visee++; vider(); anneau = null; nomCommune = ''; centre = { la: e.la, lo: e.lo }; zoom = 1; tire = { a: calme ? 0 : -t * .06, b: 0 }; cible.x = cible.z = 0; V.x = V.z = V.y = 0; if (rapide) V.d = 6000;
      const premiere = preparerSol(km); detailler(0, 0);
      await Promise.race([premiere.catch(() => {}), new Promise(r => setTimeout(r, 2500))]); if (moi !== enVoyage) return false;
      const p = debutVol(rapide ? 5.5 : 8); vol.type = 'plongee'; await p; if (moi !== enVoyage) return false; if (cible.x || cible.z) detailler(cible.x, cible.z); return true;
    },
    passer() { if (vol) vol.t = vol.duree; reveiller(); },
    async espace() { const moi = ++enVoyage; liste = []; nommes = []; boites.forEach(b => b.remove()); boites.clear(); if (centre) { const p = debutVol(4.5); Object.assign(vol, { type: 'montee', haut: LOIN() }); await p; if (moi !== enVoyage) return; } demande++; visee++; vider(); centre = null; tour = 0; tire = { a: 0, b: 0 }; zoom = 1; reveiller(); },
    viser(l) { // aller regarder un lieu des environs de près
      if (!centre) return; const [x, z] = l ? place(l.la, l.lo) : [0, 0]; serre = !!l; if (Math.hypot(x - cible.x, z - cible.z) < .02) { zoom = 1; reveiller(); return; }
      cible.x = x; cible.z = z; zoom = 1; tire.b = 0; if (vol && vol.type !== 'local') return; detailler(x, z); debutVol(Math.min(5, 2.2 + Math.hypot(x - V.x, z - V.z) * .2)); vol.type = 'local';
    },
    rayon(km) { if (centre && A && largeur(km) > A.km + .1) chargerGrand(km); },
    ambiance(o) { if (o === ambiance) return; ambiance = o; zoom = 1; tire.b = 0; if (o !== 'temps' && epoque) changerEpoque(0); reveiller(); },
    lieux(l, noms) { liste = l; for (const [id, b] of boites) if (!noms.includes(id)) { b.remove(); boites.delete(id); } nommes = noms; reperer(); },
    nbLieux: () => liste.length, epoque: changerEpoque, rapprocher, reveiller, marge(g, b) { marge = { gauche: g, bas: b }; reveiller(); }, pause(p) { pause = p; if (!p) { taille(); } },
  };
  return api;
}
