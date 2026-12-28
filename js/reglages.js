// Réglages gardés sur l'appareil : finesse de la vue en relief, données mobiles, taille du texte. Et la copie du carnet confiée au téléphone.
export const lireReglage = (k, defaut = '') => {
  try {
    return localStorage.getItem('alentours_' + k) ?? defaut;
  } catch {
    return defaut;
  }
}; // navigation privée : rien n'est gardé
export const garderReglage = (k, v) => {
  try {
    localStorage.setItem('alentours_' + k, v);
  } catch {
    /* navigation privée */
  }
};

// « auto » : fin par wifi, léger avec les données mobiles ou l'économiseur de données. Un choix fait à la main l'emporte toujours.
export const FINESSES = { auto: 'Automatique', eco: 'Économe', normal: 'Normale', max: 'La plus fine' };
export const reseauCompte = (c = navigator.connection) =>
  !!c && (!!c.saveData || c.type === 'cellular' || /2g/.test(c.effectiveType || ''));
export const finesseVoulue = () => {
  const q = lireReglage('qualite', 'auto');
  return Object.hasOwn(FINESSES, q) && q !== 'auto' ? q : reseauCompte() ? 'eco' : 'normal';
};
export function suivreReseau(appliquer) {
  appliquer(finesseVoulue());
  navigator.connection?.addEventListener?.('change', () => appliquer(finesseVoulue()));
}

export const TAILLES = { 100: 'Normale', 115: 'Grande', 130: 'Très grande' };
export function appliquerTaille() {
  const t = lireReglage('texte', '100');
  document.documentElement.style.fontSize = t !== '100' && Object.hasOwn(TAILLES, t) ? t + '%' : '';
}
