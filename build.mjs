import {mkdirSync,copyFileSync,writeFileSync,readdirSync} from 'node:fs'
const api=process.env.PUBLIC_API_URL?.replace(/\/$/,'')||''
if(api && !/^https?:\/\/[a-z0-9.:-]+$/i.test(api))throw Error('Expected an API origin')
mkdirSync('dist/media',{recursive:true})
for(const name of ['index.html','app.js','style.css','content.json'])copyFileSync(name,'dist/'+name)
for(const name of readdirSync('.').filter(x=>/\.(jpg|webp|wav|mp3|mp4)$/i.test(x)))copyFileSync(name,'dist/media/'+name)
writeFileSync('dist/config.js','window.API_BASE='+JSON.stringify(api))
