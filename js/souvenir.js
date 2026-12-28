// Une image à garder ou à partager : la photo de la visite (ou la vue 3D), le nom du lieu, la date et la note.
import { sansAccent } from './calculs.js';
export async function imageSouvenir(x, nom) {
  const L = 1080,
    H = 1350,
    z = document.createElement('canvas'),
    g = z.getContext('2d');
  z.width = L;
  z.height = H;
  await document.fonts.load('800 80px Manrope').catch(() => {});
  const photo = x.photos?.[0],
    im = photo ? await createImageBitmap(photo) : vue();
  g.fillStyle = '#030509';
  g.fillRect(0, 0, L, H);
  if (im?.width) {
    const k = Math.max(L / im.width, H / im.height);
    g.drawImage(im, (L - im.width * k) / 2, (H - im.height * k) / 2, im.width * k, im.height * k);
  }
  const d = g.createLinearGradient(0, H * 0.5, 0, H);
  d.addColorStop(0, '#03050900');
  d.addColorStop(1, '#030509e6');
  g.fillStyle = d;
  g.fillRect(0, 0, L, H);
  g.fillStyle = '#fff';
  g.font = '800 84px Manrope, sans-serif';
  const lignes = [];
  let l = '';
  for (const m of nom.split(/\s+/)) {
    if (l && g.measureText(l + ' ' + m).width > L - 140) {
      lignes.push(l);
      l = m;
    } else l = l ? l + ' ' + m : m;
  }
  lignes.push(l);
  const T = lignes.slice(0, 4),
    bas = H - 150;
  T.forEach((t, i) => g.fillText(t, 70, bas - (T.length - 1 - i) * 92, L - 140));
  g.font = '600 38px Manrope, sans-serif';
  g.fillText(
    [
      x.date ? new Date(x.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '',
      x.etoiles ? '★'.repeat(x.etoiles) : '',
    ]
      .filter(Boolean)
      .join('   '),
    70,
    H - 80,
  );
  return new Promise((ok, ko) => z.toBlob(b => (b ? ok(b) : ko(new Error('image'))), 'image/jpeg', 0.9));
}
function vue() {
  document.dispatchEvent(new Event('photographier'));
  const t = document.getElementById('toile');
  return t.width > 10 && !document.body.classList.contains('a-plat') ? t : null;
}
export async function partagerImage(image, nom) {
  const fichier = new File([image], (sansAccent(nom).replace(/ /g, '-').slice(0, 60) || 'souvenir') + '.jpg', { type: 'image/jpeg' });
  if (window.AppAlentours?.partagerImage) {
    const t = await new Promise(ok => {
      const r = new FileReader();
      r.onload = () => ok(r.result.split(',')[1]);
      r.readAsDataURL(image);
    });
    window.AppAlentours.partagerImage(fichier.name, t);
    return '';
  }
  if (navigator.canShare?.({ files: [fichier] })) {
    try {
      await navigator.share({ files: [fichier] });
    } catch {
      /* partage abandonné */
    }
    return '';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(image);
  a.download = fichier.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return 'Image enregistrée';
}
