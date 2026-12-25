/* Every release has its own immutable, public learning assets. */
const BUILD='a4d2b58b5058'
const SCOPE=self.registration.scope
const PREFIX='hhj-phone:'+SCOPE+':'
const CACHE=PREFIX+BUILD
const PAGE='index.html'
const FILES=[PAGE,'manifest.webmanifest','icon-192.png','icon-512.png','apple-touch-icon.png']
const url=name=>new URL(name,SCOPE).href

async function validate(name,res){
 if(!res||res.status!==200||res.redirected||!res.body)throw Error('Missing '+name)
 if(name===PAGE){
  // Check both ends before the new worker can replace a usable offline release.
  const html=await res.text(),head=html.slice(0,65536)
  const marker=head.match(/<meta\s+name=["']study-build["']\s+content=["']([^"']+)["']/i)
  if(!/^text\/html\b/i.test(res.headers.get('content-type')||'')||marker?.[1]!==BUILD||!html.includes('<!--hhj-complete:'+BUILD+'-->'))throw Error('Unexpected document')
 }else if(name==='manifest.webmanifest'){
  const manifest=await res.json()
  if(!manifest.name&&!manifest.short_name)throw Error('Unexpected manifest')
 }else{
  const bytes=new Uint8Array(await res.arrayBuffer())
  if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))throw Error('Unexpected icon')
 }
}
async function ensureFiles(){
 const cache=await caches.open(CACHE)
 for(const name of FILES){
  const key=url(name)
  try{await validate(name,await cache.match(key));continue}catch{}
  // Static hosts may redirect /index.html to /. Fetch the canonical root directly.
  const response=await fetch((name===PAGE?SCOPE:key)+'?build='+BUILD,{cache:'no-store',redirect:'error',credentials:'omit'})
  await validate(name,response.clone())
  await cache.put(key,response)
  await validate(name,await cache.match(key))
 }
}
let preparing
function prepare(){
 if(!preparing)preparing=ensureFiles().finally(()=>{preparing=null})
 return preparing
}
self.addEventListener('install',event=>event.waitUntil(prepare().then(()=>self.skipWaiting())))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 await self.clients.claim()
 for(const name of await caches.keys()){
  if(name.startsWith(PREFIX)&&/^[a-f0-9]{12}$/.test(name.slice(PREFIX.length))&&name!==CACHE)await caches.delete(name)
 }
})()))
self.addEventListener('message',event=>{
 if(event.data!=='check-study-cache'||!event.ports[0])return
 const answer=ok=>event.ports[0].postMessage({ok,build:BUILD})
 event.waitUntil(prepare().then(()=>answer(true),()=>answer(false)))
})
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET')return
 const address=new URL(req.url)
 // A controlled fetch is dispatched only once activation has completed.
 if(address.href===url('manifest.webmanifest?active='+BUILD)){
  event.respondWith(new Response(BUILD,{headers:{'Cache-Control':'no-store','Content-Type':'text/plain'}}))
  return
 }
 address.search='';address.hash=''
 const name=address.href===SCOPE?PAGE:FILES.find(item=>url(item)===address.href)
 if(!name)return
 event.respondWith((async()=>{
  try{
   const stored=await (await caches.open(CACHE)).match(url(name))
   if(stored)return stored
  }catch{}
  return fetch(req)
 })())
})
