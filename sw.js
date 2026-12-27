/*
  Service worker: guarda os arquivos do app no aparelho para ele abrir
  mesmo com internet fraca. Estratégia "rede primeiro": tenta buscar a
  versão mais nova; se não tiver internet, usa a cópia guardada.

  Quando mudar algum arquivo e publicar de novo, aumente o número da VERSAO.
*/
const VERSAO = 'entregas-v12';
const ARQUIVOS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './lib/pdf-lib.min.js',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(caches.open(VERSAO).then((cache) => cache.addAll(ARQUIVOS)));
  self.skipWaiting();
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil(
    caches.keys().then((nomes) =>
      Promise.all(nomes.filter((n) => n !== VERSAO).map((n) => caches.delete(n)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (evento) => {
  const pedido = evento.request;
  const url = new URL(pedido.url);
  if (pedido.method !== 'GET') return;

  // Biblioteca do mapa (Leaflet): guarda uma cópia e usa ela das próximas vezes.
  if (url.hostname === 'unpkg.com' && url.pathname.startsWith('/leaflet@')) {
    evento.respondWith(
      caches.match(pedido).then((guardado) => guardado || fetch(pedido).then((resposta) => {
        const copia = resposta.clone();
        caches.open(VERSAO).then((cache) => cache.put(pedido, copia));
        return resposta;
      }))
    );
    return;
  }

  // Busca de endereço, rotas e imagens do mapa sempre vão direto para a internet.
  if (url.origin !== self.location.origin) return;

  evento.respondWith(
    fetch(pedido)
      .then((resposta) => {
        const copia = resposta.clone();
        caches.open(VERSAO).then((cache) => cache.put(pedido, copia));
        return resposta;
      })
      .catch(() =>
        caches.match(pedido).then((r) => r || caches.match('./index.html'))
      )
  );
});
