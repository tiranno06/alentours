// Adresses des sources : toutes gratuites, sans clé, ouvertes aux navigateurs.
// Une nouvelle source s'ajoute aussi à la ligne « Content-Security-Policy » d'index.html.
import { cadre } from './calculs.js';

const q = encodeURIComponent;
export const chercherEndroit = texte => 'https://data.geopf.fr/geocodage/search?limit=6&q=' + q(texte);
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
const tuile = (couche, format) => `https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal&LAYER=${couche}&TILEMATRIXSET=PM&FORMAT=image/${format}&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}`;
export const FONDS = { plan: tuile('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png'), photo: tuile('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg') };
