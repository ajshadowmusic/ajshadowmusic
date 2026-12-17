import {writeFileSync} from 'node:fs'
// Four original synthesised sketches. Only run to regenerate the bundled WAVs.
for (const [k,seconds] of [16,20,24,18].entries()) {
 const rate=22050, count=seconds*rate, out=Buffer.alloc(44+2*count)
 out.write("RIFF");out.writeUInt32LE(out.length-8,4);out.write("WAVEfmt ",8)
 ;[16,1,1,rate,rate*2,2,16].forEach((v,i)=>out.writeUIntLE(v,[16,20,22,24,28,32,34][i],[4,2,2,4,4,2,2][i]))
 out.write('data',36);out.writeUInt32LE(count*2,40)
 const s=x=>Math.sin(Math.PI*2*x), beat=seconds/32
 let seed=123
 for(let i=0;i<count;i++){
  const t=i/rate,b=t/beat,u=t%beat,bar=b%4
  const f=55*2**(([0,3,-2,5][k]+[0,-4,3,-2,0,-4,-2,3][Math.floor(b/4)])/12)
  const third=[0,4].includes(Math.floor(b/4))?1.1892:1.2599
  const env=Math.min(1,bar*4,(4-bar)*3)
  let y=env*(1-Math.exp(-u*13))*(.24*s(f*t)+.1*(s(4*f*t)+s(4.01*f*t)+s(4*third*f*t)+s(6*f*t)))
  const z=t%(beat/2), pitch=f*[8,12,8*third,16,12,8*third,6,12][(Math.floor(b*2)+k)%8]
  y+=.2*s(pitch*t+.17*s(pitch*2*t))*Math.exp(-z*10)*Math.min(1,z*220)
  if(k!==2){
   seed=seed*16807%2147483647
   y+=.5*s(48*u+2.6*(1-Math.exp(-u*39)))*Math.exp(-u*14)+
      (seed/2147483647-.5)*(.16*Math.exp(-z*65)+.32*Math.exp(-(t%(beat*2))*22))
  }
  if(i>rate*.375) y+=.21*out.readInt16LE(44+2*(i-Math.floor(rate*.375)))/32768
  out.writeInt16LE(29000*Math.tanh(y)*Math.min(1,t*20,(seconds-t)*2),44+2*i)
 }
 writeFileSync('public/media/'+k+'.wav',out)
}
