import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../vendor/astronomie/astronomie.js';
import * as T from '../vendor/satellite/satellite.js';
import * as N from '../js/astre.js';
import { ages, tempsPasse, lireAurores } from '../js/calculs.js';
const Q = new Date('2026-12-27T14:00Z'),
  proche = (a, b, min) => assert.ok(Math.abs(a - new Date(b)) < min * 6e4, `${a?.toISOString()} au lieu de ${b}`);
test('Paris, 27 décembre 2026 : soleil', () => {
  const n = N.nuit(A, 48.85, 2.35, Q);
  proche(n.coucher, '2026-12-27T16:00Z', 3);
  proche(n.lever, '2026-12-28T07:44Z', 3);
});
test('en pleine nuit, c’est la nuit en cours', () => {
  const n = N.nuit(A, 48.85, 2.35, new Date('2026-12-28T02:00Z'));
  proche(n.coucher, '2026-12-27T16:00Z', 3);
});
test('fin juin à Paris, jamais tout à fait noir', () => assert.equal(N.nuit(A, 48.85, 2.35, new Date('2026-06-21T14:00Z')).noir, null));
test('partout en France et toute l’année, une nuit est trouvée', () => {
  for (const [la, lo] of [
    [51, 2.4],
    [41.4, 9.2],
    [-21, 55.5],
    [4.9, -52.3],
    [16.2, -61.5],
  ])
    for (let j = 0; j < 365; j += 13)
      for (const h of [2, 7, 15, 22]) {
        const n = N.nuit(A, la, lo, new Date(Date.UTC(2027, 0, 1 + j, h)));
        assert.ok(n && n.lever > n.coucher && n.debut >= n.coucher && n.fin <= n.lever && n.fin > n.debut, `${la} ${j} ${h}`);
      }
});
test('pleine lune du 22 janvier 2027 et éclipse du 2 août 2027', () => {
  const L = N.calendrier(A, 43.6, 1.44, Q);
  proche(L.find(x => x.nom === 'Pleine lune' && x.quand > new Date('2027-01-10')).quand, '2027-01-22T12:17Z', 5);
  assert.ok(L.some(x => x.nom === 'Éclipse de soleil' && x.quand.toISOString().startsWith('2027-08-02')));
});
test('nom de la lune', () => {
  const n = N.nuit(A, 48.85, 2.35, new Date('2027-01-22T14:00Z'));
  assert.equal(N.lune(A, n, n.debut).nom, 'Pleine lune');
});
test('station : passages courts, au-dessus de l’horizon, la nuit', () => {
  const P = N.passages(
    A,
    T,
    {
      line1: '1 25544U 98067A   26360.66968306  .00005637  00000+0  10664-3 0  9991',
      line2: '2 25544  51.6322  67.3895 0006565 170.3643 189.7473 15.50007816601598',
    },
    48.85,
    2.35,
    Q,
    8,
  );
  assert.ok(P.length);
  for (const p of P) {
    assert.ok(p.fin - p.debut < 8 * 6e4 && p.h >= 10);
    assert.ok(N.position(A, 'Sun', p.debut, new A.Observer(48.85, 2.35, 0)).h < -6);
  }
});
test('étoile polaire : au nord, à la hauteur de la latitude', () => {
  const [x, y, z] = N.versLieu(37.95, 89.26, 5, 45);
  assert.ok(y > 0.69 && Math.abs(x) < 0.02 && Math.abs(z - 0.707) < 0.02);
});
test('même direction que la bibliothèque', () => {
  const q = Q,
    obs = new A.Observer(45, 3, 0),
    e = A.Equator('Jupiter', q, obs, true, true),
    h = A.Horizon(q, obs, e.ra, e.dec),
    v = N.versLieu(e.ra * 15, e.dec, A.SiderealTime(q) + 3 / 15, 45),
    r = Math.PI / 180;
  assert.ok(Math.abs(v[2] - Math.sin(h.altitude * r)) < 1e-3 && Math.abs(v[0] - Math.sin(h.azimuth * r) * Math.cos(h.altitude * r)) < 1e-3);
});
test('note du soir', () => {
  const n = N.nuit(A, 48.85, 2.35, Q),
    S = (c, p) =>
      Array.from({ length: 30 }, (_, i) => ({
        time: new Date(+Q + i * 36e5).toISOString(),
        data: { instant: { details: { cloud_area_fraction: c } }, next_1_hours: { details: { precipitation_amount: p } } },
      }));
  assert.match(N.noteDuSoir(S(5, 0), n, { part: 0.1 }).mot, /Beau ciel/);
  assert.match(N.noteDuSoir(S(5, 2), n, { part: 0.1 }).mot, /Pluie/);
  assert.match(N.noteDuSoir(S(90, 0), n, { part: 0.1 }).mot, /Trop/);
  assert.equal(N.noteDuSoir([], n, { part: 0.1 }), null);
});
test('âge des bâtiments, météo passée, aurores', () => {
  const a = ages([1850, 1950, 1960, 2010, null].map(x => ({ properties: { date_d_apparition: x && x + '-01-01Z' } })));
  assert.equal(a.dates, 4);
  assert.deepEqual(
    a.tranches.map(t => t.n),
    [1, 0, 2, 0, 1],
  );
  assert.equal(tempsPasse({}), null);
  assert.equal(tempsPasse({ daily: { temperature_2m_max: [null] } }), null);
  assert.equal(lireAurores([], Q), null);
  assert.equal(
    lireAurores(
      [
        { time_tag: '2026-12-20T00:00:00', kp: 9 },
        { time_tag: '2026-12-28T00:00:00', kp: 3 },
      ],
      Q,
    ).kp,
    3,
  );
});
