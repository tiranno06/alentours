import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calculs.js';
const T = [
  [5.5, 47.5],
  [5.51, 47.5],
  [5.51, 47.51],
];
test('point à une distance et une direction', () => {
  for (const cap of [0, 90, 200]) {
    const [a, o] = C.vers(47.5, 5.5, cap, 2000);
    assert.ok(Math.abs(C.distance(47.5, 5.5, a, o) - 2000) < 5);
  }
  assert.ok(C.vers(47.5, 5.5, 90, 1000)[1] > 5.5);
});
test('tracé : longueur et points réguliers', () => {
  const l = C.longueur(T),
    P = C.reechantillonner(T, 11);
  assert.equal(P.length, 11);
  assert.ok(Math.abs(P[10][2] - l) < 0.01);
  assert.deepEqual(P[10].slice(0, 2), T[2]);
  for (let i = 1; i < 11; i++) assert.ok(Math.abs(P[i][2] - P[i - 1][2] - l / 10) < 0.01);
  assert.equal(C.reechantillonner([T[0], T[0]], 5).length, 1);
});
test('dénivelé sans les petites bosses', () => {
  const d = C.denivele([100, 102, 99, 150, 148, 120, 122]);
  assert.equal(d.montee, 50);
  assert.equal(d.descente, 30);
  assert.equal(d.max, 150);
});
test('durée', () => {
  assert.equal(C.enDuree(1.5), '1\u00a0h\u00a030');
  assert.equal(C.enDuree(2), '2\u00a0h');
  assert.equal(C.enDuree(0.01), '5 min');
  assert.equal(C.enDuree(0.999), '1\u00a0h');
});
test('GPX : aller et retour, textes sûrs, fichier vide refusé', () => {
  const g = C.lireGpx(C.versGpx('A & <b>', T, [{ la: 47.5, lo: 5.5, nom: '"x"' }]));
  assert.equal(g.nom, 'A & <b>');
  assert.deepEqual(g.trace, T);
  assert.throws(() => C.lireGpx('<gpx></gpx>'), /tracé/);
  assert.equal(C.lireGpx('<gpx><rte><rtept lon="1" lat="45"/><rtept lat="45.1" lon="1.1"></rtept></rte></gpx>').trace.length, 2);
});
test('lieux le long du chemin, dans l’ordre', () => {
  const L = C.leLong(
    [
      { id: 'b', la: 47.509, lo: 5.5105 },
      { id: 'loin', la: 47.6, lo: 5.5 },
      { id: 'a', la: 47.5005, lo: 5.505 },
    ],
    T,
    200,
  );
  assert.deepEqual(
    L.map(x => x.id),
    ['a', 'b'],
  );
  assert.ok(L[0].le > 300 && L[0].le < 450);
});
test('répartir : un lieu par morceau, le mieux documenté', () =>
  assert.deepEqual(
    C.repartir(
      [
        { id: 1, le: 0 },
        { id: 2, le: 10, photo: 'x' },
        { id: 3, le: 90 },
      ],
      100,
      2,
    ).map(x => x.id),
    [2, 3],
  ));
test('boucle : trois étapes, accrochées aux lieux proches', () => {
  const E = C.etapesBoucle([], 47.5, 5.5, 8000, 0);
  assert.equal(E.length, 3);
  const [e] = E,
    x = C.etapesBoucle([{ id: 1, nom: 'Fort', la: e.la + 0.0005, lo: e.lo }], 47.5, 5.5, 8000, 0);
  assert.equal(x[0].lieu.id, 1);
});
test('badges', () => {
  const b = C.badges({ a: { statut: 'visite', famille: 'chateau', dep: '21', photos: ['x'] }, b: { statut: 'avoir', famille: 'chateau' } });
  assert.deepEqual([b[0].n, b[0].but, b[0].gagne], [1, 5, 1]);
  assert.equal(b[1].n, 1);
});
test('position d’une photo', () => {
  const t = new ArrayBuffer(200),
    v = new DataView(t),
    o = 12,
    s = (p, x) => [...x].forEach((c, i) => v.setUint8(p + i, c.charCodeAt(0))),
    champ = (p, k, type, n, val) => {
      v.setUint16(p, k);
      v.setUint16(p + 2, type);
      v.setUint32(p + 4, n);
      typeof val === 'string' ? s(p + 8, val) : v.setUint32(p + 8, val);
    };
  v.setUint16(0, 0xffd8);
  v.setUint16(2, 0xffe1);
  v.setUint16(4, 190);
  s(6, 'Exif');
  s(o, 'MM');
  v.setUint16(o + 2, 42);
  v.setUint32(o + 4, 8);
  v.setUint16(o + 8, 1);
  champ(o + 10, 0x8825, 4, 1, 26);
  v.setUint16(o + 26, 4);
  champ(o + 28, 1, 2, 2, 'N');
  champ(o + 40, 2, 5, 3, 90);
  champ(o + 52, 3, 2, 2, 'W');
  champ(o + 64, 4, 5, 3, 114);
  [
    [47, 1],
    [30, 1],
    [0, 1],
    [1, 1],
    [30, 1],
    [36, 1],
  ].forEach(([a, b], i) => {
    v.setUint32(o + 90 + i * 8, a);
    v.setUint32(o + 94 + i * 8, b);
  });
  const p = C.positionPhoto(t);
  assert.ok(Math.abs(p.la - 47.5) < 1e-9 && Math.abs(p.lo + 1.51) < 1e-9);
  assert.equal(C.positionPhoto(new ArrayBuffer(4)), null);
  assert.equal(C.positionPhoto(t.slice(0, 60)), null);
});
test('sauvegarde : note bornée', () =>
  assert.equal(C.verifierSauvegarde({ site: 'alentours', carnet: [{ id: 'a', la: 1, lo: 1, etoiles: 99 }] })[0].etoiles, 5));
