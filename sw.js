// Simple cache-first service worker
const CACHE = 'cbc-cache-v1';
const SHELL = ['/', './', './index.html', './style.css', './app.js', './manifest.webmanifest', './icon-192.svg', './icon-512.svg'];

self.addEventListener('install', (e)=>{
  e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', (e)=>{ e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e)=>{
  e.respondWith(caches.match(e.request).then(r=> r || fetch(e.request).then(resp=>{
    const copy = resp.clone();
    caches.open(CACHE).then(c=>{ if(e.request.method==='GET' && resp.status===200) c.put(e.request, copy); });
    return resp;
  })));
});
