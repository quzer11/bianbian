import * as T from 'three'
import { MeshBVH, MeshBVHUniformStruct, FloatVertexAttributeTexture } from 'three-mesh-bvh'

import {gunzipSync} from 'fflate'

// One compressed packet per detail level. Network requests for the interactive
// packet start in parallel with Three.js, before the application executes.
async function packet(full){
  const encoded=window.bianbianData?.[full?'hd':'lite']
  let bytes
  if(encoded){
    const raw=atob(encoded)
    bytes=new Uint8Array(raw.length)
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i)
  }else{
    const url=full?window.assetsHD:window.assetsLite
    if(!url)return null
    const res=await fetch(url,{priority:full?'low':'high'})
    if(!res.ok)throw Error('资源不可用 '+res.status)
    bytes=new Uint8Array(await res.arrayBuffer())
  }
  const raw=gunzipSync(bytes)
  const sizes=new DataView(raw.buffer,raw.byteOffset,20)
  let offset=20
  return Array.from({length:5},(_,i)=>{
    const start=offset
    offset+=sizes.getUint32(4*i,true)
    return raw.slice(start,offset).buffer
  })
}
async function image(src,color){
  const url=typeof src==='string'?src:URL.createObjectURL(new Blob([src],{type:'image/webp'}))
  try{
    const t=await new T.TextureLoader().loadAsync(url)
    t.wrapS=t.wrapT=T.RepeatWrapping
    if(color)t.colorSpace=T.SRGBColorSpace
    return t
  }finally{
    if(typeof src!=='string')URL.revokeObjectURL(url)
  }
}
function geometryFrom(bytes,height) {
  const count=new Uint32Array(bytes,0,1)[0]
  const v=new Int16Array(bytes,4,count*7), deltas=new Int16Array(bytes,4+14*count)
  const p=new Float32Array(3*count), n=new Float32Array(3*count)
  const lit=new Float32Array(2*count), attr=new Float32Array(count*4)
  // Use the low frequencies for actual geometry. Higher octaves are resolved per pixel.
  const c=document.createElement('canvas')
  c.width=c.height=256
  const ctx=c.getContext('2d')
  ctx.imageSmoothingQuality='high'
  ctx.drawImage(height.image,0,0,256,256)
  const buffer=ctx.getImageData(0,0,256,256).data
  function sample(x,y) {
    const i=Math.floor(x*256/1.7)&255, j=Math.floor(-y*256/1.7)&255
    return buffer[(j*256+i)*4]/255
  }
  for(let i=0;i<count;i++){
    const j=7*i
    const x=v[j]/12000,y=v[j+1]/12000,z=v[j+2]/12000
    const a=v[j+3]/32767,b=v[j+4]/32767,d=v[j+5]/32767
    const wx=a**4, wy=b**4, wz=d**4
    const h=(sample(z,y)*wx+sample(x,z)*wy+sample(x,y)*wz)/(wx+wy+wz||1)
    const offset=(h-.5)*.043
    p.set([x+a*offset,y+b*offset,z+d*offset],3*i)
    n.set([a,b,d],3*i)
    lit[2*i]=(v[j+6]&255)/255
    lit[2*i+1]=((v[j+6]>>8)&255)/255
    attr.set([a,b,d,lit[2*i]],4*i)
  }
  let last=0
  const indices=Uint32Array.from(deltas,d=>last+=d)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(p,3))
  g.setAttribute('normal',new T.BufferAttribute(n,3))
  g.setAttribute('lightData',new T.BufferAttribute(lit,2))
  g.setIndex(new T.BufferAttribute(indices,1))
  return {g,attr}
}
export function tracingMaps(model){
  if(model.tree)return
  const {g,attr}=model
  const tree=new MeshBVHUniformStruct()
  tree.updateFrom(new MeshBVH(g,{maxLeafTris:6,maxDepth:30}))
  const vertexLight=new FloatVertexAttributeTexture()
  vertexLight.updateFrom(new T.BufferAttribute(attr,4))
  Object.assign(model,{tree,vertexLight})
}

// Keep the height map as one channel on the GPU. Decode in rows so the
// temporary canvas is much smaller than an extra full-size RGBA copy.
function asSingleChannel(texture) {
  const {width,height}=texture.image
  const c=document.createElement('canvas')
  c.width=width
  c.height=128
  const ctx=c.getContext('2d',{willReadFrequently:true})
  const red=new Uint8Array(width*height)
  for(let y=0;y<height;y+=128){
    ctx.drawImage(texture.image,0,-y)
    const data=ctx.getImageData(0,0,width,128).data
    for(let i=0;i<data.length;i+=4)red[y*width+(i>>2)]=data[i]
  }
  const h=new T.DataTexture(red,width,height,T.RedFormat)
  h.flipY=true
  h.wrapS=h.wrapT=T.RepeatWrapping
  h.generateMipmaps=true
  h.minFilter=T.LinearMipmapLinearFilter
  h.magFilter=T.LinearFilter
  h.needsUpdate=true
  texture.dispose()
  return h
}

export async function loadModel(full=false){
  const data=await packet(full)
  const [bytes,ground,...images]=data||await Promise.all([
    ...[full?'coil':'quick',full?'light':'soft'].map(n=>fetch('./data/'+n+'.bin').then(r=>r.arrayBuffer())),
    ...['albedo','orm','height'].map(n=>'./maps/'+n+(full?'-full':'-small')+'.webp')
  ])
  const [pigment,orm,relief]=await Promise.all(images.map((src,i)=>image(src,i===0)))
  const {g,attr}=geometryFrom(bytes,relief)
  const size=Math.sqrt(ground.byteLength/2)
  const floorLight=new T.DataTexture(new Uint8Array(ground),size,size,T.RGFormat)
  floorLight.minFilter=floorLight.magFilter=T.LinearFilter
  floorLight.needsUpdate=true
  return {g,attr,pigment,orm,relief:asSingleChannel(relief),floorLight,tree:null,vertexLight:null}
}
