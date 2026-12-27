// Garde les fichiers du site pour l'ouvrir sans réseau. Le réseau passe toujours en premier : une mise à jour se voit tout de suite.
// Les images et reliefs de l'IGN déjà vus (Licence ouverte) sont gardés aussi : un lieu revu s'affiche aussitôt, même sans réseau. Une douzaine de lieux au plus.
const RESERVE = 'alentours-site', VUES = 'alentours-vues', MAX = 170;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
async function vue(e) {
  const c = await caches.open(VUES).catch(() => null), deja = await c?.match(e.request.url, { ignoreVary: true }); if (deja) return deja;
  const r = await fetch(e.request); if (c && r.ok && r.type === 'cors') { const copie = r.clone(); e.waitUntil(c.put(e.request.url, copie).then(async () => { const K = await c.keys(); await Promise.all(K.slice(0, Math.max(0, K.length - MAX)).map(k => c.delete(k))); }).catch(() => {})); } return r;
}
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return; const u = new URL(e.request.url);
  if (u.origin === 'https://data.geopf.fr' && u.pathname.startsWith('/wms-r')) return e.respondWith(vue(e));
  if (u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(RESERVE).then(x => x.put(e.request, c))); } return r; })
    .catch(async () => (await caches.match(e.request, { ignoreSearch: true })) || Response.error()));
});
