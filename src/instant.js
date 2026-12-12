import {pocket} from './pocket.js'
const $=id=>document.getElementById(id)
const stage=$('stage'),tip=$('tip'),main=document.querySelector('main')
const lite=matchMedia('(pointer:coarse),(max-width:799px)').matches||
  navigator.maxTouchPoints>0||navigator.connection?.saveData||location.hash==='#lite'
const picture=$('picture'),first=picture.src
let frame,loading,spinning,angle=0,zoom=1,urls=[],seq=0
const fallback=tip.textContent
const canvas=$('pocket'),shine=$('shine')
let render,pitch=0,downY=0,y0=0,paused=false,disco=true,time=0
let raf=0,timer=0,previous=0,failed=false
function schedule(){
  clearTimeout(timer)
  if(!raf&&!main.hidden&&!document.hidden)raf=requestAnimationFrame(tick)
}
function tick(now){
  raf=0
  if(main.hidden||document.hidden)return
  const dt=Math.max(0,Math.min(.1,(now-previous)*.001));previous=now
  if(!paused)time+=dt
  if(spinning)angle+=dt*1.74
  if(render){
    render(-angle*Math.PI/12,pitch,zoom,time,disco,spinning||fingers.size>0)
    canvas.hidden=false
    stage.classList.add('rendered')
    canvas.dataset.angle=angle.toFixed(3)
  }else if(failed&&spinning)flip()
  // No idle loop while the lamps are off. Pointer moves always preempt timers.
  if(spinning)timer=setTimeout(schedule,render?20:95)
  else if(!paused&&disco&&render&&!fingers.size)timer=setTimeout(schedule,54)
}
function paint(){
  if(render)schedule()
  else if(failed)flip()
}
function lamps(v){
  disco=v
  shine.setAttribute('aria-pressed',String(v))
  shine.lastChild.textContent=v?'炫光':'白光'
  stage.classList.toggle('colorful',v)
  if(render)schedule()
}
shine.onclick=()=>lamps(!disco)
lamps(true)

function pause(v){
  paused=v
  if(render)schedule()
  stage.classList.toggle('still',v)
  $('playback').querySelector('use').setAttribute('href',v?'#play':'#pause')
  $('playback').setAttribute('aria-label',v?'播放动画':'暂停动画')
}
pause(matchMedia('(prefers-reduced-motion:reduce)').matches)
$('playback').onclick=()=>pause(!stage.classList.contains('still'))
async function angles(){
  if(urls.length)return
  if(loading)return loading
  const promise=async()=>{
    const response=await fetch(CONFIG.angles)
    if(!response.ok)throw Error('angle data')
    const bytes=await response.arrayBuffer()
    const offsets=new DataView(bytes,0,23*4)
    const result=[first]
    let start=23*4
    for(let i=0;i<23;i++){
      const size=offsets.getUint32(i*4,true)
      result.push(URL.createObjectURL(new Blob([bytes.slice(start,start+size)],{type:'image/webp'})))
      start+=size
    }
    urls=result
    tip.textContent=fallback
    paint()
  }
  loading=promise().catch(()=>{
    loading=null
    spin(false)
    tip.textContent='网络较慢，滑动可重试'
  })
  return loading
}
function flip(){
  const id=((Math.round(angle)%24)+24)%24
  if(!urls.length&&id){angles();return}
  const next=urls[id]||first
  const token=++seq
  if(picture.src===next)return
  const img=new Image()
  img.onload=()=>{if(token===seq)picture.src=next}
  img.src=next
}
function setZoom(v){
  zoom=Math.min(2.6,Math.max(.72,v))
  stage.style.setProperty('--zoom',zoom)
  if(render)schedule()
}
function spin(v){
  spinning=v
  $('spin').setAttribute('aria-pressed',String(v))
  if(render||v)schedule()
}
$('spin').onclick=()=>spin(!spinning)
$('resetView').onclick=()=>{spin(false);angle=0;pitch=0;setZoom(1);paint()}
const fingers=new Map()
let x,base,lastDist,lastZoom
const distance=()=>{
  const [a,b]=[...fingers.values()]
  return Math.hypot(a.x-b.x,a.y-b.y)
}
main.onpointerdown=e=>{
  if(e.target.closest('footer,button'))return
  main.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,e)
  spin(false)
  x=e.clientX;base=angle;downY=e.clientY;y0=pitch
  if(fingers.size===2){lastDist=Math.max(1,distance());lastZoom=zoom}
}
main.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return
  fingers.set(e.pointerId,e)
  if(fingers.size===2)setZoom(lastZoom*distance()/lastDist)
  else if(fingers.size===1){
    const next=base+(e.clientX-x)/Math.max(12,Math.min(innerWidth,innerHeight)*.055)
    pitch=Math.max(-.104,Math.min(1.11,y0+(e.clientY-downY)*.0032))
    angle=next
    paint()
  }
}
main.onpointercancel=main.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(fingers.size===1){
    const pt=[...fingers.values()][0];base=angle;x=pt.clientX;downY=pt.clientY;y0=pitch
  }
  paint()
}
main.onwheel=e=>setZoom(zoom*Math.exp(-.001*e.deltaY))
function leave(){
  frame?.remove()
  frame=null
  main.hidden=false;shine.hidden=false;init();paint()
  document.querySelector('footer').hidden=false
  tip.textContent=fallback
  $('live').disabled=false
}
function live(){
  if(frame)return
  spin(false)
  $('live').disabled=true
  tip.textContent='正在打开完整模式，仍可滑动旋转'
  frame=document.createElement('iframe')
  frame.title='炫光便便 3D'
  frame.allowFullscreen=true
  frame.srcdoc=CONFIG.live
  document.body.appendChild(frame)
}
window.enterViewer=()=>{
  frame.classList.add('active')
  main.hidden=true;clearTimeout(timer)
  performance.mark('interactive-3d')
}
window.exitViewer=leave
window.failViewer=()=>{
  leave()
  tip.textContent='实时 3D 未能启动，可继续滑动查看'
}
$('live').onclick=live
document.querySelector('footer').hidden=!lite
shine.hidden=!lite
window.miniLights=()=>disco
addEventListener('resize',paint)
document.addEventListener('visibilitychange',()=>{if(!document.hidden)paint()})
main.onlostpointercapture=e=>{if(fingers.has(e.pointerId))main.onpointerup(e)}
function init(){
  if(render||failed)return
  const image=new Image()
  image.onload=()=>{
    if(render)return
    try{
      render=pocket(canvas,{...CONFIG,image})
      canvas.hidden=false
      schedule()
    }catch(e){
      console.warn(e)
      failed=true;canvas.hidden=true
      angles()
    }
  }
  image.src=CONFIG.material
}
canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();render=null;canvas.hidden=true;stage.classList.remove('rendered')})
canvas.addEventListener('webglcontextrestored',init)
if(!lite)live()
else init()
