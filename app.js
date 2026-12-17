'use strict'
const $=q=>document.querySelector(q), all=q=>[...document.querySelectorAll(q)]
const api=window.API_BASE||''
function el(tag,parent,text,cls){
 const e=document.createElement(tag)
 if(cls)e.className=cls
 if(text!=null)e.textContent=text
 parent.append(e)
 return e
}
const mediaMap=new Map(Object.entries(window.MEDIA_URLS||{}))
function setArt(img,url){
 const remote=mediaMap.get(url)
 img.onerror=remote?()=>{img.onerror=null;img.src=url}:null
 img.src=remote||url
}
function art(parent,url,cls=''){
 const img=el('img',parent,null,cls)
 setArt(img,url);img.alt=''
 return img
}
const time=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0')
const icon=paused=>paused?'<svg viewBox="0 0 20 20"><path d="M5 2L18 10L5 18Z"/></svg>':'<svg viewBox="0 0 20 20"><path d="M4 3H8V17H4ZM12 3H16V17H12Z"/></svg>'
const audio=new Audio(),dock=$('#dock'),modal=$('dialog')
let current, catalog=[], filtered=[], queue=[]
function sync(){
 for(const row of all('[data-song]')){
  const active=row.dataset.song===current?.id
  const paused=!active||audio.paused
  const btn=row.querySelector('button')
  if(btn.dataset.paused!==String(paused)){
   btn.innerHTML=icon(paused);btn.dataset.paused=paused
   btn.ariaLabel=(paused?'Play ':'Pause ')+row.querySelector('strong').textContent
  }
  row.classList.toggle('playing',!paused)
  const seek=row.querySelector('input')
  if(seek){
   const pos=active?audio.currentTime:0
   if(active&&Number.isFinite(audio.duration))seek.max=audio.duration
   seek.value=pos
   seek.style.setProperty('--pos',100*pos/seek.max+'%')
   row.querySelector('time').textContent=time(pos)+' / '+time(+seek.max)
  }
 }
}
function select(song,list){
 if(current===song)return
 current=song;queue=list
 const remote=mediaMap.get(song.audio)
 audio.onerror=()=>{
  if(current!==song||!audio.error)return
  if(remote&&audio.src===remote){
   const pos=audio.currentTime
   audio.src=song.audio
   if(pos)audio.currentTime=pos
   audio.play().catch(()=>{})
  }else dock.querySelector('small').textContent='Audio unavailable'
 }
 audio.src=remote||song.audio
 dock.replaceChildren()
 row(dock,song,false,true);dock.hidden=false
 el('button',dock,'×','close').onclick=()=>{audio.pause();dock.hidden=true;current=null;audio.removeAttribute('src');audio.load();sync()}
}
async function play(song,list){
 if(song.stream&&!song.audio){
  audio.pause()
  const url=new URL(song.stream)
  if(url.protocol!=='https:')return
  let src
  if(url.hostname==='open.spotify.com'&&/^\/track\/[a-zA-Z0-9]+$/.test(url.pathname))src=url.origin+'/embed'+url.pathname
  if(['soundcloud.com','www.soundcloud.com'].includes(url.hostname))src='https://w.soundcloud.com/player/?url='+encodeURIComponent(url.href)
  if(!src)return window.open(url.href,'_blank','noopener')
  const frame=el('iframe',$('dialog div'))
  frame.title=song.title;frame.allow='autoplay; encrypted-media';frame.src=src
  modal.showModal();return
 }
 if(current===song&&!audio.paused)return audio.pause()
 select(song,list)
 try{await audio.play()}catch(e){
  if(current===song&&e.name!=='AbortError'&&!mediaMap.has(song.audio))dock.querySelector('small').textContent='Audio unavailable'
 }
}
$('dialog button').onclick=()=>modal.close()
modal.onclose=()=>$('dialog div').replaceChildren()
for(const ev of ['play','pause','timeupdate','loadedmetadata'])audio.addEventListener(ev,sync)
audio.onended=()=>{
 const next=queue[queue.indexOf(current)+1]
 if(next?.audio)play(next,queue)
 else {audio.currentTime=0;sync()}
}
function row(parent,s,compact=false,sticky=false){
 const r=el('article',parent,null,compact?'pick':'track')
 r.dataset.song=s.id
 art(r,s.cover)
 const meta=el('div',r)
 el('strong',meta,s.title);el('small',meta,s.artist+(s.demo?' · Demo':''))
 const btn=el('button',r,null,'play')
 btn.onclick=()=>play(s,compact?catalog:sticky?queue:filtered)
 if(!compact&&s.audio){
  const seek=el('input',r)
  Object.assign(seek,{type:'range',min:0,max:s.duration||1,step:0.01,value:0,ariaLabel:'Seek '+s.title})
  seek.oninput=()=>{
   const t=+seek.value
   if(s!==current)play(s,filtered)
   audio.currentTime=t;sync()
  }
 }
 el('time',r,s.audio?time(s.duration||0):'Stream')
}
function projects(data){
 catalog=data.songs.filter(s=>s.enabled&&(s.audio||s.stream))
 for(const id of data.hero.suggestions){
  const s=catalog.find(s=>s.id===id)
  if(s)row($('#picks'),s,true)
 }
 $('aside').hidden=!$('#picks').children.length
 const tabs=[{name:'All'},{name:'Popular',id:'popular'},...data.categories]
 for(const tab of tabs){
  const btn=el('button',$('#filters'),tab.name)
  btn.onclick=()=>{
   for(const b of all('#filters button'))b.setAttribute('aria-pressed',b===btn)
   filtered=catalog.filter(s=>!tab.id||(tab.id==='popular'?s.popular:s.category===tab.id))
   $('#tracks').replaceChildren()
   for(const s of filtered)row($('#tracks'),s)
   if(!filtered.length)el('p',$('#tracks'),'No tracks here yet.')
   sync()
  }
 }
 $('#filters button').click()
}
function upcoming(a){
 if(!a){
  $('#upcoming').hidden=true
  document.querySelector('nav a[href="#upcoming"]').hidden=true
  $('.scroll').hidden=true
  return
 }
 const section=$('#upcoming'),rail=$('#cards')
 const bg=el(a.video?'video':'img',section,null,'scene')
 if(a.video)Object.assign(bg,{muted:true,loop:true,playsInline:true,autoplay:!matchMedia('(prefers-reduced-motion:reduce)').matches,poster:a.background})
 if(a.video)bg.src=a.video
 else setArt(bg,a.background)
 bg.alt=''
 $('#album').textContent=a.title
 for(const t of a.tracks){
  const card=el('article',rail);card.dataset.id=t.id
  art(card,t.cover)
  let b=el('button',card,null,'play')
  b.disabled=true;b.ariaLabel='Unreleased';b.innerHTML=icon(true)
  el('h3',card,t.title);el('p',card,t.description)
 }
 const step=dir=>{
  let x=rail.scrollLeft+dir*(rail.firstChild?.offsetWidth+24)
  if(dir>0&&rail.scrollLeft+rail.clientWidth>=rail.scrollWidth-2)x=0
  else if(x< -2)x=rail.scrollWidth
  rail.scrollTo({left:x})
 }
 $('#upcoming .prev').onclick=()=>step(-1)
 $('#upcoming .next').onclick=()=>step(1)
 function fit(){for(const b of all('#upcoming .controls button'))b.hidden=rail.scrollWidth<=rail.clientWidth}
 new ResizeObserver(fit).observe(rail)
 if(/^https:\/\//.test(a.trailer))Object.assign(el('a',$('#trailer'),'Watch trailer ↗'),{href:a.trailer,target:'_blank',rel:'noopener'})
 else $('#trailer').textContent='Trailer coming soon'
}
function experience(data){
 const deck=$('#deck'),items=data.experience.filter(x=>x.enabled!==false)
 if(!items.length){$('#experience').hidden=true;return}
 let index=0,auto=data.autoSwap&&!matchMedia('(prefers-reduced-motion:reduce)').matches
 for(const x of items){
  const card=el('article',deck);card.dataset.id=x.id
  art(card,x.image,'scene');if(x.logo)art(card,x.logo,'badge')
  el('small',card,x.type);el('h3',card,x.title)
 }
 function move(dir){
  const n=items.length
  index=(index+dir+n)%n
  ;[...deck.children].forEach((card,i)=>{
   const dist=(i-index+n)%n
   card.className=!dist?'front':dist===1?'right':dist===n-1?'left':'away'
   card.ariaHidden=!!dist
  })
  $('#swap').textContent=auto?'Pause rotation':'Auto rotate'
 }
 $('#experience .controls').hidden=items.length<2
 $('#experience .prev').onclick=()=>move(-1)
 $('#experience .next').onclick=()=>move(1)
 $('#swap').onclick=()=>{auto=!auto;move(0)}
 let start
 deck.onpointerdown=e=>{start=e.clientX;deck.setPointerCapture(e.pointerId)}
 deck.onpointerup=e=>{if(Math.abs(e.clientX-start)>30)move(e.clientX<start?1:-1)}
 move(0)
 setInterval(()=>{if(auto&&!document.hidden&&!deck.matches(':hover'))move(1)},5500)
}
function nav(){
 const links=all('nav a').filter(a=>!a.hidden),pill=$('nav i')
 function update(){
  $('header').classList.toggle('shade',scrollY>45)
  let link=links.filter(a=>$(a.hash).getBoundingClientRect().top<innerHeight*.45).pop()||links[0]
  if(scrollY+innerHeight>=document.body.scrollHeight-3)link=links.at(-1)
  for(const a of links)a.toggleAttribute('aria-current',a===link)
  pill.style.width=link.offsetWidth+'px';pill.style.transform='translateX('+link.offsetLeft+'px)'
 }
 addEventListener('scroll',update,{passive:true});addEventListener('resize',update);update()
 const io=new IntersectionObserver(entries=>entries.forEach(e=>{if(e.isIntersecting){e.target.classList.add('in');io.unobserve(e.target)}}))
 all('.reveal').forEach(e=>io.observe(e))
}
$('form').onsubmit=async e=>{
 e.preventDefault()
 const form=e.currentTarget,button=form.querySelector('button'),status=$('output')
 if(draftPreview){status.textContent='Contact is disabled in preview.';return}
 button.disabled=true;status.textContent='Sending…'
 try{
  const res=await fetch(api+'/api/contact',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(Object.fromEntries(new FormData(form))),signal:AbortSignal.timeout(65000)})
  if(!res.ok)throw Error(res.status===429?'Please wait a few minutes before trying again.':res.status===400?'Check your name, email and message.':'Contact is offline. Your message was not sent.')
  const result=await res.json()
  if(!result.saved)throw Error()
  form.reset();status.textContent='Thanks! Your message was received.'
 }catch(err){status.textContent=err.constructor===Error&&err.message?err.message:'Could not confirm delivery. Your draft is still here.'}
 finally{button.disabled=false}
}
const draftPreview=window.parent!==window&&new URLSearchParams(location.search).has('studio-preview')
async function init(){
 let data=window.PREVIEW
 if(draftPreview){
  data=await new Promise(resolve=>{
   function receive(e){
    if(e.source!==parent||e.origin!==location.origin||!e.data?.draft)return
    removeEventListener('message',receive)
    resolve(e.data.draft)
   }
   addEventListener('message',receive)
   parent.postMessage('preview-ready',location.origin)
  })
 }
 if(!data&&(api||['127.0.0.1','localhost'].includes(location.hostname))){
  const loading=setTimeout(()=>{
   const msg=el(document.body,'div','Loading the latest releases...','studio-loading')
   msg.setAttribute('role','status')
   msg.style.cssText='position:fixed;inset:0;display:grid;place-items:center;background:#140907;z-index:100;color:white'
  },450)
  try{
   const r=await fetch(api+'/api/content',{cache:'no-store',signal:AbortSignal.timeout(60000)})
   if(r.ok){
    data=await r.json()
    try{localStorage.setItem('aj-public',JSON.stringify(data))}catch{}
   }
  }catch{}finally{clearTimeout(loading);$('.studio-loading')?.remove()}
  if(!data)try{data=JSON.parse(localStorage.getItem('aj-public'))}catch{}
 }
 data??=await (await fetch('content.json')).json()
 const h=data.hero
 document.title=h.name+' | '+h.role
 $('.logo').ariaLabel=h.name+' home'
 if(h.logo){
  $('.logo').replaceChildren()
  art($('.logo'),h.logo).style.cssText='display:block;max-width:78px;max-height:45px'
 }
 setArt($('#portrait'),h.image)
 $('#role').textContent=h.role
 $('h1').textContent=h.name
 $('footer span').textContent='© '+new Date().getFullYear()+' '+h.name
 projects(data);upcoming(data.albums.find(a=>a.id===data.activeAlbum));experience(data);nav()
 // Stable editing targets keyed by section and content ID.
 for(const e of all('section,header,footer'))e.dataset.element=e.id||e.localName
 function keys(root){
  for(const e of root.children){
   e.dataset.element=root.dataset.element+'/'+(e.dataset.song||e.dataset.id||e.id||e.localName+'-'+[...root.children].indexOf(e))
   keys(e)
  }
 }
 all('section,header,footer').forEach(keys)
 new MutationObserver(()=>keys($('#tracks'))).observe($('#tracks'),{childList:true})
}
init()
