const CACHE='gambeta-v102';
const FILES=['./','index.html','styles.css','app.js','marketing-config.js','manifest.json','logo.webp','sponsors/la-candela.webp','sponsors/bella-cucina.webp','sponsors/arbitros-en-movimiento.webp','sponsors/b2-indumentaria.webp','sponsors/republica-futbol.jpg','sponsors/maktub-by-luz.jpg'];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin){event.respondWith(fetch(event.request));return;}
 const freshFile=url.pathname.endsWith('/app.js')||url.pathname.endsWith('/index.html')||url.pathname.endsWith('/');
 if(freshFile){
  event.respondWith(fetch(event.request).then(response=>{
   if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(event.request,copy));}
   return response;
  }).catch(()=>caches.open(CACHE).then(cache=>cache.match(event.request)).then(cached=>cached||Response.error())));
  return;
 }
 event.respondWith(caches.open(CACHE).then(async cache=>{
  const cached=await cache.match(event.request);
  if(cached)return cached;
  const response=await fetch(event.request);
  if(response.ok)cache.put(event.request,response.clone());
  return response;
 }));
});
