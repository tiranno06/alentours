import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../js/calculs.js';

test('« de » devant un nom de lieu', () => {
  for (const [n, r] of [
    ['Annecy', 'd’Annecy'],
    ['Le Mans', 'du Mans'],
    ['Les Mureaux', 'des Mureaux'],
    ['La Rochelle', 'de La Rochelle'],
    ['Étampes', 'd’Étampes'],
    ['Yvetot', 'd’Yvetot'],
    ['Yutz', 'de Yutz'],
    ['Hyères', 'de Hyères'],
    ['Lyon', 'de Lyon'],
    ['Leers', 'de Leers'],
  ])
    assert.equal(C.de(n), r);
});
test('noms en majuscules', () => {
  assert.equal(C.nomPropre('ECOLE PRIMAIRE PUBLIQUE DES FINS'), 'Ecole Primaire Publique des Fins');
  assert.equal(C.nomPropre("12 RUE DE L'EGLISE"), "12 Rue de l'Eglise");
  assert.equal(C.nomPropre('Collège Raoul Blanchard'), 'Collège Raoul Blanchard');
  assert.equal(C.nomPropre('ZAC DU GRAND PRÉ'), 'ZAC du Grand Pré');
  assert.equal(C.nomPropre('ANNECY'), 'Annecy');
  assert.equal(C.nomPropre('Ecole élémentaire VAUGELAS'), 'Ecole élémentaire VAUGELAS'.replace('VAUGELAS', 'VAUGELAS'));
  assert.equal(C.nomPropre(''), '');
});
test('le bon jour : gris ou froid n’est pas « beau »', () => {
  const j = x => ({ jour: '2026-12-28', pluie: 0, vent: 10, nuages: 20, temperature: 15, ...x }),
    f = x => {
      const m = C.meilleurJour([j(x)]);
      return m.beau ? 'beau' : m.correct ? 'correct' : 'non';
    };
  assert.equal(f({}), 'beau');
  assert.equal(f({ nuages: 95, temperature: 7 }), 'correct');
  assert.equal(f({ temperature: -4 }), 'non');
  assert.equal(f({ pluie: 6 }), 'non');
  assert.equal(f({ vent: 60 }), 'non');
});
test('restrictions identiques regroupées, quelle que soit l’apostrophe', () => {
  const u = (nom, description) => ({ nom, description, concerneParticulier: true }),
    R = C.lireSecheresse([
      {
        type: 'AEP',
        niveauGravite: 'alerte',
        usages: [
          u('Arrosage des jardins potagers', 'Interdit de 9 h à 20 h'),
          u('Arrosage des pelouses', "Sensibiliser à l'économie"),
          u('Nettoyage des façades', 'Sensibiliser à l’économie '),
        ],
      },
    ]);
  assert.deepEqual(
    R.regles.map(r => r.nom),
    ['Arroser le potager', 'Arroser la pelouse et les fleurs, nettoyer façade et terrasse'],
  );
});
test('points de vue sans nom : regroupés et situés', () => {
  const v = (id, la, nom = '') => ({ id, nom, famille: 'vue', type: 'Point de vue', la, lo: 5, source: 'OpenStreetMap' }),
    L = C.fusionner(
      [v('a', 47.02), v('b', 47.021), v('c', 47.05), { id: 'x', nom: 'Château A', famille: 'chateau', la: 47.0215, lo: 5, source: 'IGN' }],
      47,
      5,
      10,
    );
  assert.equal(L.filter(x => x.famille === 'vue').length, 2);
  assert.equal(L.find(x => x.famille === 'vue').voisin, 'Château A');
  assert.equal(L.find(x => x.id === 'c').voisin, '');
});
test('le château passe avant le magasin', () => {
  const x = (id, nom, famille, distance, plus) => ({ id, nom, famille, distance, ...plus }),
    L = C.parInteret(
      [
        x('m', 'Magasin de chaussures', 'monument', 100),
        x('i', 'Immeuble', 'monument', 150, { photo: 'p' }),
        x('c', 'Château', 'chateau', 900, { photo: 'p', article: 'a' }),
      ],
      10,
    );
  assert.equal(L[0].id, 'c');
  assert.equal(L.length, 3);
});
test('une borne de puisage n’est pas un moulin', () =>
  assert.deepEqual(
    C.lieuxDePoints([
      { sorte: 'moulin', nom: 'Borne puisage', la: 1, lo: 1 },
      { sorte: 'moulin', nom: 'moulin Bas', la: 1, lo: 2 },
    ]).map(x => x.nom),
    ['Moulin Bas'],
  ));
