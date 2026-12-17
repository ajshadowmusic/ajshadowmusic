import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {readFileSync,existsSync} from 'node:fs'
for(const key of ['DATABASE_URL','OWNER_EMAIL','RENDER','FRONTEND_ORIGIN'])delete process.env[key]
Object.assign(process.env,{NODE_ENV:'test',LOCAL_DB:':memory:',PORT:'0'})
const server=(await import('./server.mjs')).default
if(!server.listening)await once(server,'listening')
const url='http://127.0.0.1:'+server.address().port
test('active album, media, inquiry validation and storage',async t=>{
 t.after(()=>server.close())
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
