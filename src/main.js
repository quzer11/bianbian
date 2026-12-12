import {setup} from './engine.js'

const byId=id=>document.getElementById(id)
const viewer=byId('viewer')
function icon(button,icon,label){
  button.setAttribute('aria-label',label)
  button.querySelector('use').setAttribute('href','#'+icon)
}
function bind(engine){
  const {controls}=engine
  const panel=byId('panel'),tune=byId('settings'),turn=byId('turn')
  const toggle=open=>{
    if(open===!panel.hidden)return
    engine.panel(open)
    tune.setAttribute('aria-expanded',String(open))
    panel.hidden=!open
  }
  tune.onclick=()=>toggle(panel.hidden)
  byId('close').onclick=()=>{toggle(false);tune.focus()}
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.dock'))toggle(false)
  })
  function play(state){
    engine.playing=state
    icon(byId('animate'),state?'pause':'play',state?'暂停动画':'播放动画')
  }
  play(engine.playing)
  byId('animate').onclick=()=>play(!engine.playing)
  function spin(state){
    controls.autoRotate=state
    turn.setAttribute('aria-pressed',String(state))
    turn.setAttribute('aria-label',state?'停止环绕':'自动环绕')
  }
  turn.onclick=()=>spin(!controls.autoRotate)
  byId('reset').onclick=()=>{
    spin(false)
    controls.enableDamping=false
    controls.update()
    controls.reset()
    controls.enableDamping=true
  }
  controls.addEventListener('start',()=>{
    spin(false)
    document.querySelector('.hint').classList.add('used')
  })
  byId('capture').onclick=()=>engine.capture()
  for(const input of panel.querySelectorAll('input')){
    const slider=input.type==='range'
    const refresh=()=>{
      if(slider){
        input.style.setProperty('--percent',(+input.value*100/+input.max)+'%')
        input.nextElementSibling.value=Math.round(input.value*100)+'%'
      }
      if(input.dataset.key==='hasWater'){
        panel.querySelector('[data-key="useSSR"]').disabled=!input.checked
      }
    }
    input.oninput=async()=>{
      refresh()
      if(input.dataset.key==='hd'){
        const info=byId('modeInfo'), requested=input.checked
        info.textContent=requested?'4K 准备中':'4K'
        try{
          await engine.quality(requested)
          if(input.checked!==requested)return
          info.textContent='4K'
          panel.querySelector('[data-key="useRT"]').checked=viewer.dataset.trace==='true'
        }catch(error){
          console.warn(error)
          input.checked=false
          info.textContent='暂时不可用'
        }
      }else engine.set(input.dataset.key,slider?input.value:input.checked)
    }
    refresh()
  }
  const full=byId('fullscreen')
  if(!document.fullscreenEnabled)full.hidden=true
  full.onclick=async()=>{
    if(document.fullscreenElement)await document.exitFullscreen()
    else await document.documentElement.requestFullscreen()
  }
  document.addEventListener('fullscreenchange',()=>{
    const isFull=!!document.fullscreenElement
    icon(full,isFull?'shrink':'expand',isFull?'退出全屏':'全屏')
  })
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!panel.hidden){toggle(false);tune.focus()}
    if(e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.matches('input,button'))return
    if(e.code==='Space'){play(!engine.playing);e.preventDefault()}
    if(e.code==='KeyR')byId('reset').click()
    if(e.code==='KeyF'&&!full.hidden)full.click()
  })
}
const statusText=byId('status')
async function start(){
  try{
    const engine=await setup(viewer)
    bind(engine)
    if(window.miniHost&&window.parent.miniLights){
      const on=window.parent.miniLights()
      document.querySelector('[data-key="disco"]').checked=on
      engine.set('disco',on)
    }
    if(window.miniHost){
      const back=document.createElement('button')
      back.textContent='‹ 轻量模式'
      back.style.cssText='width:auto;padding:0 12px;background:#fff;border:1px solid #0001;pointer-events:auto;font-size:13px'
      back.onclick=()=>window.parent.exitViewer()
      document.querySelector('h1').replaceWith(back)
    }
    requestAnimationFrame(()=>{
      document.body.classList.add('ready')
      performance.mark('interactive-3d')
      if(window.miniHost)window.parent.enterViewer()
      setTimeout(()=>{byId('firstFrame').hidden=true},300)
    })
  }catch(err){
    console.error(err)
    if(window.miniHost){window.parent.failViewer();return}
    statusText.hidden=false
    statusText.textContent=viewer.getContext('webgl2')
      ?'暂时无法进入互动模式，请刷新页面重试。'
      :'当前为预览模式。开启 WebGL 2 和硬件加速后可旋转查看。'
  }
}
viewer.addEventListener('webglcontextlost',event=>{
  event.preventDefault()
  byId('firstFrame').hidden=false
  document.body.classList.remove('ready')
})
viewer.addEventListener('webglcontextrestored',()=>location.reload())
start()
