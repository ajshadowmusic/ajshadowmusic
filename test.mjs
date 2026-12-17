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
 for(const type of ['Collab','Hire','Other'])assert.equal(await post({...msg,type}),201)
 assert.equal((await fetch(url+'/api/contact')).status,404)
})
