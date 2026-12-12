// The mobile default is a 24-angle turntable. No canvas or animation loop.
// A new angle only decodes one small frame on demand.
const $=id=>document.getElementById(id)
const stage=$('stage'),tip=$('tip'),main=document.querySelector('main')
const lite=matchMedia('(pointer:coarse),(max-width:799px)').matches||
  navigator.maxTouchPoints>0||navigator.connection?.saveData||location.hash==='#lite'
const picture=$('picture'),first=picture.src
let frame,loading,spinning,turns,angle=0,zoom=1,urls=[],seq=0
const fallback=tip.textContent
function pause(v){
  stage.classList.toggle('still',v)
  $('playback').querySelector('use').setAttribute('href',v?'#play':'#pause')
  $('playback').setAttribute('aria-label',v?'播放飞虫':'暂停飞虫')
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
function paint(){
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
}
function spin(v){
  clearInterval(turns)
  spinning=v
  $('spin').setAttribute('aria-pressed',String(v))
  if(v){
    angles()
    turns=setInterval(()=>{
      if(!document.hidden&&!main.hidden&&urls.length){angle++;paint()}
    },170)
  }
}
$('spin').onclick=()=>spin(!spinning)
$('resetView').onclick=()=>{spin(false);angle=0;setZoom(1);paint()}
const fingers=new Map()
let x,base,lastDist,lastZoom
const distance=()=>{
  const [a,b]=[...fingers.values()]
  return Math.hypot(a.x-b.x,a.y-b.y)
}
main.onpointerdown=e=>{
  if(e.target.closest('footer'))return
  main.setPointerCapture(e.pointerId)
  fingers.set(e.pointerId,e)
  spin(false)
  x=e.clientX;base=angle
  if(fingers.size===2){lastDist=Math.max(1,distance());lastZoom=zoom}
}
main.onpointermove=e=>{
  if(!fingers.has(e.pointerId))return
  fingers.set(e.pointerId,e)
  if(fingers.size===2)setZoom(lastZoom*distance()/lastDist)
  else if(fingers.size===1){
    const next=base+(e.clientX-x)/Math.max(12,Math.min(innerWidth,innerHeight)*.055)
    const changed=Math.round(next)!==Math.round(angle)
    angle=next
    if(changed)paint()
  }
}
main.onpointercancel=main.onpointerup=e=>{
  fingers.delete(e.pointerId)
  if(fingers.size===1){base=angle;x=[...fingers.values()][0].clientX}
}
main.onwheel=e=>setZoom(zoom*Math.exp(-.001*e.deltaY))
function leave(){
  frame?.remove()
  frame=null
  main.hidden=false
  document.querySelector('footer').hidden=false
  tip.textContent=fallback
  $('live').disabled=false
}
function live(){
  if(frame)return
  spin(false)
  $('live').disabled=true
  tip.textContent='正在打开实时 3D，仍可滑动旋转'
  frame=document.createElement('iframe')
  frame.title='bianbian 3D'
  frame.allowFullscreen=true
  frame.srcdoc=CONFIG.live
  document.body.appendChild(frame)
}
window.enterViewer=()=>{
  frame.classList.add('active')
  main.hidden=true
  performance.mark('interactive-3d')
}
window.exitViewer=leave
window.failViewer=()=>{
  leave()
  tip.textContent='实时 3D 未能启动，可继续滑动查看'
}
$('live').onclick=live
document.querySelector('footer').hidden=!lite
if(!lite)live()
