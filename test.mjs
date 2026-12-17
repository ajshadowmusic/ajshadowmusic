import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync,existsSync} from 'node:fs'
for(const key of ['DATABASE_URL','OWNER_EMAIL','RENDER','FRONTEND_ORIGIN','ADMIN_TOKEN','CLOUDINARY_API_SECRET','CLOUDINARY_API_KEY','CLOUDINARY_CLOUD_NAME'])delete process.env[key]
Object.assign(process.env,{NODE_ENV:'test',LOCAL_DB:':memory:',PORT:'0'})
const server=(await import('./server.mjs')).default
if(!server.listening)await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port
test('active album, media, inquiry validation and storage',async t=>{
 t.after(()=>{delete process.env.OWNER_EMAIL})
 const data=await (await fetch(url+'/api/content')).json()
 assert.equal(data.albums.length,1)
 assert.equal(data.albums[0].id,data.activeAlbum)
 for(const s of data.songs){
  assert.ok(existsSync('dist/'+s.cover))
  const audio=readFileSync('dist/'+s.audio)
  assert.equal(audio.readUInt32LE(40)/audio.readUInt32LE(28),s.duration)
 }
 const post=async(body,origin=url)=>(await fetch(url+'/api/contact',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body)})).status
 const msg={name:'Test',type:'Hire',message:'Demo',email:'test@example.org'}
 assert.equal(await post(msg,'https://other.example'),403)
 assert.equal(await post({...msg,email:'bad'}),400)
 assert.equal(await post({...msg,email:'a,b@example.org'}),400)
 const alerts=[]
 const realFetch=globalThis.fetch
 t.after(()=>{globalThis.fetch=realFetch})
 globalThis.fetch=async (target,options)=>{
  if(target.startsWith(url+'/'))return realFetch(target,options)
  alerts.push({target,auth:options.headers.Authorization,body:JSON.parse(options.body)})
  return new Response('{}',{status:200})
 }
 Object.assign(process.env,{OWNER_EMAIL:'owner@example.org',AGENTMAIL_INBOX_ID:'example@agentmail.to',AGENTMAIL_API_KEY:'dummy-token-for-test-only'})
 for(const type of ['Collab','Hire','Other'])assert.equal(await post({...msg,type}),201)
 assert.equal(alerts.length,3)
 for(const [i,a] of alerts.entries()){
  assert.equal(a.target,'https://api.agentmail.to/v0/inboxes/example%40agentmail.to/messages/send')
  assert.equal(a.auth,'Bearer dummy-token-for-test-only')
  assert.deepEqual(a.body.to,['owner@example.org'])
  assert.deepEqual(a.body.reply_to,[msg.email])
  assert.ok(a.body.subject.endsWith(['Collab','Hire','Other'][i]))
  assert.ok(a.body.text.includes(msg.message))
 }
 assert.equal((await fetch(url+'/api/contact')).status,404)
})
test('CDN media and local fallbacks',()=>{
 const cfg=readFileSync('dist/config.js','utf8')
 const links=JSON.parse(readFileSync('cloudinary.json','utf8'))
 for(const [local,remote] of Object.entries(links)){
  assert.ok(existsSync('dist/'+local))
  assert.ok(cfg.includes(remote))
  assert.ok(remote.includes(local.endsWith('.wav')?'/video/upload/':'/image/upload/'))
 }
 assert.ok(readFileSync('dist/index.html','utf8').includes(links['media/hero.jpg']))
})
test('studio authorization, upload, publishing, inbox and deletion lifecycle',async t=>{
 t.after(()=>server.close())
 const realFetch=globalThis.fetch
 const calls=[]
 let rejectDelete=true
 globalThis.fetch=async (target,opt)=>{
  if(target.startsWith(url+'/'))return realFetch(target,opt)
  if(target.startsWith('https://open.spotify.com/oembed?'))return Response.json({title:'Sample song',thumbnail_url:'https://example.com/cover.jpg'})
  assert.ok(target.startsWith('https://api.cloudinary.com/v1_1/dwx9tdujh/'))
  const form=opt.body
  const id=form.get('public_id')
  assert.equal(form.get('signature').length,64)
  calls.push({id,target,folder:form.get('asset_folder')})
  if(target.endsWith('/destroy')){
   assert.equal(form.get('invalidate'),'true')
   if(rejectDelete){rejectDelete=false;return new Response('error',{status:500})}
   return Response.json({result:'ok'})
  }
  return Response.json({public_id:id,secure_url:'https://res.cloudinary.com/dwx9tdujh/image/upload/v123/'+id+'.jpg'})
 }
 t.after(()=>{globalThis.fetch=realFetch})
 let token=''
 async function api(route,input,status=200){
  const headers={'Authorization':'Bearer '+token,'Content-Type':input instanceof Blob?input.type:'application/json'}
  const result=await fetch(url+'/api/admin/'+route,{method:input?'POST':'GET',headers,body:input instanceof Blob?input:input?JSON.stringify(input):undefined})
  const resultBody=await result.json()
  assert.equal(result.status,status,route+' '+(resultBody.error||''))
  return resultBody
 }
 await api('state',null,503)
 process.env.ADMIN_TOKEN='fake-admin-test-token-never-used-outside-tests'
 await api('state',null,401)
 await api('contacts',null,401)
 await api('publish',{},401)
 await api('login',{},401)
 token=process.env.ADMIN_TOKEN
 token=(await api('login',{})).session
 const items=(await api('contacts')).items
 assert.ok(items.length>=3)
 await api('read',{id:items[0].id})
 assert.ok((await api('contacts')).items.find(i=>i.id===items[0].id).read_at)
 assert.equal((await api('import',{url:'https://open.spotify.com/track/xyz'})).title,'Sample song')
 await api('import',{url:'http://localhost/'},400)
 const file=new Blob(['test'],{type:'image/jpeg'})
 await api('upload/identity',file,503)
 Object.assign(process.env,{CLOUDINARY_API_KEY:'test',CLOUDINARY_API_SECRET:'test',CLOUDINARY_CLOUD_NAME:'dwx9tdujh'})
 await api('upload/songs',file,400)
 await api('upload/other',file,400)
 const upload=await api('upload/identity',file,201)
 assert.equal(calls[0].folder,'ajshadowmusic/identity')
 const publicData=async()=> (await fetch(url+'/api/content')).json()
 const state=await api('state'),d=state.content
 assert.equal(state.revision,0)
 assert.equal((await publicData()).hero.image,'media/hero.jpg')
 d.hero.image=upload.url
 d.hero.logo=upload.url
 d.songs[0].enabled=false
 d.experience[0].enabled=false
 d.albums.push({...d.albums[0],id:'second',title:'New title'})
 d.activeAlbum='second'
 d.songs[1].cover=d.songs[0].cover
 const first=await api('publish',state)
 assert.equal(first.revision,1)
 assert.equal(first.pending,1)
 await api('publish',state,409)
 const published=await publicData()
 assert.equal(published.albums.length,1)
 assert.equal(published.albums[0].id,'second')
 assert.equal(published.songs.length,3)
 assert.equal(published.experience.length,2)
 assert.equal(published.hero.image,upload.url)
 assert.equal((await api('state')).pending,1)
 assert.deepEqual(calls.slice(1).map(x=>x.id),['hero_ovljzj'])
 d.hero.image=d.songs[0].cover
 await api('publish',{revision:1,content:d})
 assert.equal((await api('state')).pending,0)
 assert.equal(calls.length,3)
 assert.equal(calls[2].id,'hero_ovljzj')
 d.hero.logo=''
 await api('publish',{revision:2,content:d})
 assert.equal(calls[3].id,calls[0].id)
 assert.equal((await api('state')).pending,0)
 d.hero.image=upload.url
 await api('publish',{revision:3,content:d},400)
 d.hero.image='javascript:alert(1)'
 await api('publish',{revision:3,content:d},400)
 await api('logout',{})
 await api('state',null,401)
 assert.equal((await fetch(url+'/admin')).status,200)
 assert.equal((await fetch(url+'/studio.mjs')).status,404)
})
