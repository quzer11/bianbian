// Inline the full runtime, generated mesh, light cache and textures so the
// same artifact works from file://, an ordinary static server, or Pages.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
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
const data={}
for(const name of ['albedo','orm','height','poster']){
  const dir=name==='poster'?'data':'maps'
  data[name]='data:image/jpeg;base64,'+readFileSync('public/'+dir+'/'+name+'.jpg','base64')
}
for(const name of ['coil','light']) data[name]=readFileSync('public/data/'+name+'.bin','base64')
const notices=['three','three-mesh-bvh'].map(name=>readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n')
const js=jsFile.code.replace(/<\/script/gi,'<\\/script')
const page=htmlFile.source
  .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+cssFile.source+'</style>')
  .replace(/<script [^>]*src=[^>]*><\/script>/,'')
  .replace('</body>',()=>'<!--\n'+notices+'-->\n<script>window.bianbianData='+JSON.stringify(data)+'</script>\n<script type="module">'+js+'</script>\n</body>')
if(/<script [^>]*src=|<link [^>]*stylesheet/.test(page))throw Error('Unbundled dependency')
mkdirSync('dist',{recursive:true})
writeFileSync('dist/index.html',page)
console.log('dist/index.html',Math.ceil(Buffer.byteLength(page)/1024),'KiB')
