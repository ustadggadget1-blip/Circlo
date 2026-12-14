const CACHE="circlo-legal-v2";
const LEGAL_PATHS=["/","/legal","/terms","/privacy","/community-standards","/cookies","/ads-policy","/monetization-terms","/refund-policy","/support"];
self.addEventListener("install",event=>{event.waitUntil(caches.open(CACHE).then(async cache=>{await cache.addAll(LEGAL_PATHS);const home=await cache.match("/");const html=home?await home.text():"";const assets=[...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map(match=>match[1]);if(assets.length)await cache.addAll(assets);}).then(()=>self.skipWaiting()));});
self.addEventListener("activate",event=>{event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("circlo-legal-")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()).then(async()=>{const clients=await self.clients.matchAll({type:"window",includeUncontrolled:true});await Promise.all(clients.map(client=>client.navigate(client.url).catch(()=>null)));}));});
self.addEventListener("fetch",event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=="GET"||url.origin!==self.location.origin)return;
 if(request.mode==="navigate"&&url.pathname.startsWith("/settings")){
  event.respondWith(fetch(request).catch(()=>caches.match("/")));
  return;
 }
 if(url.pathname==="/api/settings/public"||url.pathname==="/api/legal/policies"){
  event.respondWith(fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}return response;}).catch(()=>caches.match(request)));
  return;
 }
 if(url.pathname.startsWith("/api/"))return;
 if(request.mode==="navigate"&&LEGAL_PATHS.includes(url.pathname)){
  event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));return response;}).catch(()=>caches.match("/"))));
  return;
 }
 if(url.pathname.startsWith("/assets/")){
  event.respondWith(caches.match(request).then(cached=>cached||fetch(request).then(response=>{if(response.ok){const copy=response.clone();caches.open(CACHE).then(cache=>cache.put(request,copy));}return response;})));
 }
});
