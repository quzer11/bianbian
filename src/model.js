import * as T from 'three'
import { MeshBVH, MeshBVHUniformStruct, FloatVertexAttributeTexture } from 'three-mesh-bvh'

async function loadData(name) {
  const payload=window.bianbianData?.[name]
  if(payload){
    const bytes=atob(payload)
    const raw=new Uint8Array(bytes.length)
    for(let i=0;i<bytes.length;i++)raw[i]=bytes.charCodeAt(i)
    return raw.buffer
  }
  const res=await fetch('./data/'+name+'.bin')
  if(!res.ok) throw Error('模型资源不可用 '+res.status)
  return res.arrayBuffer()
}
async function image(name) {
  const texture=await new T.TextureLoader().loadAsync(window.bianbianData?.[name] ?? './maps/'+name+'.jpg')
  texture.wrapS=texture.wrapT=T.RepeatWrapping
  if(name==='albedo')texture.colorSpace=T.SRGBColorSpace
  return texture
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
  const tree=new MeshBVHUniformStruct()
  tree.updateFrom(new MeshBVH(g,{maxLeafTris:6,maxDepth:30}))
  const vertexLight=new FloatVertexAttributeTexture()
  vertexLight.updateFrom(new T.BufferAttribute(attr,4))
  return {g,tree,vertexLight}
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

export async function loadModel(progress) {
  let loaded=0
  const tasks=[loadData('coil'),loadData('light'),image('albedo'),image('orm'),image('height')]
  const [bytes,ground,pigment,orm,relief]=await Promise.all(tasks.map(async t=>{
    const data=await t
    progress(++loaded)
    return data
  }))
  const {g,tree,vertexLight}=geometryFrom(bytes,relief)
  const floorLight=new T.DataTexture(new Uint8Array(ground),384,384,T.RGFormat)
  floorLight.minFilter=floorLight.magFilter=T.LinearFilter
  floorLight.needsUpdate=true
  return {g,tree,vertexLight,pigment,orm,relief:asSingleChannel(relief),floorLight}
}
