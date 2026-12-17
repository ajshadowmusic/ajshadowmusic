import {createHash,randomUUID,randomBytes,timingSafeEqual} from 'node:crypto'
import {readFileSync} from 'node:fs'
const env=process.env
const bundled=JSON.parse(readFileSync('cloudinary.json','utf8'))
const seed=JSON.parse(readFileSync('content.json','utf8'))
const sessions=new Map(), attempts=new Map()
const sha=s=>createHash('sha256').update(s).digest()
function fail(status,message){throw Object.assign(new Error(message),{status})}
function requireValue(test,message='Check the required fields.'){if(!test)fail(400,message)}
const cloudReady=()=>Boolean(env.CLOUDINARY_API_KEY&&env.CLOUDINARY_API_SECRET&&env.CLOUDINARY_CLOUD_NAME==='dwx9tdujh')
const folders={identity:['image'],albums:['image','video'],songs:['audio'],'cover-art':['image'],experience:['image']}
const formats={'image/jpeg':'jpg','image/png':'png','image/webp':'webp','audio/wav':'wav','audio/x-wav':'wav','audio/mpeg':'mp3','audio/mp4':'m4a','audio/ogg':'ogg','video/mp4':'mp4','video/webm':'webm'}
const sessionTTL=3600000
const methods=['GET','POST']
function clean(data){
 const refs=new Set()
 function text(v,optional=false,max=200){
  requireValue((optional&&v==null)||(typeof v==='string'&&v.length<=max&&(optional||v.trim())))
  return v?.trim()||''
 }
 function link(value,optional=false){
  const s=text(value,optional,2048)
  if(!s)return ''
  let url
  try{url=new URL(s)}catch{fail(400,'Use a full HTTPS link.')}
  requireValue(url.protocol==='https:'&&!url.username&&!url.password,'Use a secure HTTPS link.')
  return url.href
 }
 function media(value,type='image',optional=false){
  if(optional&&!value)return ''
  const v=text(value,false,2048),url=bundled[v]||v
  const match=/^https:\/\/res\.cloudinary\.com\/dwx9tdujh\/(image|video)\/upload\/v\d+\/[\w/-]+\.[a-z0-9]+$/i.exec(url)
  if(match){
   requireValue(match[1]===(type==='image'?'image':'video'),'Wrong media type.')
   refs.add(url)
   return v
  }
  const ext=link(v)
  requireValue(!new URL(ext).hostname.endsWith('cloudinary.com'),'Choose a managed Cloudinary file.')
  return ext
 }
 function list(items,fn){
  requireValue(Array.isArray(items))
  const ids=new Set()
  return items.map(x=>{
   requireValue(x&&typeof x.id==='string'&&/^[\w-]{1,80}$/.test(x.id)&&!ids.has(x.id),'Invalid or duplicate item ID.')
   ids.add(x.id)
   return {id:x.id,...fn(x)}
  })
 }
 requireValue(data?.hero)
 const h=data.hero
 const hero={name:text(h.name),role:text(h.role),image:media(h.image),logo:media(h.logo,'image',true)}
 const categories=list(data.categories,x=>({name:text(x.name)}))
 const names=new Set(['all','popular'])
 for(const cat of categories){
  requireValue(!names.has(cat.name.toLowerCase())&&cat.id!=='popular','Category names must be unique.')
  names.add(cat.name.toLowerCase())
 }
 const songs=list(data.songs,x=>{
  requireValue(!x.category||categories.some(c=>c.id===x.category),'Choose an existing category.')
  requireValue(Boolean(x.audio)!==Boolean(x.stream),'Choose one audio file or streaming link.')
  if(x.audio)requireValue(Number.isFinite(x.duration)&&x.duration>0,'Supply audio duration in seconds.')
  return {title:text(x.title),artist:text(x.artist),category:x.category||'',enabled:!!x.enabled,popular:!!x.popular,demo:!!x.demo,
   cover:media(x.cover),audio:media(x.audio,'audio',true),stream:link(x.stream,true),duration:x.audio?x.duration:0}
 })
 requireValue(Array.isArray(h.suggestions))
 hero.suggestions=[...new Set(h.suggestions.filter(id=>songs.some(s=>s.id===id)))]
 const albums=list(data.albums,x=>({title:text(x.title),background:media(x.background),video:media(x.video,'video',true),trailer:link(x.trailer,true),
  tracks:list(x.tracks,t=>({title:text(t.title),description:text(t.description,true,2000),cover:media(t.cover)}))}))
 requireValue(!albums.length||albums.some(a=>a.id===data.activeAlbum),'Choose the featured album.')
 const experience=list(data.experience,x=>({title:text(x.title),type:text(x.type),image:media(x.image),logo:media(x.logo,'image',true),enabled:x.enabled!==false}))
 return {refs,content:{hero,categories,songs,activeAlbum:albums.length?data.activeAlbum:'',albums,autoSwap:!!data.autoSwap,experience}}
}
function initial(content){
 const assets={}
 for(const [name,url] of Object.entries(bundled)){
  const [,type,id]=url.match(/\/(image|video)\/upload\/v\d+\/(.+)\.[^.]+$/)
  assets[url]={type,id,folder:name.endsWith('.wav')?'songs':name.includes('hero')?'identity':'cover-art'}
 }
 return {assets,content,revision:0}
}
async function cloud(type,action,params,blob){
 if(!cloudReady())fail(503,'Configure the Cloudinary credentials on Render first.')
 const signed={...params,timestamp:String(Math.floor(Date.now()/1000))}
 const payload=Object.keys(signed).sort().map(k=>k+'='+signed[k]).join('&')
 const form=new FormData()
 for(const [key,value] of Object.entries(signed))form.append(key,value)
 form.append('api_key',env.CLOUDINARY_API_KEY)
 form.append('signature',sha(payload+env.CLOUDINARY_API_SECRET).toString('hex'))
 if(blob)form.append('file',blob,'media.'+formats[blob.type])
 const res=await fetch('https://api.cloudinary.com/v1_1/'+env.CLOUDINARY_CLOUD_NAME+'/'+type+'/'+action,{method:'POST',body:form,signal:AbortSignal.timeout(90000)})
 if(!res.ok)fail(502,'Cloudinary could not process the file. Check the credentials, size and format.')
 return res.json()
}
async function body(req,max=2000000){
 let len=0,chunks=[]
 for await(const chunk of req){
  if((len+=chunk.length)>max)fail(413,'File or request too large.')
  chunks.push(chunk)
 }
 return Buffer.concat(chunks)
}
async function json(req){
 requireValue(req.headers['content-type']?.split(';')[0]==='application/json')
 const input=await body(req)
 try{return JSON.parse(input)}catch{fail(400,'Invalid request.')}
}
async function importTrack(url){
 let u
 try{u=new URL(url)}catch{fail(400,'Enter a full streaming link.')}
 requireValue(u.protocol==='https:'&&!u.username&&!u.password,'Use an HTTPS link.')
 const providers={'open.spotify.com':'https://open.spotify.com/oembed','soundcloud.com':'https://soundcloud.com/oembed','www.soundcloud.com':'https://soundcloud.com/oembed','www.youtube.com':'https://www.youtube.com/oembed','youtu.be':'https://www.youtube.com/oembed'}
 const base=Object.hasOwn(providers,u.hostname)&&providers[u.hostname]
 if(!base)return {stream:u.href}
 const res=await fetch(base+'?format=json&url='+encodeURIComponent(u.href),{redirect:'error',signal:AbortSignal.timeout(9000)})
 if(!res.ok)fail(422,'Metadata unavailable. Enter details manually and keep the streaming link.')
 const d=await res.json()
 return {stream:u.href,title:d.title,artist:d.author_name,cover:d.thumbnail_url?.startsWith('https://')?d.thumbnail_url:undefined}
}
export async function studio(db){
 // One versioned record commits the content and its cleanup queue together.
 if(db){
  await db.run('CREATE TABLE IF NOT EXISTS studio_state (id INTEGER PRIMARY KEY, version INTEGER NOT NULL, payload TEXT NOT NULL)',[])
  const original=await db.content?.()||seed
  await db.run('INSERT INTO studio_state (id,version,payload) VALUES (1,0,$1) ON CONFLICT(id) DO NOTHING',[JSON.stringify(initial(original))])
 }
 async function read(){
  if(!db)return initial(seed)
  const [row]=await db.rows('SELECT version,payload FROM studio_state WHERE id=1',[])
  return {...JSON.parse(row.payload),version:row.version}
 }
 async function update(change){
  for(let i=0;i<10;i++){
   const state=await read()
   change(state)
   const {version,...saved}=state
   const rows=await db.rows('UPDATE studio_state SET payload=$1,version=version+1 WHERE id=1 AND version=$2 RETURNING version',[JSON.stringify(saved),version])
   if(rows.length)return saved
  }
  fail(409,'Another change is in progress. Refresh and try again.')
 }
 let running=false
 async function cleanup(){
  if(running||!db||!cloudReady())return
  running=true
  try{
   const state=await read()
   for(const [url,asset] of Object.entries(state.assets)){
    if(!asset.deleting&&!(asset.expires<=Date.now()))continue
    // First prevent reuse in any concurrent publication, then invalidate the CDN file.
    const claimed=await update(s=>{
     const a=s.assets[url]
     if(a&&a.expires<=Date.now())a.deleting=true
    })
    if(!claimed.assets[url]?.deleting)continue
    try{
     const out=await cloud(asset.type,'destroy',{public_id:asset.id,invalidate:'true'})
     if(['ok','not found'].includes(out.result))await update(s=>{delete s.assets[url]})
    }catch{console.warn('Media cleanup pending retry')}
   }
  }finally{running=false}
 }
 const retry=()=>cleanup().catch(()=>console.warn('Cleanup will retry'))
 const timer=setInterval(()=>{
  attempts.clear()
  for(const [id,until] of sessions)if(until<Date.now())sessions.delete(id)
  retry()
 },300000)
 timer.unref()
 async function admin(req,path,reply){
  try{
   const action=path.slice('/api/admin/'.length)
   if(!methods.includes(req.method))return reply(405)
   const route=req.method+' '+action
   if(!db||!env.ADMIN_TOKEN||env.ADMIN_TOKEN.length<24)return reply(503,{error:'Admin access needs a database and an ADMIN_TOKEN of at least 24 characters.'})
   const token=req.headers.authorization?.match(/^Bearer (.+)$/)?.[1]||''
   if(route==='POST login'){
    const key=req.socket.remoteAddress
    if((attempts.get(key)||0)>=10)return reply(429,{error:'Try again in five minutes.'})
    if(!timingSafeEqual(sha(token),sha(env.ADMIN_TOKEN))){
     attempts.set(key,(attempts.get(key)||0)+1)
     return reply(401,{error:'Invalid admin key.'})
    }
    const session=randomBytes(32).toString('hex')
    sessions.set(session,Date.now()+sessionTTL)
    return reply(200,{session})
   }
   if(!(sessions.get(token)>Date.now()))return reply(401,{error:'Please sign in again.'})
   if(route==='POST logout'){sessions.delete(token);return reply(200)}
   if(route==='GET state'){
    const s=await read()
    return reply(200,{content:s.content,revision:s.revision,cloud:cloudReady(),pending:Object.values(s.assets).filter(a=>a.deleting).length})
   }
   if(route==='GET contacts')return reply(200,{items:await db.rows('SELECT id,created_at,kind,name,email,message,read_at FROM inquiries ORDER BY created_at DESC',[])})
   if(route==='POST read'){
    const {id}=await json(req)
    await db.run('UPDATE inquiries SET read_at=CURRENT_TIMESTAMP WHERE id=$1',[id])
    return reply(200)
   }
   if(route==='POST import')return reply(200,await importTrack((await json(req)).url))
   if(route==='POST publish'){
    const input=await json(req)
    const {content,refs}=clean(input.content)
    const saved=await update(state=>{
     if(state.revision!==input.revision)fail(409,'Changes were published in another window. Reload before editing.')
     const old=clean(state.content).refs
     for(const url of refs){
      const asset=state.assets[url]
      requireValue(asset&&!asset.deleting,'That media was removed. Select another file.')
      delete asset.expires
     }
     for(const url of old)if(!refs.has(url)&&state.assets[url])state.assets[url].deleting=true
     state.content=content
     state.revision++
    })
    retry()
    return reply(200,{revision:saved.revision,content,pending:Object.values(saved.assets).filter(x=>x.deleting).length})
   }
   if(route.startsWith('POST upload/')){
    const folder=action.slice(7), mime=req.headers['content-type'],kind=mime?.split('/')[0]
    requireValue(Object.hasOwn(folders,folder)&&folders[folder].includes(kind)&&Object.hasOwn(formats,mime),'Unsupported media type for this folder.')
    if(!cloudReady())fail(503,'Cloudinary is not configured.')
    const bytes=await body(req,kind==='image'?10000000:95000000)
    requireValue(bytes.length>0,'Empty upload.')
    const type=kind==='image'?'image':'video',dir='ajshadowmusic/'+folder,id=dir+'/'+randomUUID()
    const result=await cloud(type,'upload',{asset_folder:dir,public_id:id,overwrite:'false',allowed_formats:kind==='image'?'jpg,png,webp':kind==='audio'?'mp3,wav,m4a,ogg':'mp4,webm'},new Blob([bytes],{type:mime}))
    const url=result.secure_url
    if(!url?.startsWith('https://res.cloudinary.com/dwx9tdujh/'+type+'/upload/')||result.public_id!==id)fail(502,'Unexpected upload result.')
    try{
     await update(s=>{s.assets[url]={id,folder,type,expires:Date.now()+86400000}})
    }catch(err){await cloud(type,'destroy',{public_id:id,invalidate:'true'});throw err}
    return reply(201,{url,duration:result.duration})
   }
   return reply(404)
  }catch(err){return reply(err.status||500,{error:err.status?err.message:'Operation failed. Check the server and try again.'})}
 }
 return {admin,content:async()=>(await read()).content,cleanup}
}
