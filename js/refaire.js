// Refaire une photo ancienne : la vieille image s'affiche en transparence sur l'appareil photo ; on se place, on déclenche, et on garde l'avant / après.
// Rien n'est envoyé : ni l'ancienne photo, ni la nouvelle.
import { dire } from './vue.js';
import { partagerImage } from './souvenir.js';

const $ = id => document.getElementById(id),
  z = $('refaire');
let flux = null,
  ancienne = null,
  adresse = '',
  resultat = null,
  essai = 0;
z.innerHTML = `<video playsinline muted></video><img alt="La photo ancienne, en transparence"><canvas hidden></canvas>
  <div class="commandes"><p role="status"></p><label>Transparence <input type="range" min="0" max="100" value="50"></label>
  <p class="boutons"><button type="button" data-r="prendre">Prendre la photo</button><button type="button" data-r="garder" hidden>Garder l’avant / après</button><button type="button" data-r="encore" hidden>Recommencer</button><button type="button" data-r="fermer">Fermer</button></p></div>`;
const video = z.querySelector('video'),
  im = z.querySelector('img'),
  toile = z.querySelector('canvas'),
  mot = t => {
    z.querySelector('[role=status]').textContent = t;
  },
  voir = pris => {
    for (const [k, oui] of [
      ['prendre', !pris],
      ['garder', pris],
      ['encore', pris],
    ])
      z.querySelector(`[data-r=${k}]`).hidden = !oui;
    toile.hidden = !pris;
    im.hidden = pris;
    z.querySelector('label').hidden = pris;
  };

$('photo-ancienne').addEventListener('change', async e => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  const moi = ++essai;
  try {
    ancienne = await createImageBitmap(f, { imageOrientation: 'from-image' });
  } catch {
    return dire('Cette image ne s’ouvre pas. Essaie une photo JPEG.', 6000);
  }
  URL.revokeObjectURL(adresse);
  adresse = URL.createObjectURL(f);
  im.src = adresse;
  voir(false);
  z.showModal();
  mot('Ouverture de l’appareil photo…');
  z.querySelector('[data-r=prendre]').disabled = true;
  try {
    const s = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1440 } },
      audio: false,
    });
    if (moi !== essai || !z.open) return s.getTracks().forEach(t => t.stop());
    flux = s;
    video.srcObject = s;
    await video.play();
    mot('Avance, recule, tourne-toi jusqu’à ce que les deux images se recouvrent.');
    z.querySelector('[data-r=prendre]').disabled = false;
  } catch (x) {
    if (moi === essai)
      mot(
        x.name === 'NotAllowedError'
          ? 'L’appareil photo n’est pas autorisé pour Alentours. Autorise-le dans les réglages du téléphone, puis recommence.'
          : 'Aucun appareil photo utilisable ici.',
      );
  }
});
const regler = () => {
  im.style.opacity = z.querySelector('input').value / 100;
};
z.querySelector('input').addEventListener('input', regler);
regler();

// Les deux images l'une sous l'autre, cadrées pareil : la nouvelle est coupée aux proportions de l'ancienne.
export function cadrer(l, h, rapport) {
  return l / h > rapport ? { l: h * rapport, h, x: (l - h * rapport) / 2, y: 0 } : { l, h: l / rapport, x: 0, y: (h - l / rapport) / 2 };
}
function prendre() {
  const r = ancienne.width / ancienne.height,
    c = cadrer(video.videoWidth, video.videoHeight, r),
    large = r > 1.15,
    L = large ? 1600 : 1000,
    H = Math.round(L / r),
    g = toile.getContext('2d'),
    marge = 12;
  toile.width = large ? L : L * 2 + marge;
  toile.height = large ? H * 2 + marge : H;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, toile.width, toile.height);
  g.drawImage(ancienne, 0, 0, L, H);
  g.drawImage(video, c.x, c.y, c.l, c.h, large ? 0 : L + marge, large ? H + marge : 0, L, H);
  g.font = '700 40px Manrope, sans-serif';
  g.fillStyle = '#fff';
  g.shadowColor = '#000';
  g.shadowBlur = 12;
  g.fillText('Avant', 28, H - 28);
  g.fillText(
    new Date().toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }),
    large ? 28 : L + marge + 28,
    large ? H * 2 + marge - 28 : H - 28,
  );
  g.shadowBlur = 0;
  toile.toBlob(
    b => {
      resultat = b;
    },
    'image/jpeg',
    0.9,
  );
  voir(true);
  mot('Voilà l’avant / après.');
}
z.addEventListener('click', async e => {
  const k = e.target.dataset.r;
  if (k === 'fermer') z.close();
  else if (k === 'prendre') prendre();
  else if (k === 'encore') {
    voir(false);
    mot('Replace-toi, puis reprends la photo.');
  } else if (k === 'garder' && resultat) {
    try {
      mot((await partagerImage(resultat, 'avant apres')) || 'Image prête.');
    } catch {
      mot('Image impossible à garder.');
    }
  }
});
z.addEventListener('close', () => {
  essai++;
  flux?.getTracks().forEach(t => t.stop());
  flux = null;
  video.srcObject = null;
  URL.revokeObjectURL(adresse);
  adresse = '';
  ancienne?.close();
  ancienne = null;
});
