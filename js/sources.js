// Adresses des sources : toutes gratuites, sans clé, ouvertes aux navigateurs.
// Une nouvelle source s'ajoute aussi à la ligne « Content-Security-Policy » d'index.html.
import { cadre } from './calculs.js';

const q = encodeURIComponent;
// Trois demandes : adresses, communes, lieux connus (monuments, villages…) ; « classerEndroits » les réunit.
export const chercherEndroit = texte => ['index=address&limit=5', 'index=address&type=municipality&limit=3', 'index=poi&limit=8'].map(x => `https://data.geopf.fr/geocodage/search?${x}&q=${q(texte)}`);
export const mairie = code => `https://geo.api.gouv.fr/communes/${code}?fields=nom,mairie&format=json`;
export const nomDuPoint = (la, lo) => `https://geo.api.gouv.fr/communes?lat=${la.toFixed(4)}&lon=${lo.toFixed(4)}&fields=nom,code&format=json`;
export const meteo = (la, lo) => `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la.toFixed(2)}&lon=${lo.toFixed(2)}`;
export const notice = ref => 'https://tabular-api.data.gouv.fr/api/resources/3a52af4a-f9da-4dcc-8110-b07774dfb3bc/data/?page_size=1&Reference__exact=' + q(ref);
export const resume = article => 'https://fr.wikipedia.org/api/rest_v1/page/summary/' + q(article);
export const photo = (nom, largeur) => `https://commons.wikimedia.org/wiki/Special:FilePath/${q(nom)}?width=${largeur}`;
export const pagePhoto = nom => 'https://commons.wikimedia.org/wiki/File:' + q(nom.replace(/ /g, '_'));

const COUCHES = [
  ['zone_d_activite_ou_d_interet', "nature IN ('Château','Point de vue','Ouvrage militaire','Mine','Mégalithe','Vestige archéologique') OR nature_detaillee IN ('Ancienne carrière','Ancien couvent','Ancienne abbaye','Ancien monastère','Ancien prieuré')"],
  ['zone_d_habitation', "nature IN ('Château','Ruines') OR nature_detaillee='Village détruit'"],
  ['detail_orographique', "nature IN ('Grotte','Gouffre')"]];
export function ign(la, lo, km) {
  return COUCHES.map(([couche, condition]) => 'https://data.geopf.fr/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=3000&TYPENAMES=BDTOPO_V3:'
    + couche + '&CQL_FILTER=' + q(`BBOX(geometrie,${cadre(la, lo, km).join(',')},'EPSG:4326') AND (${condition})`));
}
// Image ou altitudes d'un carré de « km » de côté (kilomètres de la projection des cartes), centré sur un point.
export function carre(couche, la, lo, km, pixels, format) {
  const R = 6378137, x = lo * Math.PI / 180 * R, y = Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) * R, d = km * 500;
  return `https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=${couche}&STYLES=&CRS=EPSG:3857&BBOX=${[x - d, y - d, x + d, y + d].map(v => v.toFixed(1)).join(',')}&WIDTH=${pixels}&HEIGHT=${pixels}&FORMAT=${format || 'image/jpeg'}`;
}
export const ALTITUDES = 'image/x-bil;bits=32', LASER = 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.WGS84G', SURFACE = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES.MNS', TERRAIN = 'ELEVATION.ELEVATIONGRIDCOVERAGE.HIGHRES';
// [nom, couche, format, détail] ; la première est celle d'aujourd'hui, puis du plus récent au plus ancien.
export const EPOQUES = [['Aujourd’hui', 'ORTHOIMAGERY.ORTHOPHOTOS', '', 'photo aérienne'], ['2000-2005', 'ORTHOIMAGERY.ORTHOPHOTOS2000-2005', '', 'photo aérienne'], ['1980-1995', 'ORTHOIMAGERY.ORTHOPHOTOS.1980-1995', 'image/png', 'photo aérienne, rare'], ['1965-1980', 'ORTHOIMAGERY.ORTHOPHOTOS.1965-1980', 'image/png', 'photo aérienne'],
  ['1950-1965', 'ORTHOIMAGERY.ORTHOPHOTOS.1950-1965', 'image/png', 'photo aérienne'], ['Vers 1950', 'GEOGRAPHICALGRIDSYSTEMS.MAPS.SCAN50.1950', '', 'carte'], ['1820-1866', 'GEOGRAPHICALGRIDSYSTEMS.ETATMAJOR40', '', 'carte d’état-major'], ['18e siècle', 'AN-IGNF_GEOGRAPHICALGRIDSYSTEMS.CASSINI', '', 'carte de Cassini']];
export const contour = (la, lo) => `https://geo.api.gouv.fr/communes?lat=${la.toFixed(4)}&lon=${lo.toFixed(4)}&fields=nom,contour&format=json&geometry=contour`;
const tuile = (couche, format) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&LAYER=${couche}&TILEMATRIXSET=PM&FORMAT=image/${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
export const FONDS = { plan: tuile('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png'), photo: tuile('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg') };

// Contours des bâtiments d'un carré de « km » de côté : ils donnent des murs droits au relief.
export const batiments = (la, lo, km) => { const d = km / 2 / 111.32, e = d / Math.cos(la * Math.PI / 180); return 'https://data.geopf.fr/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&TYPENAMES=BDTOPO_V3:batiment&PROPERTYNAME=geometrie&CQL_FILTER=' + q(`BBOX(geometrie,${[lo - e, la - d, lo + e, la + d].map(v => v.toFixed(5)).join(',')},'EPSG:4326')`); };

// ── Ma commune ──
export const commune = (la, lo) => `https://geo.api.gouv.fr/communes?lat=${la.toFixed(4)}&lon=${lo.toFixed(4)}&fields=nom,code,population,surface,codeEpci,codeDepartement&format=json`;
// Contrôles de l'eau : bactérie E. coli (1449), nitrates (1340), total des pesticides (6276).
export const eau = (code, depuis) => 'https://hubeau.eaufrance.fr/api/v1/qualite_eau_potable/resultats_dis?size=300&sort=desc&code_parametre=1449,1340,6276'
  + '&fields=code_prelevement,date_prelevement,code_parametre,resultat_alphanumerique,resultat_numerique,libelle_unite,conformite_limites_bact_prelevement,conformite_limites_pc_prelevement'
  + `&date_min_prelevement=${depuis}&code_commune=${code}`;
const VENTES = 'https://tabular-api.data.gouv.fr/api/resources/851d342f-9c96-41c1-924a-11a7a7aae8a6/data/?';
export const ventes = code => VENTES + 'page_size=1&code_geo__exact=' + code;
export const ventesVoisines = epci => VENTES + 'page_size=9&echelle_geo__exact=commune&nb_ventes_whole_maison__sort=desc&code_parent__exact=' + epci;
const COMPTES = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets';
export const listeComptes = COMPTES + '?limit=50&select=dataset_id&where=' + q('search("comptes individuels des communes")');
export const comptes = (jeu, dep, com) => `${COMPTES}/${jeu}/records?limit=1&order_by=${q('an desc')}&where=${q(`dep="${dep}" and icom="${com}"`)}`;

// ── Ciel et nature ──
export const station = 'https://api.wheretheiss.at/v1/satellites/25544/tles';
export const aurores = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';
export const seismes = (la, lo, depuis) => `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=200&orderby=time&lat=${la.toFixed(1)}&lon=${lo.toFixed(1)}&maxradius=2.7&start=${depuis}`;
export const especes = (la, lo, mois) => `https://api.inaturalist.org/v1/observations/species_counts?lat=${la.toFixed(2)}&lng=${lo.toFixed(2)}&radius=15&per_page=60&locale=fr&quality_grade=research&month=${mois}`;

// ── Remonter le temps ──
export const meteoPassee = (la, lo, jour) => `https://archive-api.open-meteo.com/v1/archive?latitude=${la.toFixed(2)}&longitude=${lo.toFixed(2)}&start_date=${jour}&end_date=${jour}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,sunshine_duration&timezone=Europe%2FParis`;
export const agesBatiments = (la, lo, km) => { const [o, s, e, n] = cadre(la, lo, km); return `https://data.geopf.fr/wfs?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&OUTPUTFORMAT=application/json&SRSNAME=EPSG:4326&COUNT=5000&TYPENAMES=BDTOPO_V3:batiment&PROPERTYNAME=date_d_apparition&CQL_FILTER=` + q(`BBOX(geometrie,${[o, s, e, n].join(',')},'EPSG:4326')`); };
