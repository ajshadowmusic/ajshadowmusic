'use strict'
const $=q=>document.querySelector(q)
const api=window.API_BASE||''
const view=$('#view'), dialog=$('#edit'), fields=$('#fields')
const local=['localhost','127.0.0.1'].includes(location.hostname)
let session='',demo=false,data,revision,dirty=false,selected='',screen='Hero section',contacts=[],timer,notice,cloud=false,working=false
const paths={
 'Hero section':'M3 3h18v18H3z M3 9h18 M10 9v12',
 Upcoming:'M3 6h18v15H3z M7 3v6 M17 3v6 M3 12h18',
 Songs:'M9 17V5l12-2v12 M9 17a3 3 0 1 1-3-3h3 M21 15a3 3 0 1 1-3-3h3',
 Categories:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 Experience:'M3 7h18v14H3z M8 7V3h8v4 M3 12h18 M11 12v2h2v-2',
 Contacts:'M2 5h20v14H2z M2 5l10 8L22 5'
}
function el(parent,tag,text,cls){
 const e=document.createElement(tag)
 if(text!=null)e.textContent=text
 if(cls)e.className=cls
 parent.append(e)
 return e
}
const box=(parent,cls)=>el(parent,'div',null,cls)
function button(parent,text,fn,cls){
 const b=el(parent,'button',text,cls)
 b.type='button';b.onclick=fn
 return b
}
function pic(parent,src){
 const i=el(parent,'img');i.alt=''
 i.src=window.MEDIA_URLS?.[src]||src
 if(i.src!==src)i.onerror=()=>{i.onerror=null;i.src=src}
 return i
}
function note(text){
 clearTimeout(notice);$('#toast').hidden=false;$('#toast').textContent=text
 notice=setTimeout(()=>$('#toast').hidden=true,4800)
}
async function request(route,options={}){
 const {body,key=session,file}=options
 const res=await fetch(api+'/api/admin/'+route,{
  method:body||file?'POST':'GET',cache:'no-store',signal:AbortSignal.timeout(120000),
  headers:{Authorization:'Bearer '+key,'Content-Type':file?.type||'application/json'},
  body:file||(body?JSON.stringify(body):undefined)
 })
 const result=await res.json().catch(()=>null)
 if(!res.ok||!result)throw Error(result?.error||'Studio unavailable. Check the backend connection.')
 return result
}
function changed(){
 dirty=true;$('#publish').disabled=working
 $('#artist').textContent=data.hero.name
}
function status(message){
 $('#banner').textContent=demo?'Demo mode. Edits stay in this tab. Preview your draft without changing the live site.':message||(!cloud?'Cloudinary uploads are offline. Check the server credentials.':'')
}
function refreshBadge(){
 const unread=contacts.filter(x=>!x.read_at).length
 $('#badge').textContent=unread;$('#badge').hidden=!unread
}
async function inbox(){
 const key=session
 if(demo||!key)return
 try{
  const {items}=await request('contacts')
  if(session!==key)return
  const redraw=JSON.stringify(items)!==JSON.stringify(contacts)
  contacts=items;refreshBadge()
  if(redraw&&screen==='Contacts')render()
 }catch(e){if(session===key)status(e.message)}
}
function enter(state){
 data=state.content;revision=state.revision;cloud=state.cloud;dirty=false
 contacts=demo?[{name:'Demo listener',kind:'Collab',message:'Would you like to work on a progressive house track together?',email:'demo@example.com',created_at:new Date().toISOString()}]:[]
 $('#entry').hidden=true;$('#studio').hidden=false
 $('#mode').textContent=demo?'Demo session':'Administrator'
 $('#artist').textContent=data.hero.name
 $('#logout').textContent=demo?'Exit demo':'Sign out'
 $('#publish').hidden=demo;$('#publish').disabled=true
 selected=data.activeAlbum;screen='Hero section'
 status(state.pending?'Cloudinary cleanup pending for '+state.pending+' file(s).':'')
 refreshBadge();render()
 if(!demo){inbox();timer=setInterval(inbox,30000)}
}
for(const [label,path] of Object.entries(paths)){
 const b=button($('nav'),'',()=>{screen=label;render()})
 b.dataset.page=label
 b.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+path+'"/></svg>'
 el(b,'span',label)
 if(label==='Contacts')el(b,'span').id='badge'
}
if(!api&&!local){
 $('#login').hidden=true
 $('#message').textContent='Publishing is offline until the studio backend is connected.'
}
$('#login').onsubmit=async e=>{
 e.preventDefault()
 const form=e.currentTarget
 const key=form.elements.token.value.trim()
 form.reset();$('#message').textContent='Signing in...'
 try{
  session=(await request('login',{key,body:{}})).session
  const state=await request('state')
  demo=false;enter(state);$('#message').textContent=''
 }catch(err){session='';$('#message').textContent=err.message}
}
$('#demo').onclick=async()=>{
 try{const d=await (await fetch('/content.json')).json();demo=true;enter({content:d})}
 catch{$('#message').textContent='Could not load sample content.'}
}
$('#logout').onclick=async()=>{
 if(dirty&&!confirm('Discard your unpublished changes?'))return
 clearInterval(timer)
 if(!demo)await request('logout',{body:{}}).catch(()=>{})
 dirty=false;location.reload()
}
window.addEventListener('beforeunload',e=>{if(dirty&&!demo){e.preventDefault();e.returnValue=true}})
$('#publish').onclick=async()=>{
 if(working||demo||!dirty)return
 if(!confirm('Publish this draft to the homepage? Replaced or removed files with no remaining uses will be deleted from Cloudinary.'))return
 working=true;$('#publish').disabled=true;view.inert=true;document.querySelector('aside').inert=true
 try{
  const state=await request('publish',{body:{content:data,revision}})
  data=state.content;revision=state.revision;dirty=false;render()
  note('Changes published.')
  status(state.pending?'Unused media queued for Cloudinary cleanup.':'')
  if(state.pending)setTimeout(async()=>{
   if(!session)return
   try{const s=await request('state');status(s.pending?'Cloudinary cleanup pending. The server will retry automatically.':'')}catch{}
  },5500)
 }catch(err){status(err.message)}
 finally{working=false;view.inert=false;document.querySelector('aside').inert=false;$('#publish').disabled=!dirty}
}
const site=$('#site'),frame=$('#site iframe')
$('#preview').onclick=()=>{
 frame.src='/?studio-preview=1';site.showModal()
}
window.addEventListener('message',e=>{
 if(site.open&&e.origin===location.origin&&e.source===frame.contentWindow&&e.data==='preview-ready')frame.contentWindow.postMessage({draft:data},location.origin)
})
$('#closeSite').onclick=()=>site.close()
site.onclose=()=>frame.src='about:blank'
function title(name,sub){
 const top=box(view,'title'),d=box(top,'details')
 el(d,'h1',name);el(d,'p',sub)
 return top
}
function field(p,object,key,label,kind='text',required=true){
 const l=el(p,'label',label)
 const i=el(l,kind==='area'?'textarea':'input')
 if(kind!=='area')i.type=kind
 else i.rows=3
 i.value=object[key]??'';i.required=required
 if(kind==='number'){i.min='0';i.step='any'}
 else i.maxLength=kind==='area'?2000:kind==='url'?2048:200
 i.oninput=()=>object[key]=kind==='number'?Number(i.value):i.value
 return i
}
function check(p,object,key,label,onchange){
 const l=el(p,'label'),i=el(l,'input')
 i.type='checkbox';i.checked=!!object[key];l.append(label)
 i.onchange=()=>{object[key]=i.checked;onchange?.()}
 return i
}
function choose(p,obj,key,label,options){
 const l=el(p,'label',label),i=el(l,'select')
 for(const [id,name] of options)i.add(new Option(name,id))
 i.value=obj[key]||'';i.onchange=()=>obj[key]=i.value
 return i
}
let uploads=[],saving=false
const fileKinds={image:'image/jpeg,image/png,image/webp',audio:'audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/ogg',video:'video/mp4,video/webm'}
function fileField(p,obj,key,label,folder,kind='image',optional=false){
 const outer=box(p,'media-field')
 el(outer,'h3',label)
 const row=box(outer,'asset')
 let pending=null,objectURL=''
 const redraw=()=>{
  row.replaceChildren()
  const src=objectURL||obj[key]
  if(src&&kind==='image')pic(row,src)
  else if(src){
   const tag=el(row,kind)
   tag.controls=true;tag.preload='metadata';tag.src=window.MEDIA_URLS?.[src]||src
   if(kind==='audio'&&pending)tag.onloadedmetadata=()=>{if(row.isConnected&&pending&&Number.isFinite(tag.duration)){obj.duration=tag.duration;const inp=fields.querySelector('[type=number]');if(inp)inp.value=tag.duration}}
  }
  const labelEl=el(row,'label',src?'Replace file':'Choose file','upload')
  const input=el(labelEl,'input');input.type='file';input.accept=fileKinds[kind];input.hidden=true
  labelEl.tabIndex=0;labelEl.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();input.click()}}
  input.onchange=()=>{
   const f=input.files[0]
   if(!f)return
   if(!fileKinds[kind].split(',').includes(f.type)||f.size>(kind==='image'?10000000:95000000)){
    fields.querySelector('.error').textContent='Check file type and size. Images up to 10 MB, audio and video up to 95 MB.'
    return
   }
    if(objectURL)URL.revokeObjectURL(objectURL)
    pending=f;objectURL=URL.createObjectURL(f);redraw()
  }
  if(optional&&src)button(row,'Remove',()=>{pending=null;objectURL='';obj[key]='';redraw()},'danger')
  el(row,'small',pending?.name||('ajshadowmusic / '+folder))
 }
 redraw()
 const item={present:()=>!!(pending||obj[key]),reset:()=>{pending=null;objectURL='';redraw()},
  save:async()=>{
   if(!pending)return
   if(demo)obj[key]=objectURL
   else{
    const file=await request('upload/'+folder,{file:pending})
    obj[key]=file.url
    if(kind==='audio'&&file.duration)obj.duration=file.duration
   }
   pending=null
  },check:()=>{if(!optional&&!item.present())throw Error('Choose a file for '+label+'.')}}
 uploads.push(item)
 return item
}
function edit(titleText,target,draw,apply){
 fields.replaceChildren();uploads=[]
 const obj=structuredClone(target),bar=box(fields,'bar')
 el(bar,'h2',titleText)
 button(bar,'Close',()=>dialog.close())
 const body=box(fields,'body')
 const validate=draw(body,obj)
 const error=el(fields,'p','','error'),bottom=box(fields,'actions')
 button(bottom,'Cancel',()=>dialog.close())
 const save=el(bottom,'button','Save to draft','primary')
 dialog.oncancel=e=>{if(saving)e.preventDefault()}
 fields.onsubmit=async e=>{
  e.preventDefault()
  if(saving)return
  try{
   error.textContent=''
   for(const item of uploads)item.check()
   if(typeof validate==='function')validate()
   saving=true;fields.inert=true;save.textContent='Saving...'
   for(const item of uploads)await item.save()
   apply(obj);changed();dialog.close();render()
  }catch(err){error.textContent=err.message}
  finally{saving=false;fields.inert=false;save.textContent='Save to draft'}
 }
 dialog.showModal()
}
function remove(list,item,after){
 if(!confirm('Remove '+(item.title||item.name)+' from the draft? Unused files will be deleted only after publication.'))return
 list.splice(list.indexOf(item),1);after?.();changed();render()
}
function swap(list,i,dir){
 const j=i+dir
 if(j<0||j>=list.length)return
 ;[list[i],list[j]]=[list[j],list[i]];changed();render()
}
function listRow(item,desc,image,list,onedit,after){
 const r=box(view,'row')
 if(image)pic(r,image)
 const details=box(r,'details')
 el(details,'h3',item.title||item.name);el(details,'small',desc)
 if('enabled' in item){
  const toggle=button(r,item.enabled?'Enabled':'Disabled',()=>{item.enabled=!item.enabled;changed();render()},item.enabled?'pill':'pill off')
  toggle.title='Toggle visibility';toggle.setAttribute('aria-pressed',item.enabled)
 }
 const a=box(r,'actions'),i=list.indexOf(item)
 if(list.length>1){
  const up=button(a,'\u2191',()=>swap(list,i,-1));up.disabled=i===0;up.ariaLabel='Move up'
  const down=button(a,'\u2193',()=>swap(list,i,1));down.disabled=i===list.length-1;down.ariaLabel='Move down'
 }
 button(a,'Edit',onedit)
 button(a,'Delete',()=>remove(list,item,after),'danger')
}
function heroPage(){
 const h=data.hero,top=title('Hero section','Set the first image and sounds visitors see.')
 button(top,'Edit identity',()=>edit('Edit identity',h,(p,o)=>{
  field(p,o,'name','Artist name');field(p,o,'role','Introduction')
  fileField(p,o,'image','Hero portrait','identity')
  fileField(p,o,'logo','Custom logo','identity','image',true)
 },o=>data.hero=o),'primary')
 const grid=box(view,'hero'),preview=box(grid,'preview')
 pic(preview,h.image);el(preview,'small',h.role);el(preview,'h2',h.name)
 const side=box(grid,'panel')
 el(side,'h2','Suggested sounds')
 el(side,'p','Select tracks in the order you want them to appear. Disabled songs stay hidden.','note')
 for(const song of data.songs){
  const row=el(side,'label',null,'suggestion')
  const cb=el(row,'input');cb.type='checkbox';cb.checked=h.suggestions.includes(song.id)
  pic(row,song.cover);const d=el(row,'span',song.title);el(d,'small',song.enabled?song.artist:'Disabled')
  if(cb.checked)el(row,'b',h.suggestions.indexOf(song.id)+1)
  cb.onchange=()=>{h.suggestions=cb.checked?[...h.suggestions,song.id]:h.suggestions.filter(id=>id!==song.id);changed();render()}
 }
 if(!data.songs.length)el(side,'p','Add a song in Songs first.')
 const info=box(view,'panel');el(info,'h3','Artist logo')
 if(h.logo){const logo=pic(info,h.logo);logo.style.cssText='max-width:160px;max-height:70px;background:#222;padding:10px'}
 else el(info,'small','Using the built-in AJ monogram.')
}
function upsert(list,item,obj){if(item)Object.assign(item,obj);else list.push(obj)}
const fresh=()=>({id:crypto.randomUUID()})
function albumsPage(){
 const list=data.albums
 function album(item){
  edit(item?'Edit album':'New album',item||{...fresh(),tracks:[]},(p,o)=>{
   field(p,o,'title','Album name')
   fileField(p,o,'background','Background or video poster','albums')
   fileField(p,o,'video','Background video','albums','video',true)
   field(p,o,'trailer','Trailer link','url',false)
  },o=>{upsert(list,item,o);selected=o.id;if(!data.activeAlbum)data.activeAlbum=o.id})
 }
 button(title('Upcoming','Only the featured album appears on the homepage.'),'+ New album',()=>album(),'primary')
 const strip=box(view,'cover')
 for(const a of list){
  const card=button(strip,'',()=>{selected=a.id;render()},a.id===selected?'active':'')
  pic(card,a.background);el(card,'strong',a.title);el(card,'small',(a.id===data.activeAlbum?'Featured':'Hidden')+' / '+a.tracks.length+' tracks')
 }
 const active=list.find(x=>x.id===selected)||list[0]
 if(!active)return el(view,'p','Create an album to add upcoming tracks.')
 const actions=box(view,'actions')
 if(active.id!==data.activeAlbum)button(actions,'Feature album',()=>{data.activeAlbum=active.id;changed();render()},'primary')
 button(actions,'Edit album',()=>album(active))
 button(actions,'Delete album',()=>remove(list,active,()=>{
  selected=list[0]?.id||''
  if(data.activeAlbum===active.id)data.activeAlbum=selected
 }),'danger')
 const tracks=active.tracks
 function track(item){
  edit(item?'Edit track':'Upcoming track',item||fresh(),(p,o)=>{
   field(p,o,'title','Title');field(p,o,'description','Description','area',false)
   fileField(p,o,'cover','Track cover','cover-art')
  },o=>upsert(tracks,item,o))
 }
 const bar=box(view,'bar');el(bar,'h2','Track list');button(bar,'+ Add track',()=>track())
 for(const t of tracks)listRow(t,t.description||'Unreleased',t.cover,tracks,()=>track(t))
 if(!tracks.length)el(view,'p','Add the first track. Playback stays locked until release.')
}
function songsPage(){
 const list=data.songs
 function song(item){
  edit(item?'Edit song':'New song',item||{...fresh(),enabled:true,artist:data.hero.name},(p,o)=>{
   const stream=field(p,o,'stream','Spotify, SoundCloud or other streaming URL','url',false)
   const fetchBtn=button(p,'Import details',async()=>{
    const err=fields.querySelector('.error')
    if(demo){err.textContent='Metadata import needs the backend. Enter the title manually to preview.';return}
    try{
     fetchBtn.disabled=true
     const info=await request('import',{body:{url:stream.value}})
     if(!dialog.open||!p.isConnected)return
     if(info.title)name.value=o.title=info.title
     if(info.artist)artist.value=o.artist=info.artist
     if(info.cover){o.cover=info.cover;art.reset()}
     err.textContent=info.title?'Metadata imported. Check the artist and cover.':'Link accepted. Add title and cover manually.'
    }catch(e){err.textContent=e.message}finally{fetchBtn.disabled=false}
   })
   el(p,'p','For direct playback, upload audio and leave the streaming URL empty.','note')
   const audio=fileField(p,o,'audio','Audio','songs','audio',true)
   const name=field(p,o,'title','Song title'),artist=field(p,o,'artist','Artist')
   choose(p,o,'category','Category',[['','Uncategorized'],...data.categories.map(c=>[c.id,c.name])])
   field(p,o,'duration','Duration in seconds (detected for uploads)','number',false)
   const art=fileField(p,o,'cover','Cover art','cover-art')
   const row=box(p,'fields')
   check(row,o,'enabled','Enabled');check(row,o,'popular','Popular');check(row,o,'demo','Demo')
   return ()=>{if(audio.present()===Boolean(o.stream))throw Error('Choose either an audio file or a streaming URL.')}
  },o=>upsert(list,item,o))
 }
 button(title('Songs','Manage the player, visibility and release order.'),'+ Add song',()=>song(),'primary')
 for(const s of list)listRow(s,[s.artist,data.categories.find(x=>x.id===s.category)?.name,s.popular?'Popular':'',s.audio?'Audio':'Stream'].filter(Boolean).join(' / '),s.cover,list,()=>song(s),()=>{data.hero.suggestions=data.hero.suggestions.filter(id=>id!==s.id)})
}
function categoriesPage(){
 const list=data.categories
 function category(item){
  edit(item?'Edit category':'New category',item||fresh(),(p,o)=>{
   field(p,o,'name','Category name')
   return ()=>{if(['all','popular',...list.filter(x=>x!==item).map(x=>x.name.toLowerCase())].includes(o.name.trim().toLowerCase())||!o.name.trim())throw Error('Choose a unique category name.')}
  },o=>upsert(list,item,o))
 }
 button(title('Categories','All and Popular are built in. Removing a category keeps its songs.'),'+ Add category',()=>category(),'primary')
 for(const cat of list){
  const assigned=data.songs.filter(x=>x.category===cat.id)
  listRow(cat,assigned.length+' songs',null,list,()=>category(cat),()=>assigned.forEach(s=>s.category=''))
 }
}
function experiencePage(){
 const list=data.experience
 function card(item){
  edit(item?'Edit card':'New card',item||{...fresh(),enabled:true},(p,o)=>{
   field(p,o,'title','Title or label name');field(p,o,'type','Type (label, collaboration, achievement)')
   fileField(p,o,'image','Card artwork','experience');fileField(p,o,'logo','Label logo','experience','image',true)
   check(p,o,'enabled','Show on homepage')
  },o=>upsert(list,item,o))
 }
 button(title('Experience','Show collaborations, labels and milestones.'),'+ Add card',()=>card(),'primary')
 check(view,data,'autoSwap','Rotate cards automatically',changed)
 for(const x of list){
  x.enabled??=true
  listRow(x,x.type,x.image,list,()=>card(x))
 }
}
function contactsPage(){
 title('Contacts',contacts.filter(x=>!x.read_at).length+' unread / '+contacts.length+' total')
 if(!contacts.length)el(view,'p','No messages yet.')
 for(const x of contacts){
  const card=box(view,'panel inquiry'+(x.read_at?'':' unread')),bar=box(card,'bar')
  el(bar,'h3',x.name);el(bar,'span',x.kind,'pill')
  el(card,'small',new Date(x.created_at).toLocaleString())
  el(card,'p',x.message)
  const actions=box(card,'bar')
  el(actions,'a',x.email).href='mailto:'+encodeURIComponent(x.email)
  if(!x.read_at)button(actions,'Mark as read',async()=>{
   try{if(!demo)await request('read',{body:{id:x.id}});x.read_at=true;refreshBadge();render()}
   catch(err){note(err.message)}
  })
 }
}
function render(){
 view.replaceChildren()
 for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.dataset.page===screen)
 $('#crumb').textContent='Portfolio / '+screen
 ;({'Hero section':heroPage,Upcoming:albumsPage,Songs:songsPage,Categories:categoriesPage,Experience:experiencePage,Contacts:contactsPage})[screen]()
}
