import { danceRig } from './lighting.js'
import disco from './glsl/disco.glsl?raw'
import relight from './glsl/relight.frag?raw'
import { createDust } from './dust.js'
import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { shaderStructs, shaderIntersectFunction } from 'three-mesh-bvh'
import { createWetMap } from './wet.js'
import { createFlies } from './flies.js'
import { loadModel, tracingMaps } from './model.js'
import surface from './glsl/surface.glsl?raw'
import coil from './glsl/coil.frag?raw'
import screen from './glsl/screen.glsl?raw'
import floor from './glsl/floor.frag?raw'
import mist from './glsl/mist.frag?raw'
import combine from './glsl/combine.frag?raw'

function noiseVolume(){
  let seed=537
  const samples=Uint8Array.from({length:64**3},()=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0
    return seed>>>24
  })
  const t=new T.Data3DTexture(samples,64,64,64)
  t.format=T.RedFormat
  t.minFilter=t.magFilter=T.LinearFilter
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping
  t.needsUpdate=true
  return t
}
function buffer(depth=true,count=1){
  return new T.WebGLRenderTarget(1,1,{
    count,depthBuffer:depth,
    depthTexture:depth?new T.DepthTexture(1,1):null,
    colorSpace:depth?T.SRGBColorSpace:T.NoColorSpace
  })
}
const coilVertex=`
attribute vec2 lightData;
varying vec3 world,norm;
varying vec2 painted;
void main(){
  world=position;norm=normal;painted=lightData;
  gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
}`
const quadVertex=`
varying vec2 coord;
void main(){
  coord=uv;
  gl_Position=vec4(position.xy,0.,1.);
}`
export async function setup(canvas){
  const renderer=new T.WebGLRenderer({canvas,powerPreference:'default',alpha:false})
  renderer.setClearColor(0x291205)
  renderer.autoClear=false
  renderer.debug.onShaderError=(gl,program,vert,frag)=>{
    throw Error([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vert),gl.getShaderInfoLog(frag)].join('\n'))
  }
  const lite=await loadModel()
  const {g,attr,...maps}=lite
  let active=lite, hd=false, trace=false, revision=0
  const modest=matchMedia('(pointer: coarse)').matches || navigator.hardwareConcurrency<=4
  let budget=modest?720000:1280000
  const scene=new T.Scene(),moving=new T.Scene()
  const camera=new T.PerspectiveCamera(28,1,.08,55)
  camera.position.set(3.5,2.72,7.7)
  const controls=new OrbitControls(camera,canvas)
  controls.target.set(0,.99,0)
  controls.enablePan=false
  controls.minDistance=3.35
  controls.maxDistance=14
  controls.minPolarAngle=.055
  controls.maxPolarAngle=Math.PI/2+.035
  controls.rotateSpeed=.63
  controls.zoomSpeed=.72
  controls.autoRotateSpeed=.84
  controls.enableDamping=true
  controls.dampingFactor=.094
  controls.update()
  controls.saveState()
  let dirty=true, playing=!matchMedia('(prefers-reduced-motion: reduce)').matches
  let needsFrame=true, time=0, last=0, next=0, lastFog=-1, settleAt=0
  const vp=new T.Matrix4(), inv=new T.Matrix4()
  const rig=danceRig()
  const inputs={...rig.uniforms,...maps,wetTex:createWetMap(),eddies:noiseVolume(),samples:24,useRT:0,useSSR:1,hasWater:1,
    now:0,odour:1,keyPower:1,worldToClip:vp,clipToWorld:inv,eye:camera.position}
  const u=Object.fromEntries(Object.entries(inputs).map(([k,value])=>[k,{value}]))
  const casts='#define BVH_STACK_DEPTH 36\n#ifdef TRACE_RAYS\n'+shaderStructs+shaderIntersectFunction+'\n#endif\n'+surface
  const mainMaterial=new T.ShaderMaterial({uniforms:u,vertexShader:coilVertex,fragmentShader:casts+coil})
  const subject=new T.Mesh(g,mainMaterial)
  scene.add(subject)
  moving.add(createDust(u))
  const flies=createFlies(moving)
  const key=new T.SpotLight(0xfff6ea,105,12,.58,.48)
  key.position.set(-.35,5.2,.53)
  const hair=new T.DirectionalLight(0xf1f7ff,1.58)
  hair.position.set(2,3,-4)
  const fill=new T.DirectionalLight(0xfffaf4,1.4)
  fill.position.set(-2,3,3)
  moving.add(new T.HemisphereLight(0xffffff,0xe3dbd2,1.9),key,hair,fill)

  // Static light transport is cached between camera changes. Wings, trajectories
  // and moving volumes still update against the same depth every frame.
  const beauty=buffer(true,2), studio=buffer(), live=buffer(), vapor=buffer(false)
  // Retain bump-mapped normals for animated lighting, without an extra draw.
  beauty.textures[1].colorSpace=T.NoColorSpace
  u.normalsTex={value:beauty.textures[1]}
  const ortho=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const quad=new T.Mesh(new T.PlaneGeometry(2,2))
  quad.frustumCulled=false
  function pass(input,fragmentShader,output){
    const uniforms={...u,colorTex:{value:input.texture},depthTex:{value:input.depthTexture},vapor:{value:vapor.texture}}
    const material=new T.ShaderMaterial({vertexShader:quadVertex,fragmentShader,uniforms,
      depthWrite:!!output?.depthTexture,depthTest:!!output?.depthTexture,depthFunc:T.AlwaysDepth})
    const run=()=>{
      quad.material=material
      renderer.setRenderTarget(output)
      renderer.render(quad,ortho)
    }
    run.material=material
    return run
  }
  const reflect=pass(beauty,casts+screen+floor,studio)
  const background=pass(studio,screen+disco+relight,live)
  const fog=pass(studio,screen+disco+mist,vapor)
  const composite=pass(live,combine,null)
  let panelOpen=false
  function framing(){
    const w=innerWidth,h=innerHeight
    if(panelOpen){
      const side=w>=800||(w>=620&&h<=540)
      if(side){
        const shift=Math.min(158,Math.max(0,352+h*.38-w*.5))
        camera.setViewOffset(w,h,shift,0,w,h)
      }else{
        const shift=Math.min(h*.23,Math.max(76,418+(Math.min(h,w/.908)*.36)-h*.5))
        camera.setViewOffset(w,h,0,shift,w,h)
      }
    }else camera.clearViewOffset()
    dirty=true
  }
  function resize(){
    const w=Math.max(1,innerWidth),h=Math.max(1,innerHeight)
    const scale=hd?Math.min(Math.max(devicePixelRatio,1.25),2,Math.sqrt(2400000/(w*h)))
      :Math.min(devicePixelRatio,1.5,Math.sqrt(budget/(w*h)))
    const width=Math.round(w*scale),height=Math.round(h*scale)
    renderer.setSize(width,height,false)
    camera.aspect=w/h
    camera.fov=2*Math.atan(Math.tan(15*Math.PI/180)*Math.max(1,.908/camera.aspect))*180/Math.PI
    framing()
    for(const target of [beauty,studio,live])target.setSize(width,height)
    const gasScale=hd?Math.min(.5,Math.sqrt(240000/(width*height)))
      :Math.min(.32,Math.sqrt(Math.min(66000,budget*.065)/(width*height)))
    vapor.setSize(Math.round(width*gasScale),Math.round(height*gasScale))
    dirty=true
  }
  resize()
  addEventListener('resize',resize)
  let dragging=false
  controls.addEventListener('start',()=>{dragging=true;next=0})
  controls.addEventListener('end',()=>{dragging=false;next=0})
  controls.addEventListener('change',()=>{
    dirty=true
    if(trace)settleAt=performance.now()+130
  })
  function configure(){
    if(trace)tracingMaps(active)
    for(const key of Object.keys(maps))u[key].value=active[key]
    for(const material of [mainMaterial,reflect.material]){
      if(!!material.defines.TRACE_RAYS!==trace){
        if(trace)material.defines.TRACE_RAYS=1
        else delete material.defines.TRACE_RAYS
        material.needsUpdate=true
      }
    }
    u.samples.value=hd?50:24
    subject.geometry=active.g
    canvas.dataset.detail=hd?'4k':'lite'
    canvas.dataset.trace=String(trace)
    dirty=true
  }
  configure()
  async function quality(enable){
    const version=++revision
    if(enable===hd)return
    const target=enable?await loadModel(true):lite
    if(version!==revision){
      if(target!==lite)for(const asset of Object.values(target))asset?.dispose?.()
      return
    }
    const previous=active
    hd=enable
    trace=enable
    active=target
    configure()
    resize()
    if(previous!==lite)for(const asset of Object.values(previous))asset?.dispose?.()
  }
  function draw(){
    const refresh=dirty
    if(dirty){
      camera.updateMatrixWorld()
      vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      inv.copy(vp).invert()
      // Trace once after the camera settles, then reuse the light transport.
      u.useRT.value=trace&&!settleAt?1:0
      renderer.setRenderTarget(beauty)
      renderer.clear()
      renderer.render(scene,camera)
      reflect()
      dirty=false
    }
    if(u.disco.value){
      rig.update(time,camera.aspect)
      const [left,right,overhead]=rig.uniforms.colors
      key.color.set(0xfff6ea).lerp(overhead,.32)
      fill.color.set(0xfffaf4).lerp(left,.52)
      hair.color.set(0xf1f7ff).lerp(right,.52)
    }
    background()
    renderer.render(moving,camera)
    if(refresh||needsFrame||time-lastFog>=(hd?.032:.062)){
      fog()
      lastFog=time
    }
    composite()
    needsFrame=false
  }
  let slow=0
  function animate(ts){
    if(document.hidden || (ts<next-2&&!needsFrame))return
    const step=hd||dragging?1000/60:1000/30
    const elapsed=ts-last
    const dt=Math.min(.09,Math.max(0,elapsed*.001))
    if(!hd&&playing&&elapsed>44&&elapsed<500)slow++
    else slow=Math.max(0,slow-1)
    if(slow>=10 && budget>360000){
      budget=Math.max(360000,Math.round(budget*.64))
      resize()
      slow=0
    }
    next=ts+step-Math.max(0,Math.min(step*.5,ts-next))
    last=ts
    controls.update(dt)
    if(settleAt&&ts>=settleAt){settleAt=0;dirty=true}
    if(playing){
      time+=dt
      u.now.value=time
      if(flies.group.visible)flies.update(time,dt)
    }
    if(dirty||playing||needsFrame)draw()
  }
  draw()
  renderer.setAnimationLoop(animate)
  document.addEventListener('visibilitychange',()=>{
    last=performance.now()
    next=0
    renderer.setAnimationLoop(document.hidden?null:animate)
  })
  return {
    controls,quality,
    panel(open){panelOpen=open;framing()},
    get playing(){return playing},
    set playing(v){playing=v;needsFrame=true},
    set(k,v){
      if(k==='useRT'){trace=!!v;configure();return}
      if(k==='flies')flies.group.visible=!!v
      else u[k].value=+v
      if(k==='keyPower')key.intensity=105*v
      if(k==='disco'&&!v){
        key.color.set(0xfff6ea)
        fill.color.set(0xfffaf4)
        hair.color.set(0xf1f7ff)
      }
      if(k!=='flies'&&k!=='odour'&&k!=='disco')dirty=true
      needsFrame=true
    },
    capture(){
      draw()
      canvas.toBlob(blob=>{
        if(!blob)return
        const link=document.createElement('a')
        link.href=URL.createObjectURL(blob)
        link.download='bianbian.png'
        link.click()
        setTimeout(()=>URL.revokeObjectURL(link.href),2000)
      },'image/png')
    }
  }
}
