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
const poster='data:image/webp;base64,'+readFileSync('public/data/opening.webp','base64')
const page=htmlFile.source
  .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+cssFile.source+'</style>')
  .replace(/<script [^>]*src=[^>]*><\/script>/,'')
  .replace('./data/opening.webp',poster)
if(!page.includes(poster))throw Error('Opening frame not embedded')
mkdirSync('dist',{recursive:true})
mkdirSync('web',{recursive:true})
function asset(id,data,suffix){
  const hash=createHash('sha256').update(data).digest('hex').slice(0,10)
  const file='./'+id+'-'+hash+suffix
  writeFileSync('web/'+file,data)
  console.log(file,Buffer.byteLength(data))
  return file
}
const run=asset('scene',js,'.js')
const first=asset('model',lite,'.bin')
const large=asset('detail',hd,'.bin')
const web=page.replace('</title>',()=>'</title>\n'+
  '<link rel="preload" href="'+first+'" as="fetch" crossorigin>\n'+
  '<link rel="modulepreload" href="'+run+'">\n'+
  '<script>window.assetsLite="'+first+'";window.assetsHD="'+large+'"</script>')
  .replace('</body>',()=>'<script type="module" src="'+run+'" onerror="const s=document.getElementById(\'status\');s.textContent=\'网络较慢，刷新可重新尝试进入互动模式。\';s.hidden=false"></script>\n</body>')
const offline=page.replace('</body>',()=>'<script>window.bianbianData='+JSON.stringify({
  lite:lite.toString('base64'),hd:hd.toString('base64')
})+'</script>\n<script type="module">'+js+'</script>\n</body>')
if(/<script [^>]*src=|<link [^>]*stylesheet/.test(offline))throw Error('Unbundled dependency')
writeFileSync('dist/index.html',offline)
writeFileSync('web/index.html',web)
console.log('Local',Buffer.byteLength(offline),'Web',Buffer.byteLength(web),'GZ',gzipSync(web).length,'JS GZ',gzipSync(js).length)
