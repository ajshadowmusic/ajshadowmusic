import {createServer} from 'node:http'
import {readFile} from 'node:fs/promises'
import {extname} from 'node:path'
import {randomUUID} from 'node:crypto'
import {studio} from './studio.mjs'
const env=process.env
const prod=!!env.RENDER||env.NODE_ENV==='production'
const schema=`CREATE TABLE IF NOT EXISTS inquiries (
 id TEXT PRIMARY KEY, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
 kind TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL, message TEXT NOT NULL,
 read_at TIMESTAMP, notified_at TIMESTAMP)`
const insert='INSERT INTO inquiries(id,kind,name,email,message) VALUES ($1,$2,$3,$4,$5)'
const mark='UPDATE inquiries SET notified_at=CURRENT_TIMESTAMP WHERE id=$1'
let db
async function connect(){
 if(env.DATABASE_URL){
  const {Pool}=await import('pg')
  const pool=new Pool({connectionString:env.DATABASE_URL,connectionTimeoutMillis:8000})
  await pool.query(schema)
  await pool.query('CREATE TABLE IF NOT EXISTS portfolio (id TEXT PRIMARY KEY, content JSONB NOT NULL)')
  return {run:(sql,args)=>pool.query(sql,args),rows:async(sql,args)=>(await pool.query(sql,args)).rows,content:async()=> (await pool.query("SELECT content FROM portfolio WHERE id='published'")).rows[0]?.content}
 }
 if(!prod){
  const {DatabaseSync}=await import('node:sqlite')
  const local=new DatabaseSync(env.LOCAL_DB||'studio.sqlite')
  local.exec(schema)
  return {run:(sql,args)=>local.prepare(sql.replace(/\$\d/g,'?')).run(...args),rows:(sql,args)=>local.prepare(sql.replace(/\$\d/g,'?')).all(...args)}
 }
}
async function notify({type,name,email,message}){
 if(!env.OWNER_EMAIL)return false
 const subject='AJ Shadow • '+type
 const text=[name,email,'',message].join('\n')
 let url,headers={'Content-Type':'application/json'},body
 if(env.AGENTMAIL_API_KEY&&env.AGENTMAIL_INBOX_ID){
  url='https://api.agentmail.to/v0/inboxes/'+encodeURIComponent(env.AGENTMAIL_INBOX_ID)+'/messages/send'
  headers.Authorization='Bearer '+env.AGENTMAIL_API_KEY
  body={to:[env.OWNER_EMAIL],reply_to:[email],subject,text}
 }else if(env.BREVO_API_KEY&&env.BREVO_FROM){
  url='https://api.brevo.com/v3/smtp/email'
  headers['api-key']=env.BREVO_API_KEY
  body={to:[{email:env.OWNER_EMAIL}],sender:{email:env.BREVO_FROM},replyTo:{email},subject,textContent:text}
 }else return false
 return (await fetch(url,{method:'POST',headers,body:JSON.stringify(body),signal:AbortSignal.timeout(9000)})).ok
}
const limits=new Map()
setInterval(()=>limits.clear(),600000).unref()
const types={'.html':'text/html','.css':'text/css','.js':'text/javascript','.json':'application/json','.jpg':'image/jpeg','.wav':'audio/wav','.mp3':'audio/mpeg','.mp4':'video/mp4','.webp':'image/webp'}
const server=createServer(async(req,res)=>{
 const reply=(code,data={})=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(data))}
 try{
  const origin=req.headers.origin
  const ok=origin&&origin===(env.FRONTEND_ORIGIN||(!prod?'http://'+req.headers.host:''))
  if(ok)res.setHeader('Access-Control-Allow-Origin',origin)
  res.setHeader('Vary','Origin')
  res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization')
  res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
  if(req.method==='OPTIONS')return reply(ok?204:403)
  const path=req.url.split('?')[0]
  if(path.startsWith('/api/admin/')){
   if(origin&&!ok)return reply(403)
   return await panel.admin(req,path,reply)
  }
  if(path==='/health')return reply(200,{ok:true})
  if(path==='/api/content'&&req.method==='GET'){
   const content=await panel.content()
   return reply(200,{...content,songs:content.songs.filter(s=>s.enabled),albums:content.albums.filter(a=>a.id===content.activeAlbum),experience:content.experience.filter(x=>x.enabled!==false)})
  }
  if(path==='/api/contact'&&req.method==='POST'){
   if(origin&&!ok)return reply(403)
   if(!db)return reply(503,{saved:false})
   if(req.headers['content-type']?.split(';')[0]!=='application/json')return reply(415)
   const key=(env.RENDER&&req.headers['x-forwarded-for']?.split(',').at(-1)?.trim())||req.socket.remoteAddress
   if((limits.get(key)||0)>=6)return reply(429)
   limits.set(key,(limits.get(key)||0)+1)
   let chunks=[],len=0
   for await(const c of req){len+=c.length;if(len>20000)return reply(413);chunks.push(c)}
   let input
   try{input=JSON.parse(Buffer.concat(chunks))}catch{return reply(400)}
   const [type,name,email,message]=['type','name','email','message'].map(k=>typeof input?.[k]==='string'?input[k].trim():'')
   if(!['Collab','Hire','Other'].includes(type)||!name||name.length>100||!message||message.length>4000||email.length>254||!/^\S+@[^@\s]+\.[^@\s]+$/.test(email)||email.split('@').length!==2)return reply(400)
   if(!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/i.test(email))return reply(400)
   const id=randomUUID()
   await db.run(insert,[id,type,name,email,message])
   try{
    if(await notify({type,name,email,message}))await db.run(mark,[id])
    else console.warn('Owner notification pending',id)
   }catch{console.warn('Check owner notification',id)}
   return reply(201,{saved:true})
  }
  if(!prod&&req.method==='GET'&&/^\/(media\/)?[\w.-]*$/.test(path)){
   const file=path==='/'?'/index.html':path==='/admin'?'/admin.html':path
   const mime=types[extname(file)]
   if(mime){
    const data=await readFile('dist'+file)
    res.writeHead(200,{'Content-Type':mime,'Content-Length':data.length});return res.end(data)
   }
  }
  reply(404)
 }catch(e){reply(e.code==='ENOENT'?404:500)}
})
db=await connect()
const panel=await studio(db)
panel.cleanup().catch(()=>console.warn('Media cleanup deferred'))
server.listen(Number(env.PORT||4173),prod?'0.0.0.0':'127.0.0.1',()=>console.log('AJ Shadow listening',server.address().port))
export default server
