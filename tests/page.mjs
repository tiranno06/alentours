// Ouvre la vraie page dans un navigateur avec des réponses figées (aucun accès au réseau).
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)('playwright');
const RACINE = path.resolve(import.meta.dirname, '..'),
  TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', svg: 'image/svg+xml', json: 'application/json' };
const serveur = http
  .createServer(async (q, r) => {
    try {
      const f = path.join(RACINE, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
      r.setHeader('content-type', TYPES[f.split('.').pop()] || 'application/octet-stream');
      r.end(await fs.readFile(f));
    } catch {
      r.statusCode = 404;
      r.end();
    }
  })
  .listen(0);
await new Promise(r => serveur.once('listening', r));
const SITE = `http://localhost:${serveur.address().port}/`;
const VILLES = { Alpha: [5.5, 47.5], Beta: [2.5, 46.5] };
const lieu = (id, nom, lo, la) => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [lo, la] },
  properties: { cleabs: id, nature: 'Point de vue', toponyme: nom },
});
const MONUMENTS = {
  index: { cases: ['47_5'] },
  '47_5': [
    ['PA1', 'château Test', 47.51, 5.5, '', 'Test', 'château'],
    ['PA2', '<img src=x onerror="window.pirate=1">', 47.52, 5.5, '', '', 'maison'],
  ],
};
const navigateur = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });

async function ouvrir(taille, regle = {}) {
  const c = await navigateur.newContext({ serviceWorkers: 'block', acceptDownloads: true, reducedMotion: 'reduce', ...taille }),
    p = await c.newPage(),
    erreurs = [];
  p.setDefaultTimeout(12000);
  p.setDefaultNavigationTimeout(30000); // sans carte graphique, le premier relief peut retarder l’ouverture
  p.on('pageerror', e => erreurs.push(e.message));
  if (regle.app)
    await p.addInitScript(() => {
      let oui = false;
      const dit = d => dispatchEvent(new CustomEvent('veille', { detail: d }));
      window.AppAlentours = {
        recu: () => {
          const x = window.__recu || '';
          window.__recu = '';
          return x;
        },
        veilleActive: () => oui,
        veiller: l => {
          window.__lieux = l;
          oui = true;
          setTimeout(() => dit('oui'), 50);
        },
        arreterVeille: () => {
          oui = false;
          setTimeout(() => dit('non'), 0);
        },
        widget: l => {
          window.__widget = l;
        },
        garder: (k, t) => {
          localStorage.setItem('__' + k, t);
          return true;
        },
        garde: k => localStorage.getItem('__' + k) || '',
      };
    });
  await p.route(/^https:|\/donnees\//, async r => {
    const u = decodeURIComponent(r.request().url()),
      json = (j, s = 200) => r.fulfill({ status: s, json: j, headers: { 'access-control-allow-origin': '*' } });
    if (u.includes('/donnees/ciel/')) return r.continue();
    if (/donnees\/(population|departements|communes|evenements|personnages)/.test(u)) return r.continue();
    if (u.includes('/donnees/points/'))
      return json(
        u.includes('index')
          ? { cases: ['47_5'] }
          : {
              pharmacie: [[47.501, 5.5, 'Pharmacie <i>']],
              eau: [[47.502, 5.5]],
              horaires: [
                [47.5101, 5.5001, 'Le château Testard Alpin', { h: 'Mo-Fr 10:00-18:00', g: 0, r: 1 }],
                [47.5102, 5.5, 'Tour Testament', { h: '24/7' }],
              ],
            },
      );
    if (u.includes('/donnees/')) return json(MONUMENTS[u.split('/').pop().replace('.json', '')]);
    if (u.includes('geocodage')) {
      const [n, c2] = Object.entries(VILLES).find(([n]) => u.includes(n)) || [];
      return json({ features: n ? [{ geometry: { coordinates: c2 }, properties: { label: n, context: 'Essai' } }] : [] });
    }
    if (u.includes('LANDCOVER'))
      return r.fulfill({
        body: await fs.readFile(new URL('./sol.png', import.meta.url)),
        contentType: 'image/png',
        headers: { 'access-control-allow-origin': '*' },
      });
    if (u.includes('/wms-r')) {
      // faux relief : une bosse, et une image quelconque
      if (!regle.relief) return r.abort();
      if (u.includes('bil')) {
        const n = +u.match(/WIDTH=(\d+)/)[1],
          z = Float32Array.from({ length: n * n }, (_, i) => 200 + 100 * Math.sin(i / n / 20));
        return r.fulfill({ body: Buffer.from(z.buffer), headers: { 'access-control-allow-origin': '*' } });
      }
      return regle.sansCassini && u.includes('CASSINI')
        ? r.fulfill({
            body: Buffer.from('R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=', 'base64'),
            contentType: 'image/gif',
            headers: { 'access-control-allow-origin': '*' },
          })
        : r.fulfill({
            body: await fs.readFile(path.join(RACINE, 'images/terre.jpg')),
            contentType: 'image/jpeg',
            headers: { 'access-control-allow-origin': '*' },
          });
    }
    if (u.includes('population,surface'))
      return json(
        u.includes('lat=47')
          ? [{ nom: 'Alpha', code: '21001', population: 1000, surface: 1000, codeEpci: 'E1' }]
          : [{ nom: 'Beta', code: '67999', population: 1, surface: 500 }],
      );
    if (u.includes('hubeau'))
      return regle.panneEau
        ? json({}, 500)
        : json({
            count: 1,
            data: [
              {
                code_prelevement: 'a',
                date_prelevement: '2026-10-20T08:00:00Z',
                code_parametre: '1340',
                resultat_numerique: 9,
                resultat_alphanumerique: '9',
                libelle_unite: 'mg/L',
                conformite_limites_bact_prelevement: 'C',
                conformite_limites_pc_prelevement: 'C',
              },
            ],
          });
    if (u.includes('851d342f'))
      return json({
        data: u.includes('code_parent')
          ? [{ code_geo: '21002', libelle_geo: 'Voisine <b>', nb_ventes_whole_maison: 20, med_prix_m2_whole_maison: 2000 }]
          : [{ code_geo: '21001', libelle_geo: 'Alpha', nb_ventes_whole_maison: 30, med_prix_m2_whole_maison: 1500 }],
      });
    if (u.includes('data.economie'))
      return json(
        u.includes('/records')
          ? {
              results: [
                { an: '2025', nomsst1: 'communes de 500 à 2000 hab', fprod: 900, mprod: 950, fdette: 100, mdette: 560, tfb: 40, tmfb: 35 },
              ],
            }
          : { results: [{ dataset_id: 'comptes-individuels-des-communes-fichier-global-2025' }] },
      );
    if (u.includes('fields=nom,contour'))
      return json([
        {
          nom: 'Alpha',
          contour: {
            type: 'Polygon',
            coordinates: [
              [
                [5.45, 47.45],
                [5.55, 47.45],
                [5.55, 47.55],
                [5.45, 47.55],
                [5.45, 47.45],
              ],
            ],
          },
        },
      ]);
    if (u.includes('panoramax')) return json({ features: [] });
    if (u.includes('itineraire_autre'))
      return json({
        features: u.includes('cleabs IN')
          ? [
              {
                geometry: {
                  type: 'MultiLineString',
                  coordinates: [
                    [
                      [5.51, 47.5],
                      [5.52, 47.5],
                    ],
                    [
                      [5.5, 47.5],
                      [5.51, 47.5],
                    ],
                  ],
                },
              },
            ]
          : [{ properties: { cleabs: 'R1', nature: 'Itinéraire de randonnée pédestre', toponyme: 'sentier <b>' } }],
      });
    if (u.includes('/wfs')) {
      if (u.includes('detail_orographique') && u.includes('importance'))
        return json({ features: [{ geometry: { coordinates: [5.5, 47.6] }, properties: { toponyme: 'pic <b>', importance: '1' } }] });
      if (regle.panneIgn) return json({}, 500);
      if (u.includes('date_d_apparition'))
        return json({
          features: Array.from({ length: 30 }, (_, i) => ({ properties: { date_d_apparition: i < 20 ? '1880-01-01Z' : '1965-01-01Z' } })),
        });
      if (!u.includes('zone_d_activite')) return json({ features: [] });
      const beta = u.includes('46.');
      if (!beta && regle.lent) await new Promise(x => setTimeout(x, 1500));
      return json({ features: [beta ? lieu('B', 'Belvédère Beta', 2.5, 46.5) : lieu('A', 'Belvédère Alpha', 5.5, 47.5)] }).catch(() => {});
    }
    if (u.includes('met.no'))
      return regle.panneMeteo
        ? json({}, 503)
        : json({
            properties: {
              timeseries: Array.from({ length: 60 }, (_, h) => ({
                time: new Date(Date.now() + h * 36e5).toISOString(),
                data: {
                  instant: { details: { air_temperature: 12, wind_speed: 1, cloud_area_fraction: 10 } },
                  next_1_hours: { details: { precipitation_amount: 0 } },
                },
              })),
            },
          });
    if (u.includes('wheretheiss'))
      return regle.panneCiel
        ? json({}, 500)
        : json({
            line1: '1 25544U 98067A   26360.66968306  .00005637  00000+0  10664-3 0  9991',
            line2: '2 25544  51.6322  67.3895 0006565 170.3643 189.7473 15.50007816601598',
          });
    if (u.includes('swpc.noaa'))
      return regle.panneCiel ? json({}, 500) : json([{ time_tag: new Date().toISOString().slice(0, 19), kp: 8.33, observed: 'predicted' }]);
    if (u.includes('seismicportal'))
      return json({
        features: [
          { properties: { evtype: 'ke', mag: 2.6, time: new Date().toISOString(), lat: 47.6, lon: 5.6 } },
          { properties: { evtype: 'km', mag: 4, time: new Date().toISOString(), lat: 47.6, lon: 5.6 } },
        ],
      });
    if (u.includes('inaturalist.org/v1'))
      return json({
        results: [
          { count: 5, taxon: { id: 1, name: 'Erithacus rubecula', preferred_common_name: 'rouge-gorge <b>', iconic_taxon_name: 'Aves' } },
          {
            count: 2,
            taxon: { id: 2, name: 'Amanita muscaria', preferred_common_name: 'amanite tue-mouches', iconic_taxon_name: 'Fungi' },
          },
        ],
      });
    if (u.includes('archive-api') || u.includes('start_date='))
      return regle.quota
        ? json({}, 429)
        : json({
            daily: {
              temperature_2m_max: [31.2],
              temperature_2m_min: [17.8],
              precipitation_sum: [0],
              snowfall_sum: [0],
              sunshine_duration: [36000],
            },
          });
    if (u.includes('a86ebc34')) return json({ data: [{ gentile: 'Alphins, Alphines' }] });
    if (u.includes('vigieau')) return json({}, 404);
    if (u.includes('education.gouv'))
      return json({
        results: [
          { nom_etablissement: 'École A', type_etablissement: 'Ecole', statut_public_prive: 'Public', latitude: 47.5, longitude: 5.51 },
        ],
      });
    if (u.includes('fields=nom,code,population') && u.includes('nom='))
      return json([{ nom: 'Gamma', code: '21003', population: 10, surface: 100 }]);
    if (u.includes('isochrone'))
      return json({
        geometry: {
          type: 'Polygon',
          coordinates: [
            [
              [5.4, 47.4],
              [5.6, 47.4],
              [5.6, 47.6],
              [5.4, 47.6],
              [5.4, 47.4],
            ],
          ],
        },
      });
    if (u.includes('openagenda')) {
      if (regle.panneAgenda) return json({}, 500);
      const s = new Date(Date.now() + 864e5 * ((6 - new Date().getUTCDay() + 7) % 7 || (new Date().getUTCDay() === 6 ? 1 : 7)))
        .toISOString()
        .slice(0, 10);
      return json({
        results: [
          {
            title_fr: 'bal <b>',
            timings: JSON.stringify([{ begin: s + 'T22:30:00+01:00', end: s + 'T23:30:00+01:00' }]),
            location_name: 'Salle',
            location_city: 'ALPHA',
            location_coordinates: { lat: 47.5, lon: 5.51 },
            conditions_fr: 'Entrée libre',
          },
        ],
      });
    }
    if (u.includes('sncf')) return json({ results: [{ nom: 'Gare d’Alpha', position_geographique: { lat: 47.51, lon: 5.52 } }] });
    if (u.includes('georisques'))
      return json(
        u.includes('gaspar/risques')
          ? { data: [{ risques_detail: [{ num_risque: '11' }] }] }
          : u.includes('catnat')
            ? { results: 2, data: [{ date_debut_evt: '01/02/2020', libelle_risque_jo: 'Sécheresse' }] }
            : u.includes('radon')
              ? { data: [{ classe_potentiel: '3' }] }
              : {},
        u.includes('sismique') ? 500 : 200,
      );
    if (u.includes('/navigation/')) {
      const P = [...u.matchAll(/(-?\d+\.\d{5}),(-?\d+\.\d{5})/g)].map(m => [+m[1], +m[2]]),
        T = u.includes('intermediates') ? [P[0], ...P.slice(2), P[1]] : P;
      return json({ distance: u.includes('car') ? 90000 : 8200, duration: 60, geometry: { type: 'LineString', coordinates: T } });
    }
    if (u.includes('elevation.json'))
      return json({
        elevations: decodeURIComponent(u)
          .match(/lat=([^&]*)/)[1]
          .split('|')
          .map((_, i) => 200 + i),
      });
    if (u.includes('fields=nom,code,codeDepartement')) return json([{ nom: 'Alpha', code: '21001', codeDepartement: '21' }]);
    if (u.includes('page/summary')) return json({ extract: 'Histoire du château.' });
    if (u.includes('tabular-api')) return json({ data: [{ Siecle_de_la_campagne_principale_de_construction: '15e siècle' }] });
    return r.abort();
  });
  if (regle.sans3D)
    await p.addInitScript(() => {
      const g = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (k, ...a) {
        return /webgl/.test(k) ? null : g.call(this, k, ...a);
      };
    });
  await p.goto(SITE);
  return {
    p,
    erreurs,
    aller: async v => {
      await p.fill('#q', v);
      await p.press('#q', 'Enter');
    },
    etat: t => p.waitForFunction(x => document.getElementById('etat').textContent.includes(x), t, { timeout: 15000 }),
  };
}
const PC = { viewport: { width: 1300, height: 800 } },
  TEL = { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true };
const dansLaPage = p => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const ESSAIS = {
  async 'parcours complet, sur ordinateur et téléphone'() {
    for (const t of [PC, TEL]) {
      const { p, erreurs, aller, etat } = await ouvrir(t);
      assert.ok(await dansLaPage(p));
      await aller('Alpha');
      await etat('3 lieux à 10 km autour d’Alpha');
      await p.waitForFunction(() => /Une idée/.test(document.getElementById('sortie').textContent)); // la météo peut arriver après les lieux
      assert.match(await p.textContent('#sortie'), /Le bon jour pour sortir.*Une idée/s);
      assert.ok(await dansLaPage(p), 'la page dépasse');
      assert.equal(await p.evaluate(() => window.pirate), undefined);
      await p.click('#sortie [data-lieu]', { timeout: 3000 });
      await p.click('.fermer'); // la carte ne recouvre pas l'idée de sortie
      await p.click('#aide button');
      assert.ok(await p.isHidden('#aide'));
      await p.click('#liste >> text=Château Test');
      await p.waitForSelector('text=Histoire du château.');
      assert.match(await p.textContent('#histoire'), /15e siècle/);
      await p.click('[data-statut=visite]');
      await p.fill('#note', 'Belle tour');
      await p.click('.fermer');
      await p.waitForFunction(
        () =>
          new Promise(ok => {
            const d = indexedDB.open('alentours');
            d.onsuccess = () => {
              d.result.transaction('carnet').objectStore('carnet').getAll().onsuccess = e => {
                d.result.close();
                ok(e.target.result[0]?.note === 'Belle tour');
              };
            };
          }),
      );
      await p.waitForSelector('#liste em.visite');
      await p.waitForFunction(() => !document.querySelector('#sortie').textContent.includes('Château Test'));
      await p.reload();
      await etat('3 lieux'); // le carnet survit, même vu depuis une autre ville
      await aller('Beta');
      await etat('1 lieu à 10 km autour de Beta');
      await p.click('[data-quoi=carnet]');
      await p.click('#liste >> text=Château Test');
      assert.equal(await p.inputValue('#note'), 'Belle tour');
      await p.click('.fermer');
      for (const o of ['commune', 'ciel', 'temps', 'explorer']) {
        await p.click(`nav a[href="#${o}"]`);
        await p.waitForSelector('#vue-' + o, { timeout: 3000 });
      }
      assert.deepEqual(erreurs, []);
    }
  },
  async 'balades, filtres et carnet enrichi'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL);
    await aller('Alpha');
    await etat('3 lieux');
    await p.click('[data-action=boucle]');
    await p.click('[data-heures="2"]');
    await p.waitForSelector('text=Une boucle d’environ 2 h');
    assert.match(await p.textContent('#balade'), /8,2 km.*1.h.55.*m de montée/s);
    assert.ok(await dansLaPage(p));
    const [t] = await Promise.all([p.waitForEvent('download'), p.click('[data-balade=gpx]')]);
    const gpx = await fs.readFile(await t.path(), 'utf8');
    assert.match(gpx, /<trkpt lat="47\.5/);
    await p.click('#plus-idees');
    await p.click('[data-action=route]');
    await p.fill('#route input', 'Beta');
    await p.click('#route button[value=voiture]');
    await p.waitForSelector('text=De Alpha à Beta');
    await p.click('[data-balade=fermer]');
    assert.ok(await p.isHidden('#balade'));
    await p.setInputFiles('#fichier-gpx', { name: 'x.gpx', mimeType: 'text/xml', buffer: Buffer.from('<gpx>rien</gpx>') });
    await p.waitForSelector('text=ne contient pas de tracé');
    await p.setInputFiles('#fichier-gpx', { name: 'x.gpx', mimeType: 'text/xml', buffer: Buffer.from(gpx) });
    await p.waitForSelector('#balade h2:has-text("boucle")');
    await etat('3 lieux');
    await p.click('[data-balade=fermer]');
    await p.click('[data-pratique]');
    await p.waitForSelector('#liste >> text=Eau potable');
    await p.click('[data-pratique]');
    await p.fill('#filtre-nom', 'chateau');
    await p.waitForFunction(() => document.querySelectorAll('#liste [data-lieu]').length === 1);
    await p.click('#liste [data-lieu]');
    await p.click('[data-statut=visite]');
    await p.waitForSelector('#meteo-jour:has-text("beau temps")');
    await p.click('[data-etoile="4"]');
    await p.fill('#liste-nom', 'Vacances <b>');
    await p.press('#liste-nom', 'Tab');
    await p.waitForFunction(() => document.querySelector('#listes option'));
    const [im] = await Promise.all([p.waitForEvent('download'), p.click('#souvenir')]);
    assert.match(im.suggestedFilename(), /chateau-test\.jpg/i);
    await p.click('.fermer');
    await p.click('[data-quoi=carnet]');
    await p.waitForSelector('.departements .vu');
    assert.match(await p.textContent('.badges'), /Châteaux1 sur 5/);
    await p.click('[data-liste="Vacances <b>"]');
    assert.ok(await dansLaPage(p));
    await p.locator('#bilan').scrollIntoViewIfNeeded();
    await p.screenshot({ path: process.env.CAPTURE || '/dev/null', type: 'png' }).catch(() => {});
    assert.deepEqual(erreurs, []);
  },
  async 'une source en panne : nommée, et le reste s’affiche'() {
    const { p, aller, etat } = await ouvrir(PC, { panneIgn: true, panneMeteo: true });
    await aller('Alpha');
    await etat('Sans réponse pour l’instant : les lieux de l’IGN');
    assert.match(await p.textContent('#etat'), /2 lieux/);
    await p.waitForSelector('text=La météo ne répond pas');
  },
  async 'deux recherches de suite : seule la dernière compte'() {
    const { p, aller, etat } = await ouvrir(PC, { lent: true });
    await aller('Alpha');
    await p.waitForFunction(() => document.getElementById('etat').textContent.includes('Recherche'));
    await aller('Beta');
    await etat('1 lieu à 10 km autour de Beta');
    await p.waitForTimeout(1800);
    assert.doesNotMatch(await p.textContent('#liste'), /Alpha/);
  },
  async 'photo, sauvegarde, restauration, fichier illisible'() {
    const a = await ouvrir(PC);
    await a.aller('Alpha');
    await a.etat('3 lieux');
    await a.p.click('#liste >> text=Château Test');
    await a.p.setInputFiles('#ajout-photo', path.join(RACINE, 'icone-512.png'));
    await a.p.waitForSelector('#photos img');
    await a.p.click('.fermer');
    await a.p.click('[data-quoi=carnet]');
    const [d] = await Promise.all([a.p.waitForEvent('download'), a.p.click('#exporter')]),
      f = await d.path();
    const b = await ouvrir(PC);
    await b.aller('Beta');
    await b.etat('1 lieu ');
    await b.p.click('[data-quoi=carnet]');
    await b.p.setInputFiles('#fichier', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{abc') });
    await b.p.waitForSelector('text=Fichier illisible');
    await b.p.setInputFiles('#fichier', { name: 's.json', mimeType: 'application/json', buffer: await fs.readFile(f) });
    await b.p.waitForSelector('text=1 lieu remis');
    await b.p.click('#liste >> text=Château Test');
    await b.p.waitForSelector('#photos img');
    assert.ok(await b.p.$eval('#photos img', i => i.decode().then(() => i.naturalWidth > 100)));
  },
  async 'relief, commune et époques'() {
    const { p, erreurs, aller, etat } = await ouvrir(PC, { relief: true, sansCassini: true });
    await aller('Alpha');
    await etat('3 lieux');
    await p.evaluate(async () => {
      window.vue = (await import('/js/vue.js')).V;
    }); // une attente « async » serait toujours vraie
    await p.waitForFunction(() => window.vue.scene.etat().sol.every(Boolean), null, { timeout: 20000 });
    await p.click('nav a[href="#commune"]');
    await p.waitForSelector('text=Alpha, à la loupe');
    await p.click('nav a[href="#temps"]');
    await p.click('[data-epoque="6"]');
    await p.waitForFunction(() => window.vue.scene.etat().epoque === 6);
    await p.click('[data-epoque="7"]');
    await p.waitForSelector('text=pas d’image de cette époque');
    assert.equal(await p.getAttribute('[data-epoque="6"]', 'aria-pressed'), 'true');
    await p.click('#avant-apres');
    await p.waitForSelector('#rideau:not([hidden])');
    assert.equal(await p.textContent('#rideau .g'), '1820-1866');
    await p.fill('#rideau input', '20');
    await p.click('#avant-apres');
    assert.ok(!(await p.isVisible('#rideau')));
    await p.click('#avant-apres');
    await p.click('nav a[href="#explorer"]');
    await p.waitForFunction(() => window.vue.scene.etat().epoque === 0);
    assert.ok(!(await p.isVisible('#rideau')));
    await p.click('#espace');
    await p.waitForSelector('#accueil h1');
    assert.deepEqual(erreurs, []);
  },
  async 'relief : outils de la vue'() {
    const { p, erreurs, aller, etat } = await ouvrir({ viewport: { width: 480, height: 420 } }, { relief: true });
    await aller('Alpha');
    await etat('3 lieux');
    await p.evaluate(async () => {
      window.vue = (await import('/js/vue.js')).V;
    });
    await p.waitForFunction(() => window.vue.scene.etat().fins[1] && !window.vue.scene.etat().vol, null, { timeout: 25000 });
    const cl = q => p.$eval(q, x => x.click()),
      outil = async k => {
        if (await p.isHidden('#outil')) await cl('#outils');
        else await cl('[data-o=menu]');
        await cl(`[data-o=${k}]`);
      },
      sol = (x, z) =>
        p.evaluate(
          ([x, z]) => {
            const v = window.vue.scene.vie;
            document.dispatchEvent(new CustomEvent('sol-touche', { detail: v.point(x, z) }));
          },
          [x, z],
        );
    await outil('mesure');
    await sol(0, 0);
    await sol(0.1, 0);
    await sol(0.1, 0.1);
    assert.match(await p.textContent('#outil'), /Distance à plat200 m.*Surface entourée5\s000 m²/s);
    await outil('soleil');
    await p.waitForSelector('#s-texte b');
    await cl('[data-jour="06-21"]');
    await p.$eval('#s-heure', x => {
      x.value = 720;
      x.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.match(await p.textContent('#s-texte'), /soleil au sud/);
    await outil('eau');
    await p.$eval('#e-niveau', x => {
      x.value = 10;
      x.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.match(await p.textContent('#e-texte'), /10 m d’eau/);
    await outil('panorama');
    await p.waitForSelector('.horizon svg');
    assert.match(await p.textContent('#outil'), /Pic <b>|Aucun sommet/);
    assert.deepEqual(erreurs, []);
  },
  async 'relief : marche, photos et météo'() {
    const { p, erreurs, aller, etat } = await ouvrir({ viewport: { width: 480, height: 420 } }, { relief: true });
    await aller('Alpha');
    await etat('3 lieux');
    await p.evaluate(async () => {
      window.vue = (await import('/js/vue.js')).V;
    });
    await p.waitForFunction(() => window.vue.scene.etat().fins[1] && !window.vue.scene.etat().vol, null, { timeout: 25000 });
    const cl = q => p.$eval(q, x => x.click()),
      outil = async k => {
        if (await p.isHidden('#outil')) await cl('#outils');
        else await cl('[data-o=menu]');
        await cl(`[data-o=${k}]`);
      };
    await outil('photos');
    await p.waitForSelector('text=Personne n’a encore photographié');
    await outil('meteo');
    await p.waitForSelector('#outil b:has-text("12°")');
    await outil('marche');
    await p.waitForSelector('#manette:not([hidden])');
    await p.evaluate(() => {
      window.z0 = window.vue.scene.vie.pied.z;
    });
    await p.keyboard.down('ArrowUp');
    await p.waitForFunction(() => window.vue.scene.vie.pied.z < window.z0 - 0.0005 || Math.abs(window.vue.scene.vie.pied.x) > 0.0005);
    await p.keyboard.up('ArrowUp');
    await p.click('[data-o=fermer]');
    assert.ok((await p.isHidden('#outil')) && (await p.isHidden('#manette')));
    assert.equal(await p.evaluate(() => window.vue.scene.vie.pied), null);
    assert.deepEqual(erreurs, []);
  },
  async 'appareil sans 3D : le plan prend la place'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true });
    await aller('Alpha');
    await etat('3 lieux');
    assert.ok(await p.isVisible('#carte'));
    assert.ok(!(await p.isVisible('[data-vue=relief]')));
    await p.click('nav a[href="#temps"]');
    await p.click('[data-epoque="1"]');
    await p.waitForSelector('text=ont besoin de la vue en relief');
    await p.click('#espace');
    assert.deepEqual(erreurs, []);
  },
  async 'ma commune : eau, ventes, comptes, et une source en panne'() {
    const { p, erreurs, aller } = await ouvrir(TEL, { sans3D: true });
    await p.click('nav a[href="#commune"]');
    await aller('Alpha');
    await p.waitForSelector('text=Le seul contrôle respecte les limites');
    await p.waitForSelector('text=Voisine <b>');
    await p.waitForSelector('text=moyenne : 560');
    assert.match(await p.textContent('#commune-chiffres'), /408 habitants, 10 km², 41 habitants/);
    assert.ok(await dansLaPage(p));
    for (const [k, t] of [
      ['habitants', 'Alphins et les Alphines'],
      ['services', 'Pharmacie <i>'],
      ['ecoles', 'École A'],
      ['secheresse', 'Aucune restriction en cours'],
      ['rivieres', 'rien envoyé'],
      ['carburants', 'Aucune station'],
      ['transports', 'Gare d’Alpha'],
      ['personnages', 'Aucun personnage|Source'],
    ]) {
      await p.click(`[data-vie=${k}] summary`);
      await p.waitForFunction(([k, t]) => new RegExp(t).test(document.getElementById('c-' + k).textContent), [k, t]);
    }
    await p.waitForSelector('#c-risques:has-text("potentiel élevé")');
    await p.click('[data-vie=comparer] summary');
    await p.fill('.comparer input', 'Gamma');
    await p.click('.comparer button');
    await p.waitForSelector('td:has-text("408"), th:has-text("Gamma")');
    assert.ok(await dansLaPage(p));
    await aller('Beta');
    await p.waitForSelector('text=L’Alsace, la Moselle et Mayotte');
    assert.match(await p.textContent('#commune-chiffres'), /1 habitant,/);
    assert.deepEqual(erreurs, []);
    const b = await ouvrir(PC, { sans3D: true, panneEau: true });
    await b.aller('Alpha');
    await b.p.click('nav a[href="#commune"]');
    await b.p.waitForSelector('text=Hub’Eau ne répond pas');
    await b.p.waitForSelector('text=moyenne : 560');
  },
  async 'ciel et nature, temps passé, et sources en panne'() {
    const { p, erreurs, aller } = await ouvrir(TEL, { sans3D: true });
    await aller('Alpha');
    await p.click('nav a[href="#ciel"]');
    await p.waitForSelector('text=Beau ciel ce soir');
    await p.waitForSelector('text=Chance réelle');
    await p.waitForSelector('#n-sombre:has-text("Ici : ciel")');
    await p.waitForSelector('text=Rouge-gorge <b>');
    await p.waitForSelector('text=1 séisme à moins');
    assert.match(await p.textContent('#n-calendrier'), /Pleine lune/);
    assert.match(await p.textContent('#n-station'), /passage|ne répond pas/i);
    assert.ok(await dansLaPage(p));
    await p.click('[data-groupe=Champignons]');
    assert.doesNotMatch(await p.textContent('#n-especes'), /Rouge-gorge/);
    await p.click('#viser-ciel');
    await p.waitForSelector('#viseur[open]');
    await p.waitForFunction(
      () => {
        const c = document.querySelector('#viseur canvas');
        const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        let n = 0;
        for (let i = 0; i < d.length; i += 4) n += d[i] > 120;
        return n > 200;
      },
      null,
      { polling: 200 },
    );
    await p.click('#viseur button');
    await p.click('nav a[href="#temps"]');
    await p.waitForSelector('text=construite avant 1880');
    await p.waitForSelector('#t-faits:has-text("Événements ayant")');
    await p.waitForSelector('#t-change:has-text("Champs et prés")');
    await p.fill('#t-date', '1990-07-14');
    await p.click('#t-meteo-form button');
    await p.waitForSelector('text=Il faisait beau, et très chaud');
    assert.ok(await dansLaPage(p));
    assert.deepEqual(erreurs, []);
    const b = await ouvrir(PC, { sans3D: true, panneMeteo: true, panneCiel: true, quota: true });
    await b.aller('Alpha');
    await b.p.click('nav a[href="#ciel"]');
    await b.p.waitForSelector('text=La météo ne répond pas : regarde');
    await b.p.waitForSelector('text=La NOAA ne répond pas');
    await b.p.waitForSelector('text=Le suivi de la station ne répond pas');
    await b.p.waitForSelector('text=1 séisme à moins');
    await b.p.click('nav a[href="#temps"]');
    await b.p.fill('#t-date', '1990-07-14');
    await b.p.click('#t-meteo-form button');
    await b.p.waitForSelector('text=Réessaie demain');
    assert.deepEqual(b.erreurs, []);
  },
  async 'dans l’application Android : partage, alerte en marchant, widget'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true, app: true }),
      recu = x =>
        p.evaluate(y => {
          window.__recu = JSON.stringify(y);
          dispatchEvent(new CustomEvent('recu', { detail: '' }));
        }, x);
    await aller('Alpha');
    await etat('3 lieux');
    assert.equal(await p.textContent('#veille'), 'M’avertir en marchant');
    await p.$eval('#veille', b => b.click());
    await p.waitForSelector('#message:has-text("C’est parti")');
    assert.equal(await p.textContent('#veille'), 'Ne plus m’avertir');
    assert.ok(JSON.parse(await p.evaluate(() => window.__lieux)).some(x => x.id === 'mh:PA1' && x.la === 47.51));
    await p.$eval('#veille', b => b.click());
    assert.equal(await p.textContent('#veille'), 'M’avertir en marchant');
    await recu({ texte: 'Beta\nhttps://maps.app.goo.gl/x' });
    await p.waitForFunction(() => /autour de Beta/.test(document.getElementById('etat').textContent));
    await recu({ texte: 'geo:40.7,-74.0' });
    await p.waitForSelector('text=hors de France');
    await recu({ lieu: { id: 'mh:PA1', nom: 'Test', la: 47.51, lo: 5.5, famille: 'constructor' } });
    await p.waitForSelector('#fiche[open], #fiche:not([hidden])');
    await p.waitForFunction(() => /Château Test/.test(document.getElementById('fiche').textContent));
    assert.deepEqual(erreurs, []);
  },
  async 'dans l’application Android : marche écran éteint, avis du ciel'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true, app: true });
    await p.addInitScript(() => {
      const dit = (q, d) => setTimeout(() => dispatchEvent(new CustomEvent(q, { detail: d })), 0),
        t = Date.now();
      Object.assign(window.AppAlentours, {
        commencerMarche: () => {
          window.__m = `47.500000 5.500000 5 ${t}\n47.501000 5.500000 5 ${t + 60000}\n47.501500 5.500000 90 ${t + 70000}\n`;
          window.__actif = true;
          dit('marche', 'oui');
        },
        marcheActive: () => !!window.__actif,
        positionsMarche: () => window.__m || '',
        arreterMarche: () => {
          window.__actif = false;
        },
        oublierMarche: () => {
          window.__m = '';
          window.__oublie = true;
        },
        demanderAvis: () => dit('avis', 'oui'),
        prevoir: l => {
          window.__prevu = l;
        },
        aurores: n => {
          window.__seuil = n;
        },
      });
    });
    await p.reload();
    await aller('Alpha');
    await etat('3 lieux');
    await p.$eval('[data-action=marche]', x => x.click());
    await p.waitForFunction(() => /^110\sm/.test(document.querySelector('#guide b')?.textContent));
    await p.waitForSelector('#guide:has-text("éteindre l’écran")');
    await p.click('[data-guide=arret]');
    await p.waitForSelector('#balade h2:has-text("Marche du")');
    await p.waitForFunction(() => window.__oublie);
    await p.click('nav a[href="#ciel"]');
    await p.click('[data-avis=aurores]');
    await p.waitForSelector('[data-avis=aurores]:has-text("Ne plus me prévenir")');
    assert.equal(await p.evaluate(() => window.__seuil), 8);
    await p.click('[data-avis=aurores]');
    await p.waitForFunction(() => window.__seuil === 0);
    assert.deepEqual(erreurs, []);
  },
  async 'la copie du carnet revient sur un téléphone neuf'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true, app: true });
    await aller('Alpha');
    await etat('3 lieux');
    await p.click('#liste >> text=Château Test');
    await p.click('[data-statut=visite]');
    await p.setInputFiles('#ajout-photo', path.join(RACINE, 'icone-512.png'));
    await p.waitForSelector('#photos img');
    await p.waitForFunction(
      () => /visite/.test(localStorage.getItem('__carnet')) && /data:image/.test(localStorage.getItem('__photos')),
      null,
      { timeout: 9000 },
    );
    assert.doesNotMatch(await p.evaluate(() => localStorage.getItem('__carnet')), /data:image/);
    await p.goto('about:blank');
    await p.goto(SITE + 'icone.svg');
    await p.evaluate(
      () =>
        new Promise((ok, ko) => {
          const d = indexedDB.deleteDatabase('alentours');
          d.onsuccess = ok;
          d.onerror = d.onblocked = ko;
        }),
    );
    await p.goto(SITE);
    await p.waitForFunction(() => document.getElementById('alerte').textContent.includes('Ton carnet est revenu : 1 lieu.'));
    await p.waitForSelector('#liste em.visite');
    await p.click('#liste >> text=Château Test');
    await p.waitForSelector('#photos img');
    assert.deepEqual(erreurs, []);
  },
  async 'réglages, téléphone couché et résumé de la commune'() {
    const { p, erreurs, aller, etat } = await ouvrir(
      { viewport: { width: 740, height: 340 }, isMobile: true, hasTouch: true },
      { sans3D: true },
    );
    assert.ok(await dansLaPage(p));
    await aller('Alpha');
    await etat('3 lieux');
    assert.ok(await dansLaPage(p));
    const h = await p.$eval('#panneau', x => x.getBoundingClientRect().height);
    assert.ok(h > 250, 'panneau trop petit : ' + h);
    await p.$eval('#ouvrir-reglages', x => x.click());
    await p.selectOption('#r-texte', '130');
    assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).fontSize), '20.8px');
    assert.ok(await dansLaPage(p));
    await p.waitForSelector('text=Alentours occupe');
    await p.selectOption('#r-texte', '100');
    await p.click('#reglages .fermer');
    await p.click('nav a[href="#commune"]');
    await p.waitForFunction(
      () =>
        /Conforme/.test(document.querySelector('[data-vers=eau]')?.textContent) &&
        /1.500 €/.test(document.querySelector('[data-vers=ventes]').textContent),
    );
    await p.click('[data-vers=habitants]');
    await p.waitForSelector('[data-vie=habitants][open]');
    assert.deepEqual(erreurs, []);
  },
  async 'sorties, randonnées, temps de trajet, deux jours'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true }),
      a = k => p.$eval(`[data-action=${k}]`, x => x.click());
    await aller('Alpha');
    await etat('3 lieux');
    assert.ok(!(await p.isVisible('[data-action=gpx]')));
    await p.$eval('#plus-idees', x => x.click());
    assert.ok(await dansLaPage(p));
    await a('sorties');
    await p.waitForSelector('#balade:has-text("Bal <b>")');
    assert.match(await p.textContent('#balade'), /22\sh\s30.*Salle, Alpha.*Gratuit/s);
    await a('randos');
    await p.click('#balade [data-rando]');
    await p.waitForSelector('#balade h2:has-text("Sentier <b>")');
    assert.match(await p.textContent('#balade'), /1,5 km/);
    assert.ok(await p.isVisible('[data-balade=guider]'));
    await a('portee');
    await p.waitForSelector('text=Le trait entoure');
    await p.click('[data-profil=pedestrian]');
    await p.waitForSelector('[data-profil=pedestrian][aria-pressed=true]');
    await a('weekend');
    await p.click('#balade [data-balade=avoir]');
    await p.waitForFunction(() => document.getElementById('nb-carnet').textContent === '1');
    assert.ok(await dansLaPage(p));
    await p.click('#balade [data-lieu]');
    await p
      .waitForFunction(
        () =>
          /10\sh à 18\sh/.test(document.getElementById('infos').textContent) ||
          /jour et nuit/.test(document.getElementById('infos').textContent),
        null,
        { timeout: 2500 },
      )
      .then(
        () => {
          throw new Error('horaires d’un autre lieu');
        },
        () => {},
      );
    assert.deepEqual(erreurs, []);
    const b = await ouvrir(PC, { sans3D: true, panneAgenda: true });
    await b.aller('Alpha');
    await b.etat('3 lieux');
    await b.p.$eval('[data-action=sorties]', x => x.click());
    await b.p.waitForSelector('text=L’agenda ne répond pas');
    assert.deepEqual(b.erreurs, []);
  },
  async 'être guidé, et enregistrer sa marche'() {
    const { p, erreurs, aller, etat } = await ouvrir(
        { ...TEL, permissions: ['geolocation'], geolocation: { latitude: 47.5, longitude: 5.5, accuracy: 5 } },
        { sans3D: true },
      ),
      va = (la, lo) => p.context().setGeolocation({ latitude: la, longitude: lo, accuracy: 5 });
    await aller('Alpha');
    await etat('3 lieux');
    await p.$eval('[data-action=randos]', x => x.click());
    await p.click('#balade [data-rando]');
    await p.click('[data-balade=guider]');
    await p.waitForSelector('#guide:has-text("Tout droit")');
    await va(47.5, 5.505);
    await p.waitForSelector('#guide:has-text("Reste : 1,1 km")');
    await va(47.503, 5.505);
    await p.waitForSelector('#guide:has-text("Le chemin est à 330 m, au sud")');
    await va(47.5, 5.52);
    await p.waitForSelector('#guide:has-text("au bout")');
    assert.ok(await dansLaPage(p));
    await p.click('[data-guide=arret]');
    assert.ok(await p.isHidden('#guide'));
    await va(47.5, 5.5);
    await p.$eval('[data-action=marche]', x => x.click());
    await p.waitForSelector('#guide b:has-text("0 m")');
    for (const lo of [5.5004, 5.5008, 5.5012]) {
      await p.waitForTimeout(2600);
      await va(47.5, lo);
    }
    await p
      .waitForFunction(() => /^90\sm/.test(document.querySelector('#guide b')?.textContent), null, { timeout: 5000 })
      .catch(async () => {
        throw new Error('marche : ' + (await p.textContent('#guide')) + (await p.evaluate(() => localStorage.getItem('alentours_marche'))));
      });
    await p.click('[data-guide=arret]');
    await p.waitForSelector('#balade h2:has-text("Marche du")');
    await p.$eval('[data-quoi=carnet]', x => x.click());
    await p.waitForSelector('[data-marche]');
    assert.deepEqual(erreurs, []);
  },
  async 'album, film, liste par lien, endroits gardés, photo refaite'() {
    const { p, erreurs, aller, etat } = await ouvrir({ ...TEL, permissions: ['camera'] }, { sans3D: true });
    await p.evaluate(() => {
      navigator.share = undefined;
      Object.defineProperty(navigator, 'clipboard', {
        value: {
          writeText: async t => {
            window.lien = t;
          },
        },
      });
    });
    await aller('Alpha');
    await etat('3 lieux');
    await p.click('#garder-endroit');
    await p.waitForSelector('#garder-endroit[aria-pressed=true]');
    await p.click('#liste >> text=Château Test');
    await p.click('[data-statut=visite]');
    await p.setInputFiles('#ajout-photo', path.join(RACINE, 'icone-512.png'));
    await p.waitForSelector('#photos img');
    await p.click('.fermer');
    await p.click('#liste >> text=Belvédère Alpha');
    await p.click('[data-statut=avoir]');
    await p.waitForSelector('[data-statut=avoir][aria-pressed=true]');
    await p.click('.fermer');
    await p.$eval('[data-quoi=carnet]', x => x.click());
    await p.click('[data-carnet=album]');
    await p.waitForSelector('#album img');
    assert.ok(await dansLaPage(p));
    await p.click('[data-album=fermer]');
    await p.click('[data-carnet=film]');
    await p.waitForSelector('#film-annee .legende:has-text("Château Test")', { timeout: 9000 });
    await p.click('#film-annee .fermer');
    await p.click('[data-carnet=envoyer]');
    await p.waitForFunction(() => window.lien);
    const lien = await p.evaluate(() => window.lien);
    await p.click('nav a[href="#temps"]');
    await p.setInputFiles('#photo-ancienne', path.join(RACINE, 'icone-512.png'));
    await p.click('[data-r=prendre]:enabled');
    await p.waitForSelector('[data-r=garder]');
    await p.click('#refaire [data-r=fermer]');
    await p.click('#espace');
    await p.waitForSelector('[data-favori]:has-text("Alpha")');
    assert.deepEqual(erreurs, []);
    const b = await ouvrir(TEL, { sans3D: true });
    await b.p.goto('about:blank');
    await b.p.goto(lien);
    await b.p.click('#recue [data-r=garder]');
    await b.p.waitForSelector('#liste >> text=Belvédère Alpha');
    await b.p.evaluate(() => {
      location.hash = 'liste=abc';
    });
    await b.p.waitForSelector('text=lien de liste est incomplet');
    assert.deepEqual(b.erreurs, []);
  },
  async 'deux changements au même instant sont gardés tous les deux'() {
    const { p, erreurs, aller, etat } = await ouvrir(TEL, { sans3D: true });
    await aller('Alpha');
    await etat('3 lieux');
    await p.click('#liste >> text=Château Test');
    await p.click('[data-statut=visite]');
    await p.waitForSelector('#avis:not([hidden])');
    await p.evaluate(() => {
      // la note part pendant que les étoiles s'enregistrent encore
      const put = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (v) {
        const r = put.call(this, v);
        if (v.etoiles === 4 && !window.__fait) {
          window.__fait = true;
          document.getElementById('note').value = 'Belle tour';
          document.getElementById('note').dispatchEvent(new Event('input'));
          document.getElementById('fiche').close();
        }
        return r;
      };
    });
    await p.click('[data-etoile="4"]');
    await p.waitForSelector('#fiche:not([open])', { state: 'attached' });
    await p.waitForTimeout(700);
    await p.reload();
    await etat('3 lieux');
    await p.click('#liste >> text=Château Test');
    assert.equal(await p.inputValue('#note'), 'Belle tour');
    assert.equal(await p.getAttribute('[data-etoile="4"]', 'aria-pressed'), 'true');
    assert.deepEqual(erreurs, []);
  },
  async 'ville inconnue'() {
    const { p, aller } = await ouvrir(TEL);
    await aller('Zzzzz');
    await p.waitForSelector('text=Aucun endroit trouvé');
  },
};
let rate = 0;
const lancer = async ([nom, f]) => {
  const t = Date.now();
  try {
    await f();
    console.log('✔', nom, `(${((Date.now() - t) / 1000).toFixed(1)} s)`);
  } catch (e) {
    rate++;
    console.log('✘', nom, '\n  ', String(e.stack).slice(0, 700));
  }
};
// Le relief occupe tout le processeur quand il n'y a pas de carte graphique : il passe seul, après les autres.
const T = Object.entries(ESSAIS).filter(
    ([nom]) => !process.argv[2] || (process.argv[2] === 'sans-relief' ? !nom.startsWith('relief') : nom.includes(process.argv[2])),
  ),
  seul = ([nom]) => nom.startsWith('relief');
await Promise.all(T.filter(x => !seul(x)).map(lancer));
for (const x of T.filter(seul)) await lancer(x);
await navigateur.close();
serveur.close();
process.exit(rate ? 1 : 0);
