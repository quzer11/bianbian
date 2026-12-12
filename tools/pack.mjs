// Two distributions from the same entry point: a progressive site and a
// standalone HTML file. The first visible frame needs no external files.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { build } from 'vite'
const result=await build({
  base:'./',
  build:{write:false,copyPublicDir:false,modulePreload:false,
    cssCodeSplit:false,chunkSizeWarningLimit:900,rollupOptions:{output:{inlineDynamicImports:true}}}
})
const output=result.output
const htmlFile=output.find(f=>f.fileName.endsWith('.html'))
const cssFile=output.find(f=>f.fileName.endsWith('.css'))
const jsFile=output.find(f=>f.type==='chunk' && f.isEntry)
if(!htmlFile||!cssFile||!jsFile||output.length!==3)throw Error('Unexpected build layout')
const makePacket=full=>{
  const items=[
    ...[full?'coil':'quick',full?'light':'soft'].map(k=>readFileSync('public/data/'+k+'.bin')),
    ...['albedo','orm','height'].map(k=>readFileSync('public/maps/'+k+(full?'-full':'-small')+'.webp'))
  ]
  const header=Buffer.alloc(4*items.length)
  items.forEach((data,i)=>header.writeUInt32LE(data.length,4*i))
  return gzipSync(Buffer.concat([header,...items]),{level:9})
}
const lite=makePacket(false), hd=makePacket(true)
const notices=['three','three-mesh-bvh','fflate'].map(name=>readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n')
const js='/*!\n'+notices+'*/\n'+jsFile.code.replace(/<\/script/gi,'<\\/script')
const source=readFileSync('index.html','utf8')
const parts=source.match(/<body>([\s\S]*)<script type="module"/)[1]
const elements=parts.replace(/<div id="firstFrame"[\s\S]*?<\/div>/,'<div id="firstFrame"></div>')
const app='document.head.insertAdjacentHTML("beforeend",'+JSON.stringify('<style>'+cssFile.source+'</style>')+');document.body.innerHTML='+JSON.stringify(elements)+';\n'+js
mkdirSync('dist',{recursive:true})
mkdirSync('web',{recursive:true})
function asset(id,data,suffix){
  const hash=createHash('sha256').update(data).digest('hex').slice(0,10)
  const file='./'+id+'-'+hash+suffix
  writeFileSync('web/'+file,data)
  console.log(file,Buffer.byteLength(data))
  return file
}
const run=asset('scene',app,'.js')
const first=asset('model',lite,'.bin')
const large=asset('detail',hd,'.bin')

// Only the opening angle is embedded on the mobile landing page. Split the
// source atlas into frames to avoid a large 3960x3300 bitmap allocation.
import sharp from 'sharp'
import {build as bundle} from 'esbuild'
const atlas=readFileSync('public/data/turn.webp')
const frames=[]
const header=Buffer.alloc(23*4)
for(let i=1;i<24;i++){
  const data=await sharp(atlas).extract({left:i%6*660,top:Math.floor(i/6)*825,width:660,height:825})
    .webp({quality:55,effort:4}).toBuffer()
  header.writeUint32LE(data.length,(i-1)*4)
  frames.push(data)
}
const turn=Buffer.concat([header,...frames])
const turnsFile=asset('angles',turn,'.bin')
const poster=await sharp('public/data/opening.webp').resize(1000).webp({quality:62,effort:6}).toBuffer()
const marks=source.match(/<svg class="symbols"[^>]*>([\s\S]*?)<\/svg>/)[1]
const insects=source.match(/<div id="firstFrame"[^>]*>\s*<img[^>]*>([\s\S]*?)<\/div>/)[1]
const shell=readFileSync('src/instant.html','utf8')
  .replace('<!--SYMBOLS-->',marks.replace(/<symbol id="(?:tuning|dismiss|expand|shrink|shutter)"[^>]*>[\s\S]*?<\/symbol>/g,''))
  .replace('<!--FLIES-->',insects)
  .replace('POSTER','data:image/webp;base64,'+poster.toString('base64'))
  .replace(/\n +/g,'')
const script=(await bundle({entryPoints:['src/instant.js'],write:false,bundle:true,minify:true,format:'iife',target:'es2020'})).outputFiles[0].text
const channels=await Promise.all(['height','albedo'].map(k=>sharp('public/maps/'+k+'.jpg').resize(256,256).greyscale().raw().toBuffer()))
const material='data:image/webp;base64,'+(await sharp(Buffer.concat(channels),{raw:{width:256,height:512,channels:1}}).webp({quality:55,effort:6}).toBuffer()).toString('base64')
const mesh=gzipSync(readFileSync('public/data/micro.bin'),{level:9}).toString('base64')
const shadow=gzipSync(readFileSync('public/data/soft.bin'),{level:9}).toString('base64')

const start='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
const online=start+'<link rel="preload" href="'+first+'" as="fetch" crossorigin><script>window.miniHost=true;window.assetsLite="'+first+'";window.assetsHD="'+large+'"</script></head><body><script type="module" src="'+run+'" onerror="parent.failViewer()"></script></body></html>'
const local=start+'</head><body><script>window.miniHost=true;window.bianbianData='+JSON.stringify({lite:lite.toString('base64'),hd:hd.toString('base64')})+'</script><script type="module">'+app+'</script></body></html>'
function page(live,angles){
  const code='const CONFIG='+JSON.stringify({mesh,shadow,material,live,angles}).replace(/<\/script/gi,'<\\/script')+';'+script
  return shell.replace('/*START*/',()=>code)
}
const web=page(online,turnsFile)
const offline=page(local,'data:application/octet-stream;base64,'+turn.toString('base64'))
writeFileSync('dist/index.html',offline)
writeFileSync('web/index.html',web)
console.log('Local',Buffer.byteLength(offline),'Web',Buffer.byteLength(web),'GZ',gzipSync(web).length)
