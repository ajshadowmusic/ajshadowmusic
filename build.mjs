import {mkdirSync,copyFileSync,writeFileSync,readdirSync,readFileSync} from 'node:fs'
const media=JSON.parse(readFileSync('cloudinary.json','utf8'))
for(const remote of Object.values(media)){
 if(!/^https:\/\/res\.cloudinary\.com\/[\w-]+\/(image|video)\/upload\/[\w./-]+$/.test(remote))throw Error('Invalid media URL')
}
const api=process.env.PUBLIC_API_URL?.replace(/\/$/,'')||''
if(api && !/^https?:\/\/[a-z0-9.:-]+$/i.test(api))throw Error('Expected an API origin')
mkdirSync('dist/media',{recursive:true})
for(const name of ['app.js','style.css','content.json','admin.html','admin.js','admin.css'])copyFileSync(name,'dist/'+name)
writeFileSync('dist/index.html',readFileSync('index.html','utf8').replace('media/hero.jpg',media['media/hero.jpg']||'media/hero.jpg'))
for(const name of readdirSync('.').filter(x=>/\.(jpg|webp|wav|mp3|mp4)$/i.test(x)))copyFileSync(name,'dist/media/'+name)
writeFileSync('dist/config.js','window.API_BASE='+JSON.stringify(api)+';\nwindow.MEDIA_URLS='+JSON.stringify(media))
