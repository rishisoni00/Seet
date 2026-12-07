// Seeti service worker — keeps the original UI and adds optional language runner
const CACHE = 'seeti-developer-edition-v18';
const FILES = [
  './', './index.html', './manifest.json', './icon.svg', './developer-edition.js', './developer-files.js', './developer-runner.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/lib/codemirror.min.css',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/theme/material-darker.min.css',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/lib/codemirror.min.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/mode/htmlmixed/htmlmixed.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/mode/xml/xml.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/mode/javascript/javascript.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/mode/css/css.js',
  'https://cdn.jsdelivr.net/npm/codemirror@5.65.16/addon/edit/closebrackets.js'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(async cache => {
    for (const url of FILES) {
      try { const response = await fetch(url); if (response.ok) await cache.put(url, response); }
      catch (error) { console.log('[Seeti SW] Cache skipped:', url); }
    }
  }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
async function addDeveloperScripts(response) {
  if (!response || !response.ok) return response;
  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) return response;
  let html = await response.text();
  for (const filename of ['developer-edition.js', 'developer-files.js', 'developer-runner.js']) {
    if (!html.includes(filename)) html = html.replace(/<\/body\s*>/i, '<script src="./' + filename + '"></script></body>');
  }
  return new Response(html, { status: response.status, statusText: response.statusText, headers: response.headers });
}
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const isAppPage = event.request.mode === 'navigate' || new URL(event.request.url).pathname.endsWith('/index.html');
  event.respondWith((async () => {
    const cached = await caches.match(event.request);
    if (cached) return isAppPage ? addDeveloperScripts(cached) : cached;
    try {
      const response = await fetch(event.request);
      if (response.ok) caches.open(CACHE).then(cache => cache.put(event.request, response.clone())).catch(() => {});
      return isAppPage ? addDeveloperScripts(response) : response;
    } catch (error) {
      if (event.request.mode === 'navigate') {
        const fallback = await caches.match('./index.html');
        return fallback ? addDeveloperScripts(fallback) : Response.error();
      }
      return caches.match(event.request) || Response.error();
    }
  })());
});
