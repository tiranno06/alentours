import test from 'node:test';
import assert from 'node:assert/strict';
import * as So from '../js/sorties.js';
import { longueur } from '../js/calculs.js';

test('le week-end qui vient, à l’heure de Paris', () => {
  assert.deepEqual(So.weekEnd(new Date('2026-12-28T12:00:00Z')), { samedi: '2027-01-02', dimanche: '2027-01-03', commence: false });
  assert.deepEqual(So.weekEnd(new Date('2027-01-03T12:00:00Z')), { samedi: '2027-01-02', dimanche: '2027-01-03', commence: true });
  assert.equal(So.weekEnd(new Date('2027-01-01T23:30:00Z')).commence, true); // déjà samedi à Paris
});
const ev = (nom, T, plus = {}) => ({
  title_fr: nom,
  timings: JSON.stringify(T.map(([a, b]) => ({ begin: a, end: b }))),
  location_coordinates: { lat: 45, lon: 5 },
  location_name: 'Salle',
  ...plus,
});
test('événements : seulement ceux qui ont lieu ces jours-là', () => {
  const s = ['2027-01-02T20:00:00+01:00', '2027-01-02T22:00:00+01:00'],
    L = So.lireSorties(
      {
        results: [
          ev('concert', [s]),
          ev('concert', [s]),
          ev('autre semaine', [['2027-01-09T20:00:00+01:00', '2027-01-09T22:00:00+01:00']]),
          ev('annulé', [s], { status: '{"id":6}' }),
          ev('en ligne', [s], { attendancemode: '{"id":2}' }),
          ev('piégé', [s], { canonicalurl: 'javascript:alert(1)', location_name: 'B' }),
          { title_fr: 'abîmé', timings: '{' },
        ],
      },
      45,
      5,
      '2027-01-02',
      '2027-01-03',
      new Date('2026-12-28T12:00:00Z'),
    );
  assert.deepEqual(
    L.map(x => x.nom),
    ['Concert', 'Piégé'],
  );
  assert.equal(L[1].url, '');
  assert.deepEqual(So.lireSorties(null, 45, 5, '2027-01-02', '2027-01-03', new Date()), []);
});
test('morceaux de chemin recollés, même à l’envers', () => {
  const p = i => [5 + i / 1000, 45],
    T = So.assembler(
      [
        [p(4), p(5), p(6)],
        [p(2), p(1), p(0)],
        [p(2), p(3), p(4)],
        [
          [6, 46],
          [6.1, 46],
        ],
      ],
      45,
      5,
    );
  assert.equal(T.length >= 7, true);
  assert.ok(Math.abs(longueur(T) - longueur([p(0), p(6)])) < 2);
  assert.deepEqual(So.assembler([], 45, 5), []);
  assert.equal(
    So.garderAutour(
      [
        [0, 45],
        [5, 45],
        [5.001, 45],
        [9, 45],
      ],
      45,
      5,
      2000,
    ).length,
    2,
  );
});
test('deux jours : lieux variés, partagés en deux, sans oublier ni doubler', () => {
  const L = Array.from({ length: 40 }, (_, i) => ({
      id: 'x' + i,
      nom: 'Lieu ' + i,
      famille: ['chateau', 'cascade', 'religieux', 'grotte'][i % 4],
      photo: 'p',
      article: 'a',
      la: 45 + Math.sin(i) * 0.1,
      lo: 5 + Math.cos(i) * 0.1,
      distance: 3000 + i * 300,
    })),
    [a, b] = So.programme(L, 45, 5);
  assert.equal(a.length, 3);
  assert.equal(b.length, 3);
  assert.equal(new Set([...a, ...b].map(x => x.id)).size, 6);
  assert.ok(new Set([...a, ...b].map(x => x.famille)).size >= 3);
  assert.deepEqual(So.programme([], 45, 5), [[], []]);
});
test('guidage : position sur le tracé, virage, aller-retour', () => {
  const T = [
      [5, 45],
      [5.01, 45],
      [5.01, 45.01],
    ],
    s = So.surTrace(T, 45.0002, 5.005);
  assert.ok(s.ecart > 15 && s.ecart < 30);
  assert.ok(Math.abs(s.fait - 393) < 8);
  assert.ok(s.retour > 170 && s.retour < 190);
  const v = So.prochainVirage(T, s.fait);
  assert.equal(v.cote, 'à gauche');
  assert.ok(Math.abs(v.dans - 393) < 10);
  assert.equal(So.prochainVirage(T, 900), null);
  const R = [
    [5, 45],
    [5.01, 45],
    [5, 45],
  ];
  assert.ok(So.surTrace(R, 45, 5.002, 0).fait < 200);
  assert.ok(So.surTrace(R, 45, 5.002, 1300).fait > 1300);
});
test('enregistrement : ni positions floues, ni tremblement sur place, ni bond', () => {
  const P = [],
    a = (la, quand, precision = 8) => So.ajouterPosition(P, { la, lo: 5, quand, precision });
  assert.equal(a(45, 1000), true);
  assert.equal(a(45.00001, 5000), false);
  assert.equal(a(45.001, 9000, 90), false);
  assert.equal(a(45.0002, 20000), true);
  assert.equal(a(46, 25000), false);
  assert.equal(P.length, 2);
  const Q = [[5, 40, 1000]];
  assert.equal(So.ajouterPosition(Q, { la: 45, lo: 5, quand: 3000, precision: 5 }), true);
  assert.deepEqual(Q, [[5, 45, 3000]]); // première position fausse
});
test('horaires en français', () => {
  assert.equal(So.horairesFr('24/7'), 'ouvert jour et nuit');
  assert.equal(So.horairesFr('Tu-Su 10:00-18:30; Mo off').replace(/\u00a0/g, ' '), 'mar. à dim. 10 h à 18 h 30 ; lun. fermé');
  assert.equal(
    So.horairesFr('Mar 15-Oct 31 10:00-18:00; May 01 off').replace(/\u00a0/g, ' '),
    '15 mars à 31 oct. 10 h à 18 h ; 1er mai fermé',
  );
  assert.equal(So.horairesFr(''), '');
});
test('risques officiels', () => {
  const R = So.lireRisques({
    liste: { data: [{ risques_detail: [{ num_risque: '11' }, { num_risque: '117' }, { num_risque: '18' }] }] },
    seisme: { data: [{ code_zone: '4', zone_sismicite: '4 - MOYENNE' }] },
    radon: { data: [{ classe_potentiel: '3' }] },
    argile: { exposition: 'Exposition moyenne' },
    arretes: {
      results: 2,
      data: [
        { date_debut_evt: '01/02/1999', libelle_risque_jo: 'Tempête' },
        { date_debut_evt: '01/02/2020', libelle_risque_jo: 'Sécheresse' },
      ],
    },
  });
  assert.deepEqual(
    R.risques.map(r => r.nom),
    ['Inondation', 'Séisme', 'Radon, gaz naturel du sol', 'Argile sous les maisons, ici même'],
  );
  assert.equal(R.risques[0].detail, 'submersion par la mer');
  assert.equal(R.risques[3].detail, 'risque de fissures moyen');
  assert.equal(R.derniere.annee, 2020);
  assert.deepEqual(So.lireRisques({}).risques, []);
});
