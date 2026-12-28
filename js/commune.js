// Onglet « Ma commune » : l'eau, les ventes, les comptes et les risques de la commune où se trouve l'endroit choisi.
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, JOUR } from './reseau.js';
import { lireRisques } from './sorties.js';
import { VIE, comparer, avecHabitants, population } from './vie.js';

const { esc, majuscule } = C,
  $ = id => document.getElementById(id);
const euros = n => Math.round(n).toLocaleString('fr-FR') + ' €',
  nombre = n => n.toLocaleString('fr-FR');
const jour = d => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
let vu = '',
  demande = 0,
  ici = null;

export function montrer(endroit) {
  const cle = endroit ? endroit.la + ',' + endroit.lo : '';
  if (!endroit || cle === vu) return;
  vu = cle;
  ici = endroit;
  charger();
}
const poser = (id, html) => {
  $('c-' + id).innerHTML = html;
};
const panne = (nom, id) =>
  `<p class="panne">${nom} ne répond pas. <button type="button" class="lien" data-refaire="${id}">Réessayer</button></p>`;
const vieille = d => (d ? `<p class="source">Source injoignable : chiffres enregistrés le ${d.toLocaleDateString('fr-FR')}.</p>` : '');

async function charger() {
  const moi = ++demande;
  for (const k of ['eau', 'ventes', 'comptes', 'risques']) poser(k, '<p class="doux">Lecture…</p>');
  $('commune-chiffres').textContent = 'Recherche de la commune…';
  let c;
  try {
    c = (await lire(S.commune(ici.la, ici.lo), { duree: 30 * JOUR })).donnees[0];
  } catch {
    if (moi === demande) {
      vu = '';
      vider(panne('La liste des communes', 'tout'));
    }
    return;
  }
  if (moi !== demande) return;
  if (!c) return vider('Aucune commune française à cet endroit.');
  c = await avecHabitants(c);
  if (moi !== demande) return;
  document.dispatchEvent(new CustomEvent('commune-connue', { detail: c.nom }));
  const km2 = c.surface / 100;
  $('commune-chiffres').textContent =
    [
      c.population ? nombre(c.population) + (c.population > 1 ? ' habitants' : ' habitant') : '',
      km2 ? nombre(Math.round(km2 * 10) / 10) + ' km²' : '',
      c.population && km2 ? nombre(Math.round(c.population / km2)) + ' habitants par km²' : '',
    ]
      .filter(Boolean)
      .join(', ') + '.';
  ici = { ...ici, commune: c };
  resumer(moi);
  for (const k of Object.keys(PARTIES)) lancer(k, moi);
  faites.clear();
  document.querySelectorAll('#vie details').forEach(d => {
    poser(d.dataset.vie, '<p class="doux">Lecture…</p>');
    if (d.open) ouvrirVie(d);
  });
}
function vider(texte) {
  $('c-resume').innerHTML = '';
  $('commune-chiffres').innerHTML = texte;
  for (const k of ['eau', 'ventes', 'comptes', 'risques']) poser(k, '<p class="doux">Rien à afficher.</p>');
}
async function lancer(k, moi) {
  const [nom, f] = PARTIES[k] || VIE[k].slice(1);
  let html;
  try {
    html = await f(ici.commune, ici);
  } catch {
    html = panne(nom, k);
  }
  if (moi === demande) poser(k, html);
}

// L'essentiel en un coup d'œil : chaque case mène à sa rubrique. Les lectures sont celles des rubriques, faites une seule fois.
const RESUME = {
  eau: [
    'Eau du robinet',
    async c => {
      const E = C.lireEau(
        (await lire(S.eau(c.code, new Date(Date.now() - 365 * JOUR).toLocaleDateString('sv-SE')), { duree: JOUR })).donnees.data || [],
      );
      return !E.controles
        ? ['Inconnue', 'aucun contrôle publié']
        : E.mauvais
          ? [`${E.mauvais} sur ${E.controles}`, 'contrôles hors limites', 1]
          : ['Conforme', E.controles > 1 ? `aux ${E.controles} contrôles` : 'au seul contrôle'];
    },
  ],
  ventes: [
    'Logement',
    async c => {
      if (/^(57|67|68|976)/.test(c.code)) return ['Inconnu', 'non publié ici'];
      const v = C.lireVentes((await lire(S.ventes(c.code), { duree: 7 * JOUR })).donnees.data?.[0]),
        b = [v?.maison, v?.appartement].filter(Boolean).sort((a, b) => b.ventes - a.ventes)[0];
      return b ? [euros(b.prix), b === v.maison ? 'le m² d’une maison' : 'le m² d’un appartement'] : ['Inconnu', 'aucune vente publiée'];
    },
  ],
  comptes: [
    'Taxe foncière',
    async c => {
      const jeu = C.dernierJeu((await lire(S.listeComptes, { duree: 30 * JOUR })).donnees.results.map(x => x.dataset_id)),
        K = C.lireComptes((await lire(S.comptes(jeu, ...C.codeComptes(c.code)), { duree: 30 * JOUR })).donnees.results?.[0]);
      return K?.taxe == null
        ? ['Inconnue', '']
        : [
            nombre(K.taxe) + ' %',
            K.taxeMoyenne && K.taxeMoyenne !== K.taxe ? `moyenne : ${nombre(K.taxeMoyenne)} %` : 'taux de la commune',
          ];
    },
  ],
  habitants: [
    'Habitants',
    async c => {
      const P = await population(c.code),
        a = P?.find(x => x.an === 1999)?.n,
        z = P?.at(-1)?.n;
      if (!a || !z) return [nombre(c.population || 0), ''];
      const e = Math.round((z / a - 1) * 100);
      return [(e > 0 ? '+' : e < 0 ? '−' : '') + Math.abs(e) + ' %', 'depuis 1999'];
    },
  ],
  secheresse: [
    'Restrictions d’eau',
    async (c, i) => {
      let Z;
      try {
        Z = (await lire(S.secheresse(i.la, i.lo, c.code), { duree: JOUR / 2 })).donnees;
      } catch (e) {
        if (!/404/.test(e.message)) throw e;
      }
      const R = C.lireSecheresse(Z);
      return R
        ? [
            { vigilance: 'Vigilance', alerte: 'Alerte', alerte_renforcee: 'Renforcées', crise: 'Crise' }[R.niveau],
            'voir les règles',
            R.niveau !== 'vigilance',
          ]
        : ['Aucune', 'en ce moment'];
    },
  ],
};
function resumer(moi) {
  $('c-resume').innerHTML =
    Object.entries(RESUME)
      .map(([k, [nom]]) => `<button type="button" data-vers="${k}"><small>${nom}</small><b>…</b><small></small></button>`)
      .join('') +
    '<button type="button" data-vers="vie"><small>Et aussi</small><b>La vie ici</b><small>écoles, services, élus…</small></button>';
  for (const [k, [, f]] of Object.entries(RESUME))
    f(ici.commune, ici)
      .catch(() => ['–', 'source injoignable'])
      .then(([v, d, alerte]) => {
        const b = moi === demande && document.querySelector(`#c-resume [data-vers=${k}]`);
        if (!b) return;
        b.children[1].textContent = v;
        b.children[2].textContent = d;
        b.classList.toggle('attention', !!alerte);
      });
}
$('c-resume').addEventListener('click', e => {
  const k = e.target.closest('[data-vers]')?.dataset.vers;
  if (!k) return;
  const d = document.querySelector(`#vie [data-vie=${k}]`),
    z = d || (k === 'vie' ? $('vie').previousElementSibling : $('c-' + k).previousElementSibling);
  if (d) d.open = true;
  const aller = () => z.scrollIntoView({ block: 'start' }),
    zone = z.closest('.defile');
  let libre = true;
  aller(); // les rubriques du dessus se remplissent encore : on se recale, sauf si la personne a repris la main
  for (const g of ['wheel', 'touchstart'])
    zone.addEventListener(
      g,
      () => {
        libre = false;
      },
      { once: true, passive: true },
    );
  for (const t of [500, 1200, 2500])
    setTimeout(() => {
      if (libre) aller();
    }, t);
});

// Les rubriques repliées ne demandent leurs données qu'à l'ouverture.
const faites = new Set();
$('vie').innerHTML = Object.entries(VIE)
  .map(
    ([k, [titre]]) =>
      `<details data-vie="${k}"><summary>${titre}</summary><div class="bloc" id="c-${k}"><p>Choisis d’abord un endroit.</p></div></details>`,
  )
  .join('');
function ouvrirVie(d) {
  const k = d.dataset.vie;
  if (!ici?.commune || faites.has(k)) return;
  faites.add(k);
  lancer(k, demande);
}
$('vie').addEventListener(
  'toggle',
  e => {
    if (e.target.open) ouvrirVie(e.target);
  },
  true,
);
$('vie').addEventListener('submit', async e => {
  e.preventDefault();
  const z = e.target.nextElementSibling;
  z.innerHTML = '<p class="doux">Lecture…</p>';
  try {
    z.innerHTML = await comparer(ici.commune, ...[...e.target.querySelectorAll('input')].map(i => i.value.trim()).filter(Boolean));
  } catch {
    z.innerHTML = '<p class="panne">Une des sources ne répond pas. Réessaie dans un instant.</p>';
  }
});
$('imprimer').addEventListener('click', async () => {
  if (!ici?.commune) return;
  const texte = [
    ...document.querySelectorAll('#vue-commune > h1, #vue-commune > p, #vue-commune > h2, #vue-commune > .bloc, #vie details[open]'),
  ]
    .map(x => x.innerText.trim())
    .join('\n\n');
  if (window.AppAlentours?.partager) window.AppAlentours.partager(ici.commune.nom, texte);
  else if (window.AppAlentours && navigator.clipboard) {
    await navigator.clipboard.writeText(texte).catch(() => {});
    $('imprimer').textContent = 'Texte copié';
  } else print();
});

const PARTIES = {
  eau: [
    'Hub’Eau',
    async c => {
      const depuis = new Date(Date.now() - 365 * JOUR).toLocaleDateString('sv-SE'),
        { donnees, ancienne } = await lire(S.eau(c.code, depuis), { duree: JOUR }),
        E = C.lireEau(donnees.data || []);
      if (!E.controles) return '<p>Aucun contrôle publié pour cette commune depuis un an.</p>';
      const tout = (donnees.count || 0) <= (donnees.data || []).length,
        faits = [];
      if (E.nitrates)
        faits.push(
          barre(
            'Nitrates',
            E.nitrates.valeur,
            50,
            `${esc(E.nitrates.texte)} ${esc(E.nitrates.unite)}`,
            'limite : 50 mg/L',
            E.nitrates.date,
          ),
        );
      if (E.pesticides)
        faits.push(
          barre(
            'Pesticides, au total',
            E.pesticides.valeur,
            0.5,
            E.pesticides.valeur === 0 ? 'trop peu pour être mesurés' : `${esc(E.pesticides.texte)} ${esc(E.pesticides.unite)}`,
            'limite : 0,5 µg/L',
            E.pesticides.date,
          ),
        );
      const quoi = [E.bacteries ? 'les bactéries' : '', E.chimie ? 'la chimie' : ''].filter(Boolean).join(' et ');
      return `<p class="verdict ${E.mauvais ? 'moyen' : 'bon'}"><b>${E.mauvais ? `${E.mauvais} contrôle${E.mauvais > 1 ? 's' : ''} sur ${E.controles} hors limites` : E.controles > 1 ? `Les ${E.controles} contrôles respectent les limites` : 'Le seul contrôle respecte les limites'}</b>
      <span>${E.mauvais ? `En cause : ${quoi}. Le dernier problème date du ${jour(E.dernierMauvais)}.` : ''} ${tout ? 'Contrôles des douze derniers mois' : `Contrôles les plus récents, depuis le ${jour(E.premier)}`} ; le dernier a eu lieu le ${jour(E.dernier.date)}.</span></p>${faits.join('')}
      <p class="source">Au robinet, commune entière : un quartier peut avoir une autre eau. Source : ministère de la Santé, par Hub’Eau.</p>${vieille(ancienne)}`;
    },
  ],
  ventes: [
    'La statistique des ventes',
    async c => {
      if (/^(57|67|68|976)/.test(c.code))
        return '<p>L’Alsace, la Moselle et Mayotte ne publient pas leurs ventes immobilières dans ce fichier national.</p>';
      const [moi, autres] = await Promise.all([
        lire(S.ventes(c.code), { duree: 7 * JOUR }),
        c.codeEpci ? lire(S.ventesVoisines(c.codeEpci), { duree: 7 * JOUR }).catch(() => null) : null,
      ]);
      const v = C.lireVentes(moi.donnees.data?.[0]);
      if (!v || (!v.maison && !v.appartement)) return '<p>Aucune vente publiée pour cette commune.</p>';
      const carte = (nom, b) =>
        b
          ? `<div><span>${nom}</span><b>${euros(b.prix)}<small> par m²</small></b><span>${nombre(b.ventes)} vente${b.ventes > 1 ? 's' : ''}${b.ventes < 10 ? ', trop peu pour s’y fier' : ''}</span></div>`
          : `<div><span>${nom}</span><b>–</b><span>aucune vente publiée</span></div>`;
      const V = (autres?.donnees.data || [])
        .map(C.lireVentes)
        .filter(x => x?.maison && x.maison.ventes >= 10 && x.code !== c.code)
        .slice(0, 7);
      if (v.maison) V.push({ ...v, moi: true });
      V.sort((a, b) => b.maison.prix - a.maison.prix);
      const max = Math.max(...V.map(x => x.maison.prix));
      return `<div class="duo">${carte('Maisons', v.maison)}${carte('Appartements', v.appartement)}</div>
      ${V.length > 1 && v.maison ? `<h3>Prix des maisons autour</h3><ul class="barres">${V.map((x, i) => `<li${x.moi ? ' class="moi"' : ''} style="--v:${x.maison.prix / max};--i:${i}"><span>${esc(x.nom)}</span><b>${euros(x.maison.prix)}</b></li>`).join('')}</ul>` : ''}
      <p class="source">Prix médian : la moitié des ventes est au-dessus, l’autre au-dessous. Sur les dix derniers semestres publiés.${V.length > 1 ? ' Comparaison avec les communes de la même intercommunalité où il se vend le plus de maisons.' : ''} Source : demandes de valeurs foncières, data.gouv.fr.</p>${vieille(moi.ancienne)}`;
    },
  ],
  comptes: [
    'Le ministère de l’Économie',
    async c => {
      const jeu = C.dernierJeu((await lire(S.listeComptes, { duree: 30 * JOUR })).donnees.results.map(x => x.dataset_id));
      if (!jeu) throw new Error('jeu');
      const { donnees, ancienne } = await lire(S.comptes(jeu, ...C.codeComptes(c.code)), { duree: 30 * JOUR }),
        K = C.lireComptes(donnees.results?.[0]);
      if (!K) return '<p>Les comptes de cette commune ne sont pas dans ce fichier.</p>';
      const seule = K.lignes.every(l => l.moyenne === null || l.moyenne === l.ici);
      if (seule) {
        K.taxeMoyenne = null;
        for (const l of K.lignes) l.moyenne = null;
      } // Paris est seule dans sa catégorie
      const max = Math.max(...K.lignes.flatMap(l => [Math.abs(l.ici), l.moyenne || 0]), 1);
      return `<p>En euros par habitant, en ${esc(K.annee)}. ${seule ? 'Aucune autre commune n’est comparable.' : `Le trait gris est la moyenne des ${esc(K.taille)}.`}</p>
      <ul class="barres double">${K.lignes.map((l, i) => `<li class="moi" style="--v:${Math.max(0, l.ici) / max};--m:${(l.moyenne || 0) / max};--i:${i}"><span>${l.nom}</span><b>${euros(l.ici)}</b>${l.moyenne === null ? '' : `<small>moyenne : ${euros(l.moyenne)}</small>`}</li>`).join('')}</ul>
      ${K.taxe === null ? '' : `<p>Taxe foncière sur les bâtiments : la commune applique un taux de ${nombre(K.taxe)} %${K.taxeMoyenne ? `, contre ${nombre(K.taxeMoyenne)} % en moyenne` : ''}. L’intercommunalité peut en ajouter un autre.</p>`}
      <p class="source">Une commune qui rend plus de services, ou qui reçoit beaucoup de touristes pour peu d’habitants, a des chiffres par habitant plus élevés : ce n’est pas forcément une mauvaise gestion. Source : ministère de l’Économie.</p>${vieille(ancienne)}`;
    },
  ],
  risques: [
    'Géorisques',
    async (c, i) => {
      const o = { duree: 30 * JOUR },
        liste = await lire(S.risques(c.code), o),
        [seisme, radon, argile, arretes] = await Promise.all(
          [S.zoneSismique(c.code), S.radon(c.code), S.argile(i.la, i.lo), S.arretes(c.code)].map(u =>
            lire(u, o)
              .then(r => r.donnees)
              .catch(() => null),
          ),
        ),
        R = lireRisques({ liste: liste.donnees, seisme, radon, argile, arretes });
      return `${R.risques.length ? `<ul class="lignes serres">${R.risques.map(r => `<li><b>${r.nom}</b><span>${majuscule(esc(r.detail)) || 'Risque connu dans la commune'}</span></li>`).join('')}</ul>` : '<p>Aucun risque particulier recensé pour cette commune.</p>'}
      ${R.catastrophes ? `<p>L’État y a reconnu ${R.catastrophes} catastrophe${R.catastrophes > 1 ? 's naturelles' : ' naturelle'} depuis 1982${R.derniere ? `, la dernière en ${R.derniere.annee} (${esc(R.derniere.quoi.toLowerCase().replace('et/ou', 'ou'))})` : ''}.</p>` : ''}<p><a class="bouton" href="https://www.georisques.gouv.fr/" target="_blank" rel="noopener">Rapport complet pour une adresse</a></p>
      <p class="source">Un risque présent dans la commune ne touche pas forcément chaque maison. Avant d’acheter ou de louer, demande le rapport à l’adresse exacte. Source : Géorisques, ministère de la Transition écologique.</p>${vieille(liste.ancienne)}`;
    },
  ],
};
function barre(nom, valeur, limite, texte, repere, date) {
  return `<div class="jauge${valeur > limite ? ' trop' : ''}" style="--v:${Math.min(1, valeur / limite)}"><span>${nom}</span><b>${texte}</b><small>${repere} ; mesure du ${jour(date)}</small></div>`;
}
$('vue-commune').addEventListener('click', e => {
  const k = e.target.closest('[data-refaire]')?.dataset.refaire;
  if (!k) return;
  if (k === 'tout') charger();
  else {
    poser(k, '<p class="doux">Lecture…</p>');
    lancer(k, demande);
  }
});
