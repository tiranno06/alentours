// Fonctions pures : aucune ne touche à la page ni au réseau.

export const FAMILLES = {
  chateau: ['Châteaux', '#7b3fa0'], religieux: ['Églises et abbayes', '#2463b4'], ruine: ['Ruines et villages disparus', '#c2571a'],
  fort: ['Forts et ouvrages militaires', '#b3202c'], pierre: ['Mégalithes et vestiges', '#5e7a1f'], grotte: ['Grottes et gouffres', '#0f7f86'],
  mine: ['Anciennes mines et carrières', '#8a6a00'], vue: ['Points de vue', '#d6338a'], monument: ['Autres monuments', '#5b6770'],
};

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function distance(la1, lo1, la2, lo2) { // en mètres
  const r = Math.PI / 180;
  const x = Math.sin((la2 - la1) * r / 2) ** 2 + Math.cos(la1 * r) * Math.cos(la2 * r) * Math.sin((lo2 - lo1) * r / 2) ** 2;
  return 12742000 * Math.asin(Math.min(1, Math.sqrt(x)));
}

export function cadre(la, lo, km) { // [ouest, sud, est, nord]
  const y = km / 111.2, x = km / (111.2 * Math.cos(la * Math.PI / 180));
  return [lo - x, la - y, lo + x, la + y].map(v => +v.toFixed(5));
}

export function enKm(m) {
  if (m < 950) return Math.round(m / 10) * 10 + ' m';
  return (m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: m < 9950 ? 1 : 0 }) + ' km';
}

export const majuscule = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const simple = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

// Le type est lu au début du nom : « 8 place du Château » n'est pas un château.
export function familleDuNom(nom) {
  const n = simple(nom).replace(/^(ancien(ne)?s?|le|la|les|l'|l’)\s*/, '');
  if (/^(ruines?|vestiges? (du|de la) (chateau|abbaye|eglise))\b/.test(n)) return 'ruine';
  if (/^(chateau|manoir|palais|donjon)\b/.test(n)) return 'chateau';
  if (/^(eglise|abbaye|chapelle|cathedrale|basilique|prieure|couvent|monastere|chartreuse|collegiale|commanderie|temple|synagogue|cloitre|calvaire|croix)\b/.test(n)) return 'religieux';
  if (/^(fort|forteresse|citadelle|batterie|blockhaus|redoute|remparts?|enceinte|fortifications?)\b/.test(n)) return 'fort';
  if (/^(dolmens?|menhirs?|megalithes?|tumulus|allee couverte|cromlech|oppidum|villa gallo|site archeologique|thermes|amphitheatre|theatre (antique|romain)|aqueduc|camp)\b/.test(n)) return 'pierre';
  if (/^(grottes?|gouffre|abri)\b/.test(n)) return 'grotte';
  if (/^(mine|carriere|puits de mine|chevalement)\b/.test(n)) return 'mine';
  return 'monument';
}

// Lignes de donnees/monuments/ : [référence, nom, latitude, longitude, photo, article, dénomination]
export function lireMonuments(lignes) {
  return (Array.isArray(lignes) ? lignes : []).filter(x => x?.[0] && Number.isFinite(x[2]) && Number.isFinite(x[3])).map(([ref, nom, la, lo, photo, article, denomination]) => {
    const f = familleDuNom(nom);
    return { id: 'mh:' + ref, nom: majuscule(nom), famille: f === 'monument' ? familleDuNom(denomination) : f, type: 'Monument historique', la, lo, notice: ref, photo: photo || '', article: article || '', source: 'Mérimée' };
  });
}
// Carrés d'un degré touchés par la recherche.
export function carres(la, lo, km) {
  const [o, s, e, n] = cadre(la, lo, km), R = [];
  for (let y = Math.floor(s); y <= Math.floor(n); y++) for (let x = Math.floor(o); x <= Math.floor(e); x++) R.push(y + '_' + x);
  return R;
}

function familleIgn(n, d) {
  if (d === 'Village détruit' || n === 'Ruines') return 'ruine';
  if (n === 'Château') return 'chateau';
  if (n === 'Ouvrage militaire') return 'fort';
  if (n === 'Mine' || d === 'Ancienne carrière') return 'mine';
  if (n === 'Mégalithe' || n === 'Vestige archéologique') return 'pierre';
  if (n === 'Grotte' || n === 'Gouffre') return 'grotte';
  if (n === 'Point de vue') return 'vue';
  if (/^Ancien(ne)? (couvent|abbaye|monastère|prieuré)$/.test(d || '')) return 'religieux';
  return null;
}

function milieu(g) {
  const X = [], Y = [];
  const suivre = t => typeof t[0] === 'number' ? (X.push(t[0]), Y.push(t[1])) : t.forEach(suivre);
  if (!g?.coordinates?.length) return null;
  suivre(g.coordinates);
  const m = T => (T.reduce((a, b) => Math.min(a, b)) + T.reduce((a, b) => Math.max(a, b))) / 2;
  return X.length ? [m(Y), m(X)] : null;
}

export function lireIgn(j) {
  return (j?.features || []).flatMap(f => {
    const p = f.properties || {}, famille = familleIgn(p.nature, p.nature_detaillee), m = milieu(f.geometry);
    return famille && m ? [{ id: 'ign:' + p.cleabs, nom: majuscule(String(p.toponyme || '').trim()), famille, type: p.nature_detaillee || p.nature, la: m[0], lo: m[1], source: 'IGN' }] : [];
  });
}

// Trie par distance ; un lieu donné par deux sources n'est gardé qu'une fois (le mieux documenté).
export function fusionner(liste, la, lo, km) {
  const poids = x => (x.photo ? 4 : 0) + (x.article ? 2 : 0) + (x.nom ? 1 : 0), garde = [], cases = new Map();
  const cle = (a, b) => a + '/' + b, cx = x => Math.floor(x.la * 300), cy = x => Math.floor(x.lo * 200);
  const L = liste.map(x => ({ ...x, distance: distance(la, lo, x.la, x.lo) })).filter(x => x.distance <= km * 1000).sort((a, b) => poids(b) - poids(a));
  for (const x of L) {
    let double = false;
    for (let i = -1; i <= 1 && !double; i++) for (let k = -1; k <= 1 && !double; k++) {
      double = (cases.get(cle(cx(x) + i, cy(x) + k)) || []).some(y => {
        if (y.id === x.id) return true;
        if (y.famille !== x.famille || (y.source === x.source && x.nom && simple(x.nom) !== simple(y.nom))) return false;
        return distance(x.la, x.lo, y.la, y.lo) < (x.famille === 'chateau' ? 200 : 80) && (!x.nom || !y.nom || simple(x.nom) === simple(y.nom) || x.famille === 'chateau');
      });
    }
    if (double) continue;
    const c = cle(cx(x), cy(x));
    cases.set(c, [...(cases.get(c) || []), x]); garde.push(x);
  }
  return garde.sort((a, b) => a.distance - b.distance);
}

// ── météo : on ne regarde que la journée (9 h à 18 h, heure de Paris) ──
const horloge = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
const aParis = d => { const [jour, h] = horloge.format(d).split(' '); return { jour, h: parseInt(h, 10) }; };

export function joursMeteo(j, maintenant) {
  const J = new Map(), limite = maintenant.getTime();
  for (const t of j?.properties?.timeseries || []) {
    const debut = new Date(t.time), court = t.data?.next_1_hours, long = t.data?.next_6_hours, { jour, h } = aParis(debut), i = t.data?.instant?.details;
    if (!i || (!court && !long)) continue;
    const duree = court ? 1 : 6;
    if (h >= 18 || h + duree <= 9 || debut.getTime() + duree * 3600000 <= limite) continue;
    const d = J.get(jour) || { jour, pluie: 0, T: [], vent: 0, N: [], heures: 0 };
    d.pluie += (court || long).details?.precipitation_amount || 0; d.T.push(i.air_temperature); d.vent = Math.max(d.vent, i.wind_speed * 3.6); d.N.push(i.cloud_area_fraction); d.heures += duree;
    J.set(jour, d);
  }
  return [...J.values()].filter(d => d.heures >= 3).slice(0, 5).map(d => ({
    jour: d.jour, pluie: Math.round(d.pluie * 10) / 10, temperature: Math.round(Math.max(...d.T)), vent: Math.round(d.vent), nuages: Math.round(d.N.reduce((a, b) => a + b, 0) / d.N.length) }));
}

export function meilleurJour(J) {
  const note = d => -d.pluie * 12 - Math.max(0, d.vent - 25) - d.nuages / 5 - Math.max(0, 8 - d.temperature) * 2 - Math.max(0, d.temperature - 27) * 4;
  const b = [...J].sort((a, b) => note(b) - note(a))[0];
  return b ? { ...b, beau: b.pluie < 2 && b.vent < 50 } : null;
}

export function ciel(d) {
  if (d.pluie >= 5) return 'pluie'; if (d.pluie >= 1) return 'averses';
  return d.nuages < 30 ? 'grand soleil' : d.nuages < 70 ? 'soleil et nuages' : 'ciel couvert';
}

// « À voir » d'abord, puis les lieux avec photo et article, puis les plus proches.
export function idees(L, carnet) {
  const note = x => (carnet[x.id]?.statut === 'avoir' ? 100 : 0) + (x.photo ? 5 : 0) + (x.article ? 5 : 0) + ({ chateau: 3, ruine: 3, vue: 3, grotte: 2, pierre: 2, fort: 2 }[x.famille] || 0) - x.distance / 5000;
  return L.filter(x => x.nom && carnet[x.id]?.statut !== 'visite').sort((a, b) => note(b) - note(a));
}

export function verifierSauvegarde(j) {
  if (j?.site !== 'alentours' || !Array.isArray(j.carnet)) throw new Error('Ce fichier n’est pas une sauvegarde d’Alentours.');
  return j.carnet.filter(x => x && typeof x.id === 'string' && Number.isFinite(x.la) && Number.isFinite(x.lo)).map(x => ({
    id: x.id, nom: String(x.nom || ''), famille: FAMILLES[x.famille] ? x.famille : 'monument', type: String(x.type || ''), la: x.la, lo: x.lo, source: String(x.source || ''),
    notice: String(x.notice || ''), photo: String(x.photo || ''), article: String(x.article || ''), statut: ['avoir', 'visite'].includes(x.statut) ? x.statut : '',
    date: /^\d{4}-\d\d-\d\d$/.test(x.date) ? x.date : '', note: String(x.note || ''), photos: (Array.isArray(x.photos) ? x.photos : []).filter(p => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]*$/.test(p)) }));
}
