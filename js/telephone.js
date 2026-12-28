// Ce qui n'existe que dans l'application Android : lieux partagés depuis une autre application, alerte pendant une balade, widget, lecture à voix haute.
import * as C from './calculs.js';
import * as S from './sources.js';
import * as explorer from './explorer.js';
import { dire } from './vue.js';
import { lireLien } from './album.js';

export function brancher({ choisirPoint, chercher }) {
  const A = window.AppAlentours;
  if (!A?.recu) return;
  // ── un lieu arrive : partagé, touché dans une alerte ou dans le widget ──
  async function recevoir() {
    let r;
    try {
      r = JSON.parse(A.recu() || 'null');
    } catch {
      return;
    }
    if (!r) return;
    if (r.lieu) {
      const x = r.lieu;
      if (Number.isFinite(x.la) && Number.isFinite(x.lo)) {
        location.hash = 'explorer';
        await choisirPoint(x.la, x.lo, String(x.nom || ''));
        await explorer.ouvrirLieu({
          id: String(x.id),
          nom: String(x.nom || ''),
          type: '',
          famille: Object.hasOwn(C.FAMILLES, x.famille) ? x.famille : 'monument',
          la: x.la,
          lo: x.lo,
        });
      }
      return;
    }
    const liste = lireLien(r.texte);
    if (liste) return explorer.recevoirListe(liste);
    const p = C.lirePartage(r.texte);
    if (!p) return dire('Aucun lieu reconnu dans ce partage. Écris plutôt son nom.', 8000);
    if (p.recherche) {
      document.getElementById('q').value = p.recherche;
      return chercher(p.recherche, true);
    }
    if (!C.enFrance(p.la, p.lo)) return dire('Ce lieu est hors de France : Alentours ne le connaît pas.', 8000);
    choisirPoint(p.la, p.lo, p.nom);
  }
  addEventListener('recu', recevoir);
  recevoir();
  // ── m'avertir pendant une balade ──
  const b = document.createElement('button');
  b.type = 'button';
  b.id = 'veille';
  document.getElementById('actions').append(b);
  const peindre = () => {
    const oui = A.veilleActive();
    b.setAttribute('aria-pressed', oui);
    b.textContent = oui ? 'Ne plus m’avertir' : 'M’avertir en marchant';
  };
  b.addEventListener('click', async () => {
    if (A.veilleActive()) {
      A.arreterVeille();
      dire('Alertes arrêtées.', 5000);
      return;
    }
    dire('Préparation…');
    try {
      const L = await explorer.pourBalade();
      if (!L.length) return dire('Aucun lieu connu à moins de 25 km d’ici.', 6000);
      A.veiller(JSON.stringify(L));
    } catch {
      dire('La liste des lieux ne se charge pas.', 6000);
    }
  });
  addEventListener('veille', e => {
    peindre();
    const m = {
      oui: 'C’est parti : ton téléphone t’avertit à moins de 300 m d’un lieu, pendant 4 heures au plus, dans un rayon de 25 km.',
      position: 'Sans ta position, impossible de t’avertir.',
      echec: 'L’alerte n’a pas pu démarrer. Réessaie dans un instant.',
      avis: 'Autorise les notifications d’Alentours pour être averti.',
    }[e.detail];
    if (m) dire(m, 9000);
  });
  addEventListener('focus', peindre);
  document.addEventListener('visibilitychange', peindre);
  peindre();
  // ── widget : de beaux lieux autour du dernier endroit choisi ──
  document.addEventListener('lieux-prets', e => {
    const { lieux, endroit } = e.detail,
      L = C.parInteret(
        lieux.filter(x => x.photo),
        10,
      )
        .slice(0, 30)
        .map(x => ({
          id: x.id,
          nom: x.nom || x.type,
          la: x.la,
          lo: x.lo,
          famille: x.famille,
          detail: `${x.type || 'Lieu'}, à ${C.enKm(x.distance)} ${C.de(endroit.nom)}`,
          photo: S.photo(x.photo, 500),
        }));
    if (L.length) A.widget(JSON.stringify(L));
  });
}
