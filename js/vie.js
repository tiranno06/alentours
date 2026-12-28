// Les rubriques repliées de « Ma commune ». Chacune : [titre, nom de la source, lecture → texte de la page].
import * as C from './calculs.js';
import * as S from './sources.js';
import { lire, HEURE, JOUR } from './reseau.js';
import { points } from './points.js';
import { lireRisques } from './sorties.js';

const { esc, enKm } = C,
  nombre = n => n.toLocaleString('fr-FR'),
  pour = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const jour = d => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }),
  page = (url, texte) => `<p><a class="bouton" href="${url}" target="_blank" rel="noopener">${texte}</a></p>`;
async function frais(url, duree) {
  const r = await lire(url, { duree });
  if (r.ancienne) throw new Error('trop vieux');
  return r;
} // ce qui change chaque jour n'est jamais montré périmé
export async function population(code) {
  const r = await fetch(`donnees/population/${code.startsWith('97') ? code.slice(0, 3) : code.slice(0, 2)}.json`);
  if (!r.ok) return null;
  const j = await r.json(),
    v = j.communes[code];
  return v ? j.annees.map((an, i) => ({ an, n: v[i] })).filter(x => x.n !== null) : null;
}

export const VIE = {
  habitants: [
    'Les habitants',
    'La liste des communes',
    async c => {
      const [g, P] = await Promise.all([
        lire(S.gentile(c.code))
          .then(r => r.donnees.data?.[0]?.gentile)
          .catch(() => ''),
        population(c.code),
      ]);
      if (!P?.length) return `${g ? `<p>On les appelle les ${esc(g)}.</p>` : ''}<p>Pas de recensement ancien pour cette commune.</p>`;
      const max = Math.max(...P.map(p => p.n)),
        haut = P.find(p => p.n === max),
        a = P[0],
        z = P.at(-1),
        L = 300,
        H = 110,
        x = an => ((an - a.an) / Math.max(1, z.an - a.an)) * L,
        y = n => H - (n / Math.max(1, max)) * (H - 8),
        T = P.map(p => `${x(p.an).toFixed(1)},${y(p.n).toFixed(1)}`).join(' ');
      return `${g ? `<p>On les appelle les ${esc(g.replace(/, /, ' et les '))}.</p>` : ''}<p><b>${nombre(z.n)}</b> habitants en ${z.an}, contre ${nombre(a.n)} en ${a.an}. ${haut.an === z.an ? 'La commune n’a jamais été aussi peuplée.' : `Le maximum : ${nombre(haut.n)} en ${haut.an}.`}</p>
      <svg class="courbe" viewBox="0 0 ${L} ${H + 18}" role="img" aria-label="Population de ${a.an} à ${z.an}"><polygon points="0,${H} ${T} ${L},${H}"/><polyline points="${T}"/><text x="0" y="${H + 14}">${a.an}</text><text x="${x(1946)}" y="${H + 14}" text-anchor="middle">1946</text><text x="${L}" y="${H + 14}" text-anchor="end">${z.an}</text></svg><p class="source">Dans les limites actuelles de la commune. Sources : Insee${g ? ', Habitants.fr pour le nom' : ''}.</p>`;
    },
  ],
  personnages: [
    'Ils sont nés ici',
    'La liste des personnages',
    async c => {
      const r = await fetch(`donnees/personnages/${c.code.startsWith('97') ? c.code.slice(0, 3) : c.code.slice(0, 2)}.json`),
        L = r.ok ? (await r.json())[c.code] : null;
      if (!L?.length) return '<p>Aucun personnage très connu n’est noté comme né dans cette commune.</p>';
      return `<ul class="lignes serres">${L.map(([nom, a, b, quoi, article]) => `<li><b><a href="https://fr.wikipedia.org/wiki/${encodeURIComponent(article)}" target="_blank" rel="noopener">${esc(nom)}</a></b><span>${[a ? (b ? `${a}-${b}` : `naissance en ${a}`) : '', esc(quoi)].filter(Boolean).join(', ')}</span></li>`).join('')}</ul><p class="source">Personnes connues dans au moins dix langues sur Wikipédia. Source : Wikidata.</p>`;
    },
  ],
  elus: [
    'Le maire et les élections',
    'Le ministère de l’Intérieur',
    async c => {
      const [m, un, deux] = await Promise.all([
          lire(S.maire(c.code)),
          lire(S.municipales(c.code, 1)),
          lire(S.municipales(c.code, 2)).catch(() => null),
        ]),
        M = m.donnees.data?.[0],
        E2 = C.lireElection(deux?.donnees.data?.[0]),
        E = E2 || C.lireElection(un.donnees.data?.[0]);
      return `${M ? `<p>${M['Code sexe'] === 'F' ? 'La maire' : 'Le maire'} : <b>${esc(M["Prénom de l'élu"])} ${esc(M["Nom de l'élu"])}</b>, depuis le ${jour(M['Date de début de la fonction'])}.</p>` : '<p>Pas de maire dans la liste officielle : le poste vient peut-être de changer.</p>'}
      ${
        E
          ? `<h3>Municipales de mars 2026, ${E2 ? 'second' : 'premier'} tour</h3><p>${pour(E.votants, E.inscrits)} % des inscrits ont voté.</p><ul class="barres">${E.listes
              .slice(0, 10)
              .map(
                (l, i) =>
                  `<li class="moi" style="--v:${l.voix / Math.max(1, E.exprimes)};--i:${i}"><span>${esc(l.nom)}</span><b>${pour(l.voix, E.exprimes)} %</b><small>${nombre(l.voix)} voix${l.sieges ? `, ${l.sieges} siège${l.sieges > 1 ? 's' : ''}` : ''}</small></li>`,
              )
              .join('')}</ul>`
          : '<p>Aucun résultat des municipales 2026 dans ce fichier.</p>'
      }<p class="source">Sources : répertoire national des élus et résultats officiels, ministère de l’Intérieur.</p>`;
    },
  ],
  services: [
    'Commerces, santé, services',
    'La liste des commerces',
    async (c, ici) => {
      const dense = c.population / Math.max(1, c.surface / 100),
        m = dense > 3000 ? 1000 : dense > 600 ? 2500 : 10000,
        [P, n] = await Promise.all([points(ici.la, ici.lo, m / 1000), lire(S.entreprises(c.code), { duree: 7 * JOUR }).catch(() => null)]),
        L = C.lireServices(P.filter(p => C.POINTS[p.sorte][1] === 'vie')),
        t = n?.donnees.total_results;
      return `<p>À moins de ${enKm(m)} de l’endroit choisi, à vol d’oiseau.</p>${L.length ? `<ul class="lignes serres">${L.map(s => `<li><b>${s.nom}${s.n > 1 ? ` <small>(${s.n})</small>` : ''}</b><span>${s.proche ? esc(s.proche) + ', à ' : 'à '}${enKm(s.distance)}</span></li>`).join('')}</ul>` : '<p>Aucun service noté sur la carte.</p>'}${page('https://annuairesante.ameli.fr/', 'Trouver un médecin, Assurance maladie')}
      ${t ? `<p>${t >= 10000 ? 'Plus de 10 000' : nombre(t)} entreprise${t > 1 ? 's ou associations en activité ont une adresse' : ' en activité a une adresse'} dans la commune.</p>` : ''}<p class="source">Carte tenue par des bénévoles : un commerce peut manquer ou avoir fermé. Sources : contributeurs OpenStreetMap, annuaire des entreprises.</p>`;
    },
  ],
  ecoles: [
    'Les écoles',
    'L’Éducation nationale',
    async (c, ici) => {
      const { donnees } = await lire(S.ecoles(c.code)),
        L = (donnees.results || [])
          .filter(e => !/administratif|orientation/i.test(e.type_etablissement))
          .map(e => ({ ...e, d: Number.isFinite(e.latitude) ? C.distance(ici.la, ici.lo, e.latitude, e.longitude) : Infinity }))
          .sort((a, b) => a.d - b.d);
      if (!L.length) return '<p>Aucune école ouverte dans la commune.</p>';
      const G = {};
      for (const e of L) (G[e.type_etablissement || 'Autre'] ||= []).push(e);
      return (
        Object.entries(G)
          .sort(([a], [b]) => ord(a) - ord(b))
          .map(
            ([k, X]) =>
              `<h3>${esc(k === 'Ecole' ? 'Écoles' : k)} : ${X.length}</h3><ul class="lignes serres">${X.slice(0, 6)
                .map(
                  e =>
                    `<li><b>${esc(C.nomPropre(e.nom_etablissement))}</b><span>${[esc(String(e.statut_public_prive || '').toLowerCase()), Number.isFinite(e.d) ? 'à ' + enKm(e.d) : ''].filter(Boolean).join(', ')}</span></li>`,
                )
                .join('')}</ul>${X.length > 6 ? `<p class="doux">Et ${X.length - 6} autre${X.length > 7 ? 's' : ''}.</p>` : ''}`,
          )
          .join('') + '<p class="source">Établissements ouverts. Source : annuaire de l’Éducation nationale.</p>'
      );
    },
  ],
  carburants: [
    'Les carburants',
    'Le ministère de l’Économie',
    async (c, ici) => {
      const { donnees } = await lire(S.carburants(ici.la, ici.lo), { duree: HEURE }),
        q = Date.now(),
        B = Object.entries(C.ESSENCES)
          .map(([k, nom]) => [nom, C.lireCarburants(donnees, ici.la, ici.lo, k, q)[0]])
          .filter(x => x[1]);
      return B.length
        ? `<p>Le moins cher à moins de 15 km :</p><ul class="lignes">${B.map(([nom, s]) => `<li><b>${nom} : ${s.prix.toLocaleString('fr-FR', { minimumFractionDigits: 3 })} €</b><span>${esc(s.nom)}, à ${enKm(s.distance)}. Prix du ${new Date(s.maj).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.</span></li>`).join('')}</ul><p class="source">Prix déclarés par les stations. Source : ministère de l’Économie.</p>`
        : '<p>Aucune station avec un prix récent à moins de 15 km.</p>';
    },
  ],
  air: [
    'L’air et les pollens',
    'Open-Meteo',
    async (c, ici) => {
      const A = C.lireAir((await frais(S.air(ici.la, ici.lo), 3 * HEURE)).donnees, new Date());
      if (!A) return '<p>Pas de prévision pour cet endroit.</p>';
      const P = A.pollens.filter(p => p.niveau);
      return `<p class="verdict ${A.aqi > 40 ? 'moyen' : ''}"><b>Air ${A.mot}</b><span>Le moins bon moment des prochaines 24 heures : ${A.aqi}. L’échelle européenne va de 0, très pur, à plus de 100, extrêmement mauvais.</span></p>${A.pollens.length ? `<p>${P.length ? 'Pollens dans l’air : ' + P.map(p => p.nom + (p.niveau > 1 ? ' (beaucoup)' : ' (un peu)')).join(', ') + '.' : 'Presque pas de pollen parmi les cinq suivis : aulne, bouleau, graminées, olivier, ambroisie.'}</p>` : ''}<p class="source">Prévision d’un modèle européen, par zone d’une dizaine de kilomètres. Source : Copernicus, par Open-Meteo.</p>`;
    },
  ],
  rivieres: [
    'Les rivières',
    'Hub’Eau',
    async (c, ici) => {
      const st = (await lire(S.rivieres(ici.la, ici.lo))).donnees,
        P = [...(st.data || [])]
          .sort(
            (a, b) =>
              C.distance(ici.la, ici.lo, a.latitude_station, a.longitude_station) -
              C.distance(ici.la, ici.lo, b.latitude_station, b.longitude_station),
          )
          .slice(0, 8);
      if (!P.length) return '<p>Aucune rivière mesurée à moins de 20 km.</p>';
      const depuis = new Date(Math.floor(Date.now() / HEURE) * HEURE - 25 * HEURE).toISOString().slice(0, 19),
        o = await frais(
          S.niveaux(
            P.map(p => p.code_station),
            depuis,
          ),
          HEURE,
        ),
        L = C.lireNiveaux({ data: P }, o.donnees, ici.la, ici.lo).slice(0, 5);
      return L.length
        ? `<ul class="lignes">${L.map(r => `<li><b>${esc(C.nomPropre(r.nom))}</b><span>À ${enKm(r.distance)} : ${r.hauteur.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} m à l’échelle${r.debit === null ? '' : `, ${r.debit.toLocaleString('fr-FR', { maximumFractionDigits: r.debit < 10 ? 1 : 0 })} m³ par seconde`}. ${r.ecart === null ? '' : Math.abs(r.ecart) < 0.05 ? 'Stable depuis hier.' : `${r.ecart > 0 ? 'En hausse' : 'En baisse'} de ${Math.round(Math.abs(r.ecart) * 100)} cm depuis hier.`}</span></li>`).join('')}</ul>${page('https://www.vigicrues.gouv.fr/', 'Alertes officielles, Vigicrues')}<p class="source">La hauteur se lit sur une règle propre à chaque station : elle peut être négative et ne donne pas la profondeur. Mesures brutes. Source : Hub’Eau.</p>`
        : '<p>Les stations proches n’ont rien envoyé depuis un jour.</p>';
    },
  ],
  secheresse: [
    'Restrictions d’eau',
    'VigiEau',
    async (c, ici) => {
      let Z;
      try {
        Z = (await frais(S.secheresse(ici.la, ici.lo, c.code), 12 * HEURE)).donnees;
      } catch (e) {
        if (/404/.test(e.message)) Z = [];
        else throw e;
      }
      const R = C.lireSecheresse(Z),
        N = {
          vigilance: 'Vigilance : économise l’eau',
          alerte: 'Alerte sécheresse',
          alerte_renforcee: 'Alerte renforcée',
          crise: 'Crise : usages réduits au minimum',
        };
      return R
        ? `<p class="verdict moyen"><b>${N[R.niveau]}</b><span>${R.fin ? 'Arrêté valable jusqu’au ' + jour(R.fin) + '.' : ''}</span></p>${R.regles.length ? `<ul class="lignes">${R.regles.map(r => `<li><b>${r.nom}</b><span>${esc(r.texte)}</span></li>`).join('')}</ul>` : ''}${page('https://vigieau.gouv.fr/', 'Toutes les règles, VigiEau')}<p class="source">Règles pour l’eau du robinet, ou la zone la plus sévère à défaut. Seul l’arrêté du préfet fait foi. Source : VigiEau, ministère de la Transition écologique.</p>`
        : '<p class="verdict"><b>Aucune restriction en cours</b><span>L’eau peut être utilisée normalement.</span></p><p class="source">Source : VigiEau, ministère de la Transition écologique.</p>';
    },
  ],
  nature: [
    'La nature protégée',
    'L’IGN',
    async (c, ici) => {
      const K = {
          pn: 'Parc national',
          pnr: 'Parc naturel régional',
          rnn: 'Réserve naturelle',
          'natura-habitat': 'Site Natura 2000',
          'natura-oiseaux': 'Site Natura 2000, oiseaux',
          znieff1: 'Zone naturelle remarquable',
        },
        R = await Promise.allSettled(Object.keys(K).map(k => lire(S.zoneNature(k, ici.la, ici.lo))));
      if (R.every(r => r.status === 'rejected')) throw new Error('nature');
      const L = R.flatMap((r, i) =>
          (r.value?.donnees.features || []).map(f => ({
            sorte: Object.values(K)[i],
            nom: f.properties.nom || f.properties.sitename || '',
            url: /^https:\/\/inpn\.mnhn\.fr\//.test(f.properties.url || '') ? f.properties.url : '',
            ha: f.properties.area_sig,
          })),
        ).filter(z => z.nom),
        manque = R.some(r => r.status === 'rejected');
      return `${
        L.length
          ? `<p>À moins de 5 km :</p><ul class="lignes">${L.slice(0, 14)
              .map(
                z =>
                  `<li><b>${z.url ? `<a href="${esc(z.url)}" target="_blank" rel="noopener">${esc(z.nom)}</a>` : esc(z.nom)}</b><span>${z.sorte}${z.ha ? `, ${nombre(Math.round(z.ha / 100) || 1)} km²` : ''}</span></li>`,
              )
              .join('')}</ul>`
          : '<p>Aucune zone protégée à moins de 5 km.</p>'
      }${manque ? '<p class="panne">Une partie des listes ne répond pas.</p>' : ''}<p class="source">Source : Muséum national d’histoire naturelle, par l’IGN.</p>`;
    },
  ],
  cadastre: [
    'Le terrain choisi',
    'Le cadastre',
    async (c, ici) => {
      const p = (await lire(S.parcelle(ici.la, ici.lo))).donnees.features?.[0]?.properties;
      if (!p) return '<p>Pas de parcelle ici : c’est sans doute une rue, une place ou une rivière. Touche un autre point de la carte.</p>';
      return `<p>Parcelle <b>${esc(p.section)} ${esc(String(p.numero).replace(/^0+/, ''))}</b>, ${p.contenance ? nombre(p.contenance) + ' m²' : 'surface non indiquée'}.</p>${page('https://www.cadastre.gouv.fr/', 'Voir le plan officiel')}<p class="source">Le nom du propriétaire n’est pas public. Source : cadastre, par l’IGN.</p>`;
    },
  ],
  transports: [
    'Les gares',
    'La SNCF',
    async (c, ici) => {
      const L = ((await lire(S.gares(ici.la, ici.lo, 40))).donnees.results || [])
        .map(g => ({ nom: g.nom, la: g.position_geographique?.lat, lo: g.position_geographique?.lon }))
        .filter(g => Number.isFinite(g.la))
        .map(g => ({ ...g, d: C.distance(ici.la, ici.lo, g.la, g.lo) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 4);
      if (!L.length) return '<p>Aucune gare de voyageurs à moins de 40 km.</p>';
      const T = await Promise.all(
        L.map(g =>
          lire(S.trajet([ici, g], g.d < 1500 ? 'pedestrian' : 'car'), { attente: 12000 })
            .then(r => r.donnees.duration)
            .catch(() => null),
        ),
      );
      return `<ul class="lignes">${L.map((g, i) => `<li><b>${esc(g.nom)}</b><span>À ${enKm(g.d)}${T[i] ? `, ${C.enDuree(T[i] / 60)} ${g.d < 1500 ? 'à pied' : 'en voiture'}` : ''}</span></li>`).join('')}</ul>${page('https://www.sncf-connect.com/', 'Horaires des trains, SNCF Connect')}<p class="source">Distances à vol d’oiseau, temps de trajet sans les bouchons. Une gare affichée peut n’avoir que peu de trains. Sources : SNCF, IGN.</p>`;
    },
  ],
  internet: [
    'Internet et téléphone',
    'L’Arcep',
    async () =>
      `<p>La fibre et le réseau mobile changent d’une adresse à l’autre. L’Arcep, l’autorité des télécoms, tient les deux cartes à jour.</p>${page('https://maconnexioninternet.arcep.fr/', 'Fibre à une adresse')}${page('https://monreseaumobile.arcep.fr/', 'Réseau mobile à une adresse')}`,
  ],
  comparer: [
    'Où habiter ? Comparer des communes',
    'La liste des communes',
    async c =>
      `<form class="comparer"><label>Comparer ${esc(c.nom)} avec <input type="search" required autocomplete="off" aria-label="Autre commune"></label> <label>et avec <input type="search" autocomplete="off" aria-label="Troisième commune, si tu veux" placeholder="si tu veux"></label> <button type="submit">Comparer</button></form><div role="status"></div>`,
  ],
};
const ord = k => {
  const i = ['Ecole', 'Collège', 'Lycée'].indexOf(k);
  return i < 0 ? 9 : i;
};

// Un seul chiffre d'habitants partout : le dernier recensement de l'Insee, sinon celui de la liste des communes.
export async function avecHabitants(c) {
  const n = (await population(c.code).catch(() => null))?.at(-1)?.n;
  return Number.isFinite(n) ? { ...c, population: n } : c;
}
const centreDe = async code => {
  const [lo, la] = (await lire(S.mairie(code))).donnees.mairie.coordinates;
  return { la, lo };
};
export async function comparer(a, ...noms) {
  const B = await Promise.all(noms.map(async nom => (await lire(S.communesNommees(nom))).donnees[0])),
    rate = B.findIndex(b => !b);
  if (rate >= 0) return `<p>Aucune commune trouvée avec le nom « ${esc(noms[rate])} ».</p>`;
  const T = [a, ...B];
  const euro = n => (n === null || n === undefined ? '–' : Math.round(n).toLocaleString('fr-FR') + ' €'),
    essai = p => p.catch(() => null);
  const lireUne = async c => {
    c = await avecHabitants(c);
    const jeu = C.dernierJeu(((await essai(lire(S.listeComptes)))?.donnees.results || []).map(x => x.dataset_id));
    const [v, k, p, eau, gares, risq] = await Promise.all([
        /^(57|67|68|976)/.test(c.code) ? null : essai(lire(S.ventes(c.code), { duree: 7 * JOUR })),
        jeu ? essai(lire(S.comptes(jeu, ...C.codeComptes(c.code)))) : null,
        essai(population(c.code)),
        essai(lire(S.eau(c.code, new Date(Date.now() - 365 * JOUR).toLocaleDateString('sv-SE')), { duree: JOUR })),
        essai(centreDe(c.code).then(p => lire(S.gares(p.la, p.lo, 40)).then(g => ({ p, L: g.donnees.results || [] })))),
        essai(lire(S.risques(c.code))),
      ]),
      O = eau && C.lireEau(eau.donnees.data || []),
      G = gares?.L.filter(g => g.position_geographique)
        .map(g => ({ nom: g.nom, d: C.distance(gares.p.la, gares.p.lo, g.position_geographique.lat, g.position_geographique.lon) }))
        .sort((x, y) => x.d - y.d)[0],
      Q =
        risq &&
        lireRisques({ liste: risq.donnees })
          .risques.filter(r => r.fort)
          .map(r => r.nom.toLowerCase());
    const V = C.lireVentes(v?.donnees.data?.[0]),
      K = C.lireComptes(k?.donnees.results?.[0]),
      vieux = p?.find(x => x.an === 1999);
    return {
      Habitants: nombre(c.population || 0),
      'Depuis 1999': vieux?.n ? (x => (x > 0 ? '+' : '') + x + ' %')(Math.round((p.at(-1).n / vieux.n - 1) * 100)) : '–',
      'Habitants par km²': nombre(Math.round((c.population || 0) / Math.max(0.01, c.surface / 100))),
      'Maison, le m²': euro(V?.maison?.prix),
      'Appartement, le m²': euro(V?.appartement?.prix),
      ...Object.fromEntries((K?.lignes || []).map(l => [l.nom + ', par habitant', euro(l.ici)])),
      'Taxe foncière, taux communal': K?.taxe == null ? '–' : nombre(K.taxe) + ' %',
      'Eau du robinet': O?.controles
        ? O.mauvais
          ? `${O.mauvais} contrôle${O.mauvais > 1 ? 's' : ''} sur ${O.controles} hors limites`
          : 'conforme'
        : '–',
      'Gare la plus proche': G ? `${esc(G.nom)}, ${enKm(G.d)}` : '–',
      'Risques naturels': Q ? (Q.length ? C.majuscule(Q.join(', ')) : 'aucun majeur') : '–',
    };
  };
  const X = await Promise.all(T.map(lireUne)),
    cles = [...new Set(X.flatMap(x => Object.keys(x)))];
  return `<div class="tableau" style="--n:${T.length}"><table class="communes"><thead><tr><th></th>${T.map(c => `<th scope="col">${esc(c.nom)}</th>`).join('')}</tr></thead><tbody>${cles.map(k => `<tr><th scope="row">${k}</th>${X.map(x => `<td>${x[k] ?? '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
