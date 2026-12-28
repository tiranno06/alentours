// Ce que l'on fait de son carnet : un album à imprimer, le film de l'année, et une liste à envoyer par un simple lien.
import * as C from './calculs.js';
import * as S from './sources.js';
import { dire } from './vue.js';
import { marches } from './guide.js';

const { esc } = C,
  $ = id => document.getElementById(id),
  jour = (d, o = { day: 'numeric', month: 'long', year: 'numeric' }) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', o);
let adresses = [];
const adresse = b => {
    const u = URL.createObjectURL(b);
    adresses.push(u);
    return u;
  },
  liberer = () => {
    adresses.forEach(u => URL.revokeObjectURL(u));
    adresses = [];
  };
const visites = carnet =>
  Object.values(carnet)
    .filter(x => x.statut === 'visite')
    .sort((a, b) => String(a.date).localeCompare(String(b.date)));

// ── l'album ──
export function album(carnet, nomDe) {
  const V = visites(carnet);
  if (!V.length) return dire('Marque d’abord un lieu « Visité ».', 5000);
  liberer();
  const z = $('album'),
    deps = new Set(V.map(x => x.dep).filter(Boolean)).size;
  z.innerHTML = `<div class="outils-album"><button type="button" data-album="imprimer">Imprimer ou garder en PDF</button> <button type="button" data-album="fermer">Fermer</button></div>
    <div class="titre"><h1>Mon carnet d’explorateur</h1><p>${V.length} lieu${V.length > 1 ? 'x visités' : ' visité'}${deps ? `, ${deps} département${deps > 1 ? 's' : ''}` : ''}</p></div>
    ${V.map(
      x =>
        `<article><h2>${esc(nomDe(x))}</h2><p class="quand">${[x.date ? jour(x.date) : '', esc(x.meteo), x.etoiles ? '★'.repeat(x.etoiles) : ''].filter(Boolean).join(' · ')}</p>${
          x.photos?.length
            ? `<div class="photos-album n${Math.min(3, x.photos.length)}">${x.photos
                .slice(0, 6)
                .map(p => `<img src="${adresse(p)}" alt="">`)
                .join('')}</div>`
            : x.photo
              ? `<div class="photos-album n1"><img src="${esc(S.photo(x.photo, 1200))}" alt="" referrerpolicy="no-referrer"></div><p class="credit">Photo : Wikimedia Commons, ${esc(x.photo)}</p>`
              : ''
        }${x.note ? `<p>${esc(x.note).replace(/\n/g, '<br>')}</p>` : ''}</article>`,
    ).join('')}`;
  z.querySelectorAll('img').forEach(i =>
    i.addEventListener('error', () => {
      const f = i.closest('.photos-album');
      if (f.nextElementSibling?.classList.contains('credit')) f.nextElementSibling.remove();
      i.remove();
    }),
  );
  z.hidden = false;
  document.body.classList.add('album');
  z.scrollTop = 0;
}
$('album').addEventListener('click', async e => {
  const k = e.target.dataset.album;
  if (k === 'fermer') {
    $('album').hidden = true;
    $('album').innerHTML = '';
    document.body.classList.remove('album');
    liberer();
  } else if (k === 'imprimer') {
    await Promise.allSettled([...$('album').querySelectorAll('img')].map(i => i.decode()));
    if (!window.AppAlentours) print();
    else if (window.AppAlentours.imprimer) window.AppAlentours.imprimer('Mon carnet d’explorateur');
    else dire('Il faut la dernière version de l’application : elle se met à jour toute seule, réessaie demain.', 8000);
  }
});

// ── le film de l'année ──
let film = 0;
export const annees = carnet =>
  [
    ...new Set(
      visites(carnet)
        .map(x => String(x.date).slice(0, 4))
        .filter(a => /^\d{4}$/.test(a)),
    ),
  ]
    .sort()
    .reverse();
export async function filmAnnee(carnet, an, nomDe, departements) {
  const V = visites(carnet).filter(x => String(x.date).startsWith(an)),
    avec = V.filter(x => x.photos?.length || x.photo),
    pas = Math.max(1, avec.length / 16),
    choix = Array.from({ length: Math.min(16, avec.length) }, (_, i) => avec[Math.floor(i * pas)]),
    moi = ++film,
    z = $('film-annee'),
    calme = matchMedia('(prefers-reduced-motion: reduce)').matches;
  liberer();
  const vus = new Set(),
    carte = () =>
      departements.length
        ? `<svg viewBox="0 0 412 398" aria-hidden="true">${departements.map(([c, , d]) => `<path d="${d}"${vus.has(c) ? ' class="vu"' : ''}/>`).join('')}</svg>`
        : '';
  const attendre = ms => new Promise(r => setTimeout(r, ms)),
    scene = async (html, image, ms) => {
      if (moi !== film) return false;
      let im = null;
      if (image) {
        im = new Image();
        im.referrerPolicy = 'no-referrer';
        im.src = image;
        im.alt = '';
        await Promise.race([
          im.decode().catch(() => {
            im = null;
          }),
          attendre(7000).then(() => {
            if (!im?.complete) im = null;
          }),
        ]);
        if (moi !== film) return false;
      }
      const s = document.createElement('div');
      s.className = 'scene' + (calme ? ' calme' : '');
      if (im) s.append(im);
      const t = document.createElement('div');
      t.className = 'legende';
      t.innerHTML = html;
      s.append(t);
      z.querySelector('.ecran').append(s);
      await attendre(50);
      s.classList.add('la');
      const vieux = [...z.querySelectorAll('.scene')].slice(0, -1);
      setTimeout(() => vieux.forEach(v => v.remove()), 1300);
      await attendre(ms);
      return moi === film;
    };
  z.innerHTML = '<div class="ecran"></div><button type="button" class="fermer">Fermer</button>';
  z.showModal();
  z.querySelector('button').onclick = () => z.close();
  if (
    !(await scene(
      `<b class="geant">${esc(an)}</b><span>${V.length} lieu${V.length > 1 ? 'x visités' : ' visité'}</span>${carte()}`,
      null,
      2600,
    ))
  )
    return;
  let i = 0;
  for (const x of choix) {
    while (i < V.length && V[i] !== x) {
      if (V[i].dep) vus.add(V[i].dep);
      i++;
    }
    if (x.dep) vus.add(x.dep);
    if (
      !(await scene(
        `<b>${esc(nomDe(x))}</b><span>${jour(x.date, { day: 'numeric', month: 'long' })}${x.etoiles ? '  ' + '★'.repeat(x.etoiles) : ''}</span>${carte()}`,
        x.photos?.[0] ? adresse(x.photos[0]) : S.photo(x.photo, 1200),
        4300,
      ))
    )
      return;
  }
  V.forEach(x => x.dep && vus.add(x.dep));
  const m = marches()
    .filter(q => new Date(q.debut).getFullYear() === +an)
    .reduce((s, q) => s + q.metres, 0);
  await scene(
    `<b class="geant">${esc(an)}</b><span>${V.length} lieu${V.length > 1 ? 'x' : ''}${vus.size ? `, ${vus.size} département${vus.size > 1 ? 's' : ''}` : ''}${m ? `, ${C.enKm(m)} à pied` : ''}</span>${carte()}`,
    null,
    6000,
  );
}
$('film-annee').addEventListener('close', () => {
  film++;
  $('film-annee').innerHTML = '';
  liberer();
});

// ── une liste à envoyer : tout tient dans le lien, rien ne passe par un serveur ──
const enLien = o =>
  btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export function lienListe(nom, L) {
  return (
    location.origin +
    location.pathname +
    '#liste=' +
    enLien([1, nom, L.slice(0, 40).map(x => [x.id, x.nom || x.type, +x.la.toFixed(5), +x.lo.toFixed(5), x.famille])])
  );
}
export function lireLien(texte) {
  const m = String(texte).match(/#liste=([\w-]+)/);
  if (!m) return null;
  try {
    const [v, nom, L] = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0))),
    );
    if (v !== 1 || !Array.isArray(L)) return null;
    const lieux = L.slice(0, 40)
      .filter(x => Array.isArray(x) && /^[A-Za-z0-9][\w:.,-]{1,90}$/.test(x[0]) && C.enFrance(x[2], x[3]))
      .map(([id, n, la, lo, f]) => ({
        id,
        nom: String(n || '').slice(0, 120),
        la,
        lo,
        famille: Object.hasOwn(C.FAMILLES, f) ? f : 'monument',
        type: 'Lieu reçu',
        source: 'Reçu',
      }));
    return lieux.length ? { nom: String(nom || 'Liste reçue').slice(0, 60), lieux } : null;
  } catch {
    return null;
  }
}
export async function envoyerListe(nom, L) {
  if (!L.length) return dire('Cette liste est vide.', 4000);
  const url = lienListe(nom, L),
    mot = `${nom} : ${L.length > 40 ? 'les 40 premiers lieux' : L.length + (L.length > 1 ? ' lieux' : ' lieu')} à découvrir dans Alentours`;
  if (window.AppAlentours?.partager) return window.AppAlentours.partager(nom, mot + '\n' + url);
  if (navigator.share) {
    try {
      await navigator.share({ title: nom, text: mot, url });
    } catch {
      /* abandonné */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    dire('Lien copié : colle-le dans un message.', 6000);
  } catch {
    prompt('Copie ce lien :', url);
  }
}
