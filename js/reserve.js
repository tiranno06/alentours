// Tout ce qui est gardé sur l'appareil (IndexedDB) : copies des réponses et carnet personnel.
let base = null;
function ouvrir() {
  return (base ||= new Promise((ok, ko) => {
    const d = indexedDB.open('alentours', 1);
    d.onupgradeneeded = () => {
      d.result.createObjectStore('copies', { keyPath: 'url' });
      d.result.createObjectStore('carnet', { keyPath: 'id' });
    };
    d.onsuccess = () => ok(d.result);
    d.onerror = () => {
      base = null;
      ko(d.error);
    };
  }));
}
async function faire(table, mode, action) {
  const b = await ouvrir();
  return new Promise((ok, ko) => {
    const t = b.transaction(table, mode),
      r = action(t.objectStore(table));
    t.oncomplete = () => ok(r?.result);
    t.onerror = t.onabort = () => ko(t.error || new Error('Enregistrement impossible'));
  });
}
// Une copie est un confort : son échec ne doit jamais bloquer une recherche.
export const lireCopie = url => faire('copies', 'readonly', s => s.get(url)).catch(() => null);
export const garderCopie = (url, donnees) => faire('copies', 'readwrite', s => s.put({ url, quand: Date.now(), donnees })).catch(() => {});
export const viderCopies = () => faire('copies', 'readwrite', s => s.clear()).catch(() => {});
export async function nettoyerCopies(jours = 60) {
  const limite = Date.now() - jours * 864e5;
  await faire('copies', 'readwrite', s => {
    s.openCursor().onsuccess = e => {
      const c = e.target.result;
      if (c) {
        if (c.value.quand < limite) c.delete();
        c.continue();
      }
    };
  }).catch(() => {});
}
// Le carnet, lui, signale ses erreurs : la personne doit savoir si sa note n'est pas enregistrée.
export const lireCarnet = () => faire('carnet', 'readonly', s => s.getAll());
export const noter = lieu => faire('carnet', 'readwrite', s => s.put(lieu));
export const oublier = id => faire('carnet', 'readwrite', s => s.delete(id));
export const noterTout = lieux =>
  faire('carnet', 'readwrite', s => {
    lieux.forEach(x => s.put(x));
  });
