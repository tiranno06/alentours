// Ce qui rend la scène vivante : soleil à l'heure choisie et ombres, marche à pied, survol, mesures, eau, météo.
// « M » est la scène (scene.js) : ses mesures sont en kilomètres, x vers l'est, z vers le sud, y vers le haut.
export function completer(M) {
  const { Q, R, S, pres, V, cible } = M,
    mel = (a, b, k) => a + (b - a) * k,
    borne = x => Math.max(0, Math.min(1, x)),
    pas = (a, b, x) => {
      x = borne((x - a) / (b - a));
      return x * x * (3 - 2 * x);
    };
  const jeter = o => {
    if (o) {
      pres.remove(o);
      o.geometry.dispose();
      o.material.dispose();
    }
  };
  let soleil = null,
    sale = true,
    ombreEn = null,
    survol = null,
    trait = null,
    points = null,
    niveau = null,
    nappe = null,
    rivieres = null,
    meteo = null,
    chute = null,
    touches = new Set(),
    sol = null,
    eauDem = 0;
  R.shadowMap.enabled = true;
  R.shadowMap.type = Q.PCFSoftShadowMap;
  R.shadowMap.autoUpdate = false;

  // L'eau : couleur sombre, reflets qui bougent. Le même habit pour les rivières et pour la montée des eaux.
  const UE = {
    t: { value: 0 },
    s: { value: new Q.Vector3(0, 1, 0) },
    jour: { value: 1 },
    fc: { value: new Q.Color() },
    fn: { value: 1 },
    ff: { value: 1e6 },
  };
  const eau = opacite =>
    new Q.ShaderMaterial({
      uniforms: { ...UE, o: { value: opacite } },
      transparent: true,
      depthWrite: false,
      side: Q.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -8,
      vertexShader: 'varying vec3 p;void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}',
      fragmentShader:
        'uniform float t,o,jour,fn,ff;uniform vec3 s,fc;varying vec3 p;float b(vec2 q){return sin(q.x+t*1.3)*sin(q.y*1.3-t)+.5*sin(q.x*2.3-q.y*1.7+t*1.9);}void main(){vec3 e=cameraPosition-p;float d=length(e);e/=d;float k=clamp(d*1.2,.02,3.);vec2 q=p.xz/k*42.;float f=.11*(1.-smoothstep(0.,6.,d));vec3 n=normalize(vec3((b(q)-b(q+vec2(.4,0.)))*f*2.,1.,(b(q)-b(q+vec2(0.,.4)))*f*2.));float fr=pow(1.-max(dot(e,n),0.),3.);float br=pow(max(dot(reflect(-e,n),s),0.),90.);vec3 c=mix(vec3(.07,.2,.26),vec3(.55,.7,.8),fr*.8)*(.15+.85*jour)+vec3(1.,.93,.78)*br*.9*jour;gl_FragColor=vec4(mix(c,fc,smoothstep(fn,ff,d)),mix(o,1.,fr*.5));}',
    });

  const vie = {
    bati: [],
    pied: null,
    capture: false,
    get actif() {
      return !!survol || !!(vie.pied && (touches.size || vie.pied.but)) || !!(meteo && (meteo.pluie || meteo.neige));
    },
    sale() {
      sale = true;
      M.reveiller();
    },
    vider() {
      eauDem++;
      jeter(nappe);
      jeter(rivieres);
      nappe = rivieres = null;
      vie.bati = [];
      vie.dessinerPoints([]);
      vie.pied = null;
      survol = null;
      sol = null;
      niveau = null;
      touches.clear();
      sale = true;
    },

    // ── soleil et ombres ── { h, az } en degrés, ou null pour la lumière de tous les jours
    soleil(p) {
      soleil = p;
      sale = true;
      M.reveiller();
    },
    fond(c) {
      if (soleil) {
        c.lerp(new Q.Color('#070d22'), pas(1, -9, soleil.h));
        c.lerp(new Q.Color('#d98a55'), 0.45 * pas(-6, 0, soleil.h) * pas(12, 3, soleil.h));
      }
      if (meteo) c.lerp(new Q.Color('#7d8790'), 0.75 * meteo.gris);
      return c;
    },
    pente: l => Math.max(0, l.position.clone().sub(l.target.position).normalize().y),
    eclairer(l, v) {
      const k = (meteo ? 1 - 0.75 * meteo.gris : 1) * (vie.pied ? 0.72 : 1);
      if (!soleil) {
        if (l.castShadow) {
          l.castShadow = false;
          l.target.position.set(0, 0, 0);
          l.target.updateMatrixWorld();
        }
        l.intensity *= k;
        UE.s.value.copy(l.position).normalize();
        UE.jour.value = v.intensity / 0.5;
        return;
      }
      const a = soleil.az * M.rad,
        h = soleil.h * M.rad,
        d = new Q.Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h)),
        jour = pas(-7, 6, soleil.h),
        r = Math.max(0.12, Math.min(9, V.d * 1.5));
      l.color.set('#ff9d57').lerp(new Q.Color('#fff4e2'), pas(1, 22, soleil.h));
      l.intensity = 1.5 * pas(-0.5, 7, soleil.h) * k;
      v.intensity = mel(0.1, 0.52, jour);
      if (d.y < 0.02) d.y = 0.02;
      d.normalize();
      UE.s.value.copy(d);
      UE.jour.value = jour;
      const loin =
        !ombreEn || Math.hypot(ombreEn.x - V.x, ombreEn.z - V.z) > ombreEn.r * 0.3 || r > ombreEn.r * 1.1 || r < ombreEn.r * 0.45;
      if (loin) {
        ombreEn = { x: V.x, z: V.z, y: V.y, r: r * 1.35 };
        sale = true;
      }
      const e = ombreEn,
        D = e.r * 2 + 6;
      l.target.position.set(e.x, e.y, e.z);
      l.position.copy(l.target.position).addScaledVector(d, D);
      l.target.updateMatrixWorld();
      l.castShadow = l.intensity > 0.02;
      if (!sale || !l.castShadow) return; // les ombres ne sont recalculées que si quelque chose a changé
      const c = l.shadow.camera,
        n = M.qualite === 'eco' ? 1024 : M.qualite === 'max' ? 4096 : 2048;
      if (l.shadow.mapSize.x !== n) {
        l.shadow.mapSize.set(n, n);
        l.shadow.map?.dispose();
        l.shadow.map = null;
      }
      c.left = c.bottom = -e.r;
      c.right = c.top = e.r;
      c.near = 0.1;
      c.far = D * 2;
      c.updateProjectionMatrix();
      l.shadow.normalBias = ((e.r * 2) / n) * 1.4;
      l.shadow.bias = -0.0004;
      l.shadow.radius = 1.5;
      R.shadowMap.needsUpdate = true;
      sale = [M.A, ...M.N].some(x => x && x.u.pousse.value < 1);
    },

    // ── survol : d'un lieu à l'autre, en tournant ──
    survol(oui) {
      survol = oui ? { L: M.liste.filter(l => l.nom).slice(0, 12), i: 0, t: 99 } : null;
      M.reveiller();
      return survol?.L.length;
    },
    finSurvol() {
      if (survol) {
        survol = null;
        document.dispatchEvent(new Event('fin-survol'));
      }
    },

    // ── à pied ──
    async marcher(oui) {
      touches.clear();
      if (!oui) {
        if (vie.pied) {
          cible.x = vie.pied.x;
          cible.z = vie.pied.z;
          V.d = 0.12;
          V.i = 1;
        }
        vie.pied = null;
        M.bientot();
        M.reveiller();
        return true;
      }
      if (!M.centre) return false;
      const dem = M.demande,
        x0 = cible.x,
        z0 = cible.z;
      if (!(await terrainNu(x0, z0)) || dem !== M.demande) return false;
      let [x, z] = [x0, z0];
      for (let r = 0; r < 0.12 && mur(x, z); r += 0.003)
        for (let a = 0; a < 6.28; a += 0.5)
          if (!mur(x0 + Math.cos(a) * r, z0 + Math.sin(a) * r)) {
            x = x0 + Math.cos(a) * r;
            z = z0 + Math.sin(a) * r;
            break;
          }
      vie.pied = { x, z, y: au(x, z) + 0.0035, a: V.a, b: 0.02, but: null };
      M.bientot();
      M.reveiller();
      return true;
    },
    touche(k, oui) {
      if (oui) {
        touches.add(k);
        if (vie.pied) vie.pied.but = null;
      } else touches.delete(k);
      M.reveiller();
    },
    tourner(dx, dy) {
      const p = vie.pied,
        e = 1.1 / M.H;
      p.a += dx * e;
      p.b = Math.max(-1.2, Math.min(1.2, p.b + dy * e));
      M.reveiller();
    },
    avancer(dt) {
      const p = vie.pied;
      if (survol && !M.vol) {
        M.tourne(dt * 0.16);
        survol.t += dt;
        if (survol.t > 11) {
          survol.t = 0;
          const l = survol.L[survol.i++ % Math.max(1, survol.L.length)];
          if (l) {
            M.viser(l);
            survol.t = 0;
            document.dispatchEvent(new CustomEvent('survol', { detail: l }));
          }
        }
        M.reveiller();
      }
      if (!p) return false;
      if (touches.has('g')) p.a += dt * 1.4;
      if (touches.has('d')) p.a -= dt * 1.4;
      let v = touches.has('h') ? 1 : touches.has('b') ? -0.6 : 0,
        a = p.a;
      if (p.but) {
        const dx = p.but.x - p.x,
          dz = p.but.z - p.z;
        if (Math.hypot(dx, dz) < 0.001) p.but = null;
        else {
          a = Math.atan2(-dx, -dz);
          v = 1;
        }
      }
      if (v) {
        const l = dt * 0.0038 * v,
          nx = p.x - Math.sin(a) * l,
          nz = p.z - Math.cos(a) * l; // environ 4 m par seconde ; on glisse le long des murs
        if (!mur(nx, nz)) {
          p.x = nx;
          p.z = nz;
        } else if (!mur(nx, p.z)) p.x = nx;
        else if (!mur(p.x, nz)) p.z = nz;
        else p.but = null;
        if (p.x !== cible.x || p.z !== cible.z) {
          cible.x = p.x;
          cible.z = p.z;
          if (!sol || Math.max(Math.abs(p.x - sol.x), Math.abs(p.z - sol.z)) > sol.t * 0.3) terrainNu(p.x, p.z);
          if (!p.dernier || Math.hypot(p.x - p.dernier[0], p.z - p.dernier[1]) > 0.02) {
            p.dernier = [p.x, p.z];
            M.bientot();
          }
        }
      }
      p.y = mel(p.y, au(p.x, p.z) + 0.0035, 1 - Math.exp(-dt * 8));
      V.x = p.x;
      V.z = p.z;
      V.y = p.y;
      V.d = 0.03;
      V.i = 1.5;
      V.a = p.a;
      return true;
    },
    regarder(cam) {
      const p = vie.pied;
      if (!p) return false;
      cam.position.set(p.x, p.y, p.z);
      cam.up.set(0, 1, 0);
      cam.lookAt(p.x - Math.sin(p.a) * Math.cos(p.b), p.y + Math.sin(p.b), p.z - Math.cos(p.a) * Math.cos(p.b));
      return true;
    },
    distance: d => (vie.pied ? 0.015 : d),

    // ── toucher le sol ──
    toucher(px, py) {
      const o = M.cam.position.clone(),
        d = new Q.Vector3((px / M.L) * 2 - 1, 1 - (py / M.H) * 2, 0.5).unproject(M.cam).sub(o).normalize(),
        max = V.d * 8 + 2;
      let s = 0,
        avant = 0;
      for (let i = 0; i < 1500 && s < max; i++) {
        const y = o.y + d.y * s,
          h = M.hauteur(o.x + d.x * s, o.z + d.z * s);
        if (y <= h) {
          for (let k = 0; k < 14; k++) {
            const m = (avant + s) / 2;
            if (o.y + d.y * m <= M.hauteur(o.x + d.x * m, o.z + d.z * m)) s = m;
            else avant = m;
          }
          const x = o.x + d.x * s,
            z = o.z + d.z * s;
          if (vie.pied && !vie.capture) {
            vie.pied.but = { x, z };
            M.reveiller();
            return;
          }
          return M.surSol(vie.point(x, z));
        }
        avant = s;
        s += Math.max(0.0006, V.d * 0.003, (y - h) * 0.35);
      }
    },
    point(x, z) {
      const [la, lo] = M.versPoint(x, z),
        y = M.hauteur(x, z);
      return { la, lo, x, y, z, altitude: y * 1000 + M.base, batiment: vie.bati.find(b => M.dansPolygone(x, z, b)) || null };
    },
    base: () => M.base,
    bas() {
      const D = M.N[0] || M.A;
      let b = Infinity;
      for (let i = -20; i <= 20; i++)
        for (let j = -20; j <= 20; j++) {
          const h = M.hauteur(cible.x + i * 0.05, cible.z + j * 0.05);
          if (h < b) b = h;
        }
      return D ? b * 1000 + M.base : 0;
    }, // point le plus bas à 1 km à la ronde
    ici() {
      return vie.point(cible.x, cible.z);
    },
    montrerIci(la, lo) {
      const [x, z] = M.place(la, lo);
      vie.dessinerPoints(Math.hypot(x, z) < 40 ? [[x, M.hauteur(x, z), z]] : []);
    }, // la position de la personne, pendant une marche
    dessinerPoints(P, ferme) {
      // mesures : points et traits par-dessus le relief
      jeter(trait);
      jeter(points);
      trait = points = null;
      if (!P.length) return M.reveiller();
      const X = [],
        T = ferme ? [...P, P[0]] : P;
      for (let i = 1; i < T.length; i++) {
        const [a, , b] = T[i - 1],
          [c, , d] = T[i],
          n = Math.max(1, Math.min(300, Math.ceil(Math.hypot(c - a, d - b) / 0.004)));
        for (let k = 0; k <= n; k++) {
          const x = mel(a, c, k / n),
            z = mel(b, d, k / n),
            y = M.hauteur(x, z) + 0.0015;
          X.push(x, y, z);
          if (k && k < n) X.push(x, y, z);
        }
      }
      const habit = { color: '#ffd23f', transparent: true, depthTest: false, fog: false },
        g = L => {
          const q = new Q.BufferGeometry();
          q.setAttribute('position', new Q.Float32BufferAttribute(L, 3));
          return q;
        };
      if (X.length) {
        trait = new Q.LineSegments(g(X), new Q.LineBasicMaterial(habit));
        trait.renderOrder = 36;
        trait.frustumCulled = false;
        pres.add(trait);
      }
      points = new Q.Points(
        g(P.flat()),
        new Q.PointsMaterial({ ...habit, size: 10 * M.finesse, sizeAttenuation: false, map: M.rond, alphaTest: 0.4 }),
      );
      points.renderOrder = 37;
      points.frustumCulled = false;
      pres.add(points);
      M.reveiller();
    },

    // ── eau ──
    montee(alt) {
      niveau = alt;
      M.reveiller();
    }, // altitude en mètres, ou null
    async eaux() {
      // rivières et lacs de l'IGN autour du carré chargé
      const moi = ++eauDem,
        D = M.N[0];
      if (!D || M.qualite === 'eco') return;
      const [la, lo] = M.versPoint(D.x, D.z),
        base = M.base;
      let F;
      try {
        F = (await (await fetch(S.surfacesEau(la, lo, 2.4))).json()).features || [];
      } catch {
        return;
      }
      if (moi !== eauDem || base !== M.base) return;
      const P = [],
        I = [];
      for (const f of F)
        for (const poly of f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates : f.geometry ? [f.geometry.coordinates] : []) {
          const A = poly.map(a =>
            a.slice(0, -1).map(([o, l, h]) => {
              const [x, z] = M.place(l, o);
              return Object.assign(new Q.Vector2(x, z), { h });
            }),
          );
          if (A[0].length < 3) continue;
          const debut = P.length / 3;
          let T;
          try {
            T = Q.ShapeUtils.triangulateShape(A[0], A.slice(1));
          } catch {
            continue;
          }
          for (const v of A.flat()) P.push(v.x, v.h > -50 && v.h < 5000 ? (v.h - base) / 1000 + 0.0005 : M.hauteur(v.x, v.y) + 0.0005, v.y);
          for (const t of T) I.push(...t.map(i => i + debut));
        }
      jeter(rivieres);
      rivieres = null;
      if (!I.length) return;
      const g = new Q.BufferGeometry();
      g.setAttribute('position', new Q.Float32BufferAttribute(P, 3));
      g.setIndex(I);
      rivieres = new Q.Mesh(g, eau(0.62));
      rivieres.renderOrder = 4;
      rivieres.frustumCulled = false;
      pres.add(rivieres);
      M.reveiller();
    },

    // ── météo ── { pluie, neige, gris } de 0 à 1, ou null
    meteo(m) {
      meteo = m;
      jeter(chute);
      chute = null;
      if (!m || !(m.pluie || m.neige)) return M.reveiller();
      const n = Math.round(600 + 3200 * Math.max(m.pluie, m.neige)),
        X = [];
      for (let i = 0; i < n; i++) {
        const x = Math.random() - 0.5,
          y = Math.random() - 0.5,
          z = Math.random() - 0.5;
        X.push(x, y, z);
        if (!m.neige) X.push(x + 0.004, y - 0.035, z);
      }
      const g = new Q.BufferGeometry();
      g.setAttribute('position', new Q.Float32BufferAttribute(X, 3));
      chute = m.neige
        ? new Q.Points(
            g,
            new Q.PointsMaterial({
              color: '#fff',
              size: 7 * M.finesse,
              sizeAttenuation: false,
              map: M.rond,
              transparent: true,
              opacity: 0.85,
              depthWrite: false,
              fog: false,
            }),
          )
        : new Q.LineSegments(
            g,
            new Q.LineBasicMaterial({ color: '#cfe0ee', transparent: true, opacity: 0.38, depthWrite: false, fog: false }),
          );
      chute.frustumCulled = false;
      chute.renderOrder = 45;
      pres.add(chute);
      M.reveiller();
    },

    dessiner(dt, t, cam, brume) {
      UE.t.value = M.calme ? 0 : t;
      UE.fc.value.copy(brume.color);
      UE.fn.value = brume.near;
      UE.ff.value = brume.far;
      if (meteo?.gris) {
        brume.near *= 1 - 0.5 * meteo.gris;
        brume.far *= 1 - 0.4 * meteo.gris;
      }
      if (rivieres) rivieres.visible = !M.epoque && V.d < 14 && M.N[0]?.u.pousse.value >= 1;
      if (niveau !== null && M.A) {
        if (!nappe) {
          nappe = new Q.Mesh(new Q.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), eau(0.8));
          nappe.renderOrder = 6;
          pres.add(nappe);
        }
        const e = M.A.t * 0.985;
        nappe.scale.set(e, 1, e);
        nappe.position.y = (niveau - M.base) / 1000;
        nappe.visible = true;
      } else if (nappe) nappe.visible = false;
      if (chute) {
        const e = Math.max(0.02, V.d * 1.1),
          P = chute.geometry.attributes.position,
          T = P.array,
          v = dt * (meteo.neige ? 0.12 : 1.5),
          par = meteo.neige ? 3 : 6;
        if (!M.calme) {
          for (let i = 0; i < T.length; i += par) {
            const bas = T[i + 1] - v < -0.5;
            T[i + 1] += bas ? 1 : -v;
            if (par === 6) T[i + 4] += bas ? 1 : -v;
          }
          P.needsUpdate = true;
        }
        chute.position.copy(cam.position);
        chute.scale.setScalar(e);
      }
    },
  };
  // Le sol sans arbres ni maisons, pour marcher dessous et non dessus.
  let enCours = false;
  async function terrainNu(x, z) {
    if (enCours) return true;
    enCours = true;
    const dem = M.demande,
      base = M.base,
      [la, lo] = M.versPoint(x, z),
      km = 0.7 / Math.cos(M.centre.la * M.rad);
    try {
      const H = await M.altitudes([S.TERRAIN], la, lo, km, 350);
      if (dem !== M.demande) return false;
      sol = { H: H.map(h => (h - base) / 1000), n: 350, x, z, t: 0.7 };
      return true;
    } catch {
      return !!sol;
    } finally {
      enCours = false;
    }
  }
  const au = (x, z) => {
      const h = M.hauteur(x, z),
        g = M.hauteurDans(sol, x, z);
      return g === null || Number.isNaN(g) || h - g < 0.0012 ? h : g;
    },
    mur = (x, z) => vie.bati.some(b => M.dansPolygone(x, z, b)) && M.hauteur(x, z) - (M.hauteurDans(sol, x, z) ?? -9) > 0.0018;
  return vie;
}
