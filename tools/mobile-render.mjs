// From the source checkout run: node tools/mobile-render.mjs
// Requires Chrome, playwright-core, Vite, sharp, and generated source assets.
// The optional arguments are the output atlas path and project directory.
import { chromium } from 'playwright-core'
import sharp from 'sharp'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import { writeFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
const root=resolve(process.argv[3]||'.')
const out=resolve(process.argv[2]||'public/data/turn.webp')
const require=createRequire(resolve(root,'package.json'))
const {createServer}=await import(require.resolve('vite'))
const cacheDir=await mkdtemp(resolve(tmpdir(),'bianbian-render-'))
const server=await createServer({root,cacheDir,configFile:false,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}})
await server.listen()
const browser=await chromium.launch({channel:'chrome',headless:true,args:['--ignore-gpu-blocklist','--enable-webgl']})
try {
  const page=await browser.newPage({viewport:{width:1088,height:1360},reducedMotion:'reduce'})
  page.on('pageerror',err=>console.error(err))
  page.on('console',m=>{if(m.type()==='error')console.warn(m.text().slice(0,1024))})
  await page.route('**/src/engine.js*',async route=>{
    const response=await route.fetch()
    const body=(await response.text())
      .replace('Math.max(1,.908/camera.aspect)','2.2')
      .replace('const flies=createFlies(moving)','const flies=createFlies(moving);flies.group.visible=false;')
      .replace('renderer.setAnimationLoop(animate)',`
        window.frameAt=(index)=>{
          const theta=-index*Math.PI/12
          const c=Math.cos(theta),s=Math.sin(theta)
          camera.position.set(3.5*c+7.7*s,2.72,7.7*c-3.5*s)
          controls.update()
          settleAt=0;dirty=true;needsFrame=true;draw()
          return canvas.toDataURL('image/png').split(',')[1]
        }
        await quality(true)
        window.atlasReady=true
      `)
    await route.fulfill({response,body})
  })
  await page.goto('http://127.0.0.1:'+server.httpServer.address().port+'/')
  await page.waitForFunction(()=>window.atlasReady)
  const w=660, h=825, frames=[]
  for(let index=0;index<24;index++){
    const encoded=await page.evaluate(i=>window.frameAt(i),index)
    const input=await sharp(Buffer.from(encoded,'base64')).resize(w,h).removeAlpha().png().toBuffer()
    frames.push({input,left:index%6*w,top:Math.floor(index/6)*h})
  }
  const atlas=await sharp({create:{width:6*w,height:4*h,channels:3,background:'#fff'}})
    .composite(frames).removeAlpha().raw().toBuffer({resolveWithObject:true})
  const {width,height,channels}=atlas.info
  for(const quality of [66,55,44,36,28,20]){
    const buffer=await sharp(atlas.data,{raw:{width,height,channels}}).webp({quality,effort:5}).toBuffer()
    console.log({quality,size:buffer.length,width,height})
    if(buffer.length<=220*1024||quality===20){
      await writeFile(out,buffer)
      break
    }
  }
} finally{
  await browser.close()
  await server.close()
  await rm(cacheDir,{recursive:true,force:true})
}
