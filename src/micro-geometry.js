// Rebuild surface-net quads from just their lattice cell and three edge bits.
// Blocks are transposed by channel to make the serialized mesh compressible.
export function decodeMesh(data) {
  const header=new DataView(data.buffer,data.byteOffset)
  const n=header.getUint32(0,true),count=header.getUint32(4,true)
  const index=new Uint16Array(3*header.getUint32(8,true))
  const position=new Float32Array(3*count),normal=new Float32Array(3*count)
  const light=new Float32Array(2*count)
  const x0=header.getFloat32(12,true),y0=header.getFloat32(16,true),z0=header.getFloat32(20,true)
  const step=3.52/n,plane=n*n,cell=new Uint16Array(plane*n),dirs=[1,n,plane]
  let cursor=24+count*6,at=0,out=0
  for(let i=0;i<count;i++){
    while(data[cursor]===0){at+=255;cursor++}
    at+=data[cursor++];cell[at]=i
    const j=i+24,mask=data[j],yz=data[j+count]
    position[i*3]=x0+(at%n+((mask>>4)+.5)/16)*step
    position[i*3+1]=y0+(Math.floor(at/n)%n+((yz&15)+.5)/16)*step
    position[i*3+2]=z0+(Math.floor(at/plane)+((yz>>4)+.5)/16)*step
    let x=data[j+count*2]/127.5-1,y=data[j+count*3]/127.5-1
    const z=1-Math.abs(x)-Math.abs(y)
    if(z<0){x+=x<0?-z:z;y+=y<0?-z:z}
    const s=1/Math.sqrt(x*x+y*y+z*z)
    normal[i*3]=x*s;normal[i*3+1]=y*s;normal[i*3+2]=z*s
    light[i*2]=data[j+count*4]/255
    light[i*2+1]=data[j+count*5]/255
    for(let k=0;k<3;k++)if(mask&(1<<k)){
      const u=dirs[(k+(mask&8?1:2))%3],v=dirs[(k+(mask&8?2:1))%3]
      const b=cell[at-u],c=cell[at-u-v],d=cell[at-v]
      // Prefer the shorter diagonal at oblique surfaces and sharp folds.
      const ix=i*3,bx=b*3,cx=c*3,dx=d*3
      let ac=0,bd=0
      for(let a=0;a<3;a++){
        ac+=(position[ix+a]-position[cx+a])**2
        bd+=(position[bx+a]-position[dx+a])**2
      }
      index[out++]=i;index[out++]=b;index[out++]=ac<bd?c:d
      index[out++]=ac<bd?i:b;index[out++]=c;index[out++]=d
    }
  }
  return {position,normal,light,index}
}
