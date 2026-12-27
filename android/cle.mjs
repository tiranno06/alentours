// Clé de signature de l'application. Elle doit rester la même à vie, sinon les téléphones refusent les mises à jour.
// Créée une seule fois ; gardée ici seulement chiffrée (android/cle.enc) avec le secret GitHub MOT_DE_PASSE_APPLI. Rien de secret n'est affiché.
// Usage : MOT_DE_PASSE_APPLI=… node android/cle.mjs <dossier provisoire> → écrit cle.p12 et mdp.txt
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { randomBytes, scryptSync, createCipheriv, createDecipheriv } from 'node:crypto';
const dos = process.argv[2], enc = process.env.CLE_ENC || new URL('cle.enc', import.meta.url).pathname, mot = (process.env.MOT_DE_PASSE_APPLI || '').trim();
const stop = t => { console.error('❌ ' + t); process.exit(1); };
if (!dos) stop('il manque le dossier'); if (!mot) stop('le secret MOT_DE_PASSE_APPLI est vide ou absent.');
// Longueur libre (choix du propriétaire, 27/12/2026) : chaque essai pour deviner le mot de passe coûte donc 1 Go de mémoire et quelques secondes.
const derive = sel => scryptSync(mot, sel, 32, { N: 2 ** 20, r: 8, p: 1, maxmem: 2 ** 31 });
if (existsSync(enc)) {
  const [sel, iv, sceau, corps] = readFileSync(enc, 'utf8').trim().split('.').map(x => Buffer.from(x, 'base64')); let o;
  try { const d = createDecipheriv('aes-256-gcm', derive(sel), iv, { authTagLength: 16 }); d.setAuthTag(sceau); o = JSON.parse(Buffer.concat([d.update(corps), d.final()])); }
  catch { stop('la clé ne s’ouvre pas : MOT_DE_PASSE_APPLI a changé. Remettre l’ancien ; ne jamais refaire de clé.'); }
  writeFileSync(dos + '/cle.p12', Buffer.from(o.p12, 'base64'), { mode: 0o600 }); writeFileSync(dos + '/mdp.txt', o.mdp, { mode: 0o600 }); console.log('clé retrouvée');
} else {
  const mdp = randomBytes(24).toString('hex'); writeFileSync(dos + '/mdp.txt', mdp, { mode: 0o600 });
  execFileSync('keytool', ['-genkeypair', '-storetype', 'PKCS12', '-keystore', dos + '/cle.p12', '-storepass:file', dos + '/mdp.txt', '-alias', 'alentours', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '18000', '-dname', 'CN=Alentours'], { stdio: 'ignore' });
  const sel = randomBytes(16), iv = randomBytes(12), c = createCipheriv('aes-256-gcm', derive(sel), iv), corps = Buffer.concat([c.update(JSON.stringify({ mdp, p12: readFileSync(dos + '/cle.p12').toString('base64') })), c.final()]);
  writeFileSync(enc, [sel, iv, c.getAuthTag(), corps].map(x => x.toString('base64')).join('.') + '\n'); console.log('clé créée, rangée chiffrée');
}
