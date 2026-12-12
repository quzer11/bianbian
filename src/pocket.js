import {decodeMesh} from './micro-geometry.js'
import {createWaterField} from './water-field.js'
import {gunzipSync} from 'fflate'

// Single embedded geometry packet. Normals, baked visibility and surface
// detail stay in object space, independent of screen size and camera pose.
function inflate(src){
  const raw=atob(src)
  const b=new Uint8Array(raw.length)
  for(let i=0;i<b.length;i++)b[i]=raw.charCodeAt(i)
  return gunzipSync(b)
}
function detailMap(image){
  const n=image.width
  const c=document.createElement('canvas')
  c.width=n;c.height=n*2
  const ctx=c.getContext('2d',{willReadFrequently:true})
  ctx.drawImage(image,0,0)
  const pixels=ctx.getImageData(0,0,n,n*2).data
  const out=new Uint8ClampedArray(n*n*4)
  const h=(x,y)=>pixels[((x&(n-1))+n*(y&(n-1)))*4]
  let seed=43527
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=(x+y*n)*4
    out[i]=128+(h(x+1,y)-h(x-1,y))*2
    out[i+1]=128+(h(x,y+1)-h(x,y-1))*2
    out[i+2]=pixels[i+4*n*n]
    seed=Math.imul(seed,1664525)+1013904223>>>0
    out[i+3]=seed>>>24
  }
  return new Uint8Array(out.buffer)
}
const vertex=`
precision highp float;
attribute vec3 position,normal;
attribute vec2 light;
uniform mat3 basis;
uniform vec2 proj;
uniform float mirror;
varying vec3 P,N;
varying vec2 irradiance;
void main(){
  P=position;N=normal;irradiance=light;
  vec3 view=(position*vec3(1.,mirror,1.)-vec3(0.,.99,0.))*basis;
  float z=8.633-view.z;
  gl_Position=vec4(view.xy*proj,z-2.,z);
}`
const uniforms=`
precision highp float;
uniform vec3 eye,red,blue,gold;
uniform mat3 basis;
uniform float mirror,dance,t;
uniform vec2 proj;
uniform sampler2D detail;
float sat(float a){return clamp(a,0.,1.);}
float sq(float a){return a*a;}
vec3 encode(vec3 c){return pow(max(vec3(0.),c),vec3(.454545));}
`
const solid=uniforms+`
varying vec3 P,N;
varying vec2 irradiance;
vec4 detailAt(vec2 uv){
  vec4 m=texture2D(detail,uv);
  vec4 grain=texture2D(detail,uv*3.71+.35);
  m.xy=(m.xy-.502)+.56*(grain.xy-.502);
  m.z=(m.z-.275)*1.22+.36+.34*(grain.z-.275)+.12*(grain.w-.5);
  return m;
}
vec3 beam(vec3 base,vec3 n,vec3 v,vec3 l,float gloss){
  float nl=max(dot(n,l),0.);
  float nh=max(dot(n,normalize(l+v)),0.);
  float spec=pow(nh,gloss)*.25+pow(nh,10.)*.024;
  return nl*(base+vec3(spec));
}
void main(){
  if(P.y<-.002)discard;
  vec3 n=normalize(N);
  vec3 V=normalize(eye*vec3(1.,mirror,1.)-P);
  vec3 w=n*n;w=w*w;w/=dot(w,vec3(1.));
  vec3 uv=P/1.5;
  vec4 a=detailAt(uv.zy),b=detailAt(uv.xz),c=detailAt(uv.xy);
  vec3 grad=vec3(0.,a.yx)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c.xy,0.)*w.z;
  vec4 m=a*w.x+b*w.y+c*w.z;
  n=normalize(n-.78*(grad-n*dot(n,grad)));
  vec3 base=vec3(.112,.031,.008)*pow(max(.16,m.z*2.45),2.);
  float g=35.+m.w*49.;
  float ao=pow(irradiance.x,1.6);
  vec3 l=vec3(-.35,5.2,.53)-P;
  vec3 color=base*vec3(.63,.55,.49)*ao;
  color+=beam(base,n,V,normalize(l),g)*vec3(1.38,1.29,1.13)*irradiance.y*(23./(dot(l,l)+4.));
  color+=beam(base,n,V,normalize(vec3(-3.,2.,3.2)),g)*.39*ao;
  color+=beam(base,n,V,normalize(vec3(3.,1.5,-3.6)),g)*.79*ao;
  if(dance>.0){
    vec3 side=basis[0],front=basis[2];
    vec3 left=normalize(-side+vec3(0.,.53,.0)-front*.22);
    vec3 right=normalize(side+vec3(.0,.39,0.)-front*.12);
    vec3 up=normalize(vec3(0.,1.,0.)-front*.6);
    vec3 glossTint=red*beam(base+.047,n,V,left,g*.55)+blue*beam(base+.046,n,V,right,g*.56)+gold*beam(base+.007,n,V,up,g*.85);
    color+=glossTint*ao*1.65;
    color+=(blue*sat(dot(side,n))+red*sat(-dot(side,n)))*pow(1.-sat(dot(n,V)),3.)*ao*.55;
  }
  color+=pow(1.-sat(dot(n,V)),4.)*.043*ao;
  gl_FragColor=vec4(encode(color/(1.+.56*color)),1.);
}`
const quad=`
attribute vec2 screen;
varying vec2 q;
void main(){q=screen;gl_Position=vec4(screen,.999,1.);}
`
const environment=uniforms+`
varying vec2 q;
uniform sampler2D wet,shadow;
uniform vec2 sweep;
float cloud(vec2 a){
  return texture2D(detail,a).b+.43*texture2D(detail,a*2.74).b;
}
void main(){
  vec3 rd=normalize(basis*vec3(q/proj,-1.));
  vec2 s=q/proj*8.633;
  float y=s.y+.99;
  float fade=smoothstep(.7,2.85,y)*(1.-smoothstep(4.25,5.85,y));
  vec3 base=1.-vec3(.325,.29,.24)*fade*exp(-.42*s.x*s.x);
  float mask=smoothstep(1.1,2.0,y)*(1.-smoothstep(4.7,5.2,y));
  float u=s.x+.103*y;
  float w=.13*max(.18,5.2-y);
  float shaft=exp(-sq(u/w));
  base+=vec3(.35,.31,.23)*shaft*mask*(.83+.17*cos(25.*u/w));
  float a=s.x-(1.02+.113*y+sweep.y*(2.45-y));
  float b=s.x+(1.04+.108*y+sweep.x*(2.45-y));
  float width=.041+.127*max(.1,5.1-y);
  float r1=exp(-sq(b/width)),r2=exp(-sq(a/width));
  float haze=exp(-.18*s.x*s.x-.235*sq(y-2.25));
  vec3 tint=red*r1+blue*r2+gold*shaft*.44;
  float rays=smoothstep(.08,.95,y)*(1.-smoothstep(4.58,5.13,y));
  if(dance>.0){
    base=mix(base,vec3(.49,.465,.615),.52*haze);
    float v=sat(.99*(r1+r2)+.67*shaft)*rays;
    base=mix(base,vec3(.27)+tint*1.13,v);
    base+=(red*.35*exp(-sq(b/(width*2.45)))+blue*.35*exp(-sq(a/(width*2.45))))*rays;
  }
  float floorMix=1.;
  if(rd.y<-.001){
    vec3 p=eye-eye.y/rd.y*rd;
    float radius=length(p.xz);
    if(radius<6.){
      vec2 uv=p.xz/8.+.5;
      vec4 occ=texture2D(shadow,p.xz/7.+.5);
      float ao=occ.r;
      vec3 white=vec3(.86,.882,.91)*sq(ao)+vec3(.246,.23,.20)*(1.-smoothstep(1.45,3.45,radius))*occ.a;
      white*=mix(vec3(.41,.30,.24),vec3(1.),smoothstep(.12,.8,ao));
      vec2 side=vec2(dot(p,basis[0]),dot(p,basis[2]));
      float l=exp(-sq((side.x+1.53+sweep.x*1.9)/.91)-sq((side.y-.37)*.72));
      float r=exp(-sq((side.x-1.53-sweep.y*1.9)/.91)-sq((side.y-.62)*.72));
      float center=exp(-sq(side.x*.87)-sq((side.y-1.37)*1.6));
      vec3 spotTint=l*red+r*blue+center*gold*.57;
      float v=dance*sat(l+r+.24*center);
      white=white*(1.-v*.41)+spotTint*ao*.68;
      base=mix(white,base,smoothstep(2.35,5.6,radius));
      float h=texture2D(wet,uv).r;
      if(h>.003){
        vec2 d=vec2(.00091,0.);
        vec2 rim=vec2(texture2D(wet,uv+d).r-texture2D(wet,uv-d).r,
              texture2D(wet,uv+d.yx).r-texture2D(wet,uv-d.yx).r);
        vec3 n=normalize(vec3(-rim.x*.69,1.,-rim.y*.69));
        float fres=pow(1.-sat(-dot(rd,n)),5.);
        float glint=pow(sat(dot(reflect(rd,n),normalize(vec3(-.42,.62,-.69)))),28.);
        float edge=sat(length(rim)*2.8);
        float amount=smoothstep(.01,.18,h);
        vec3 pool=base*vec3(.72,.78,.84)*(1.-edge*.24-.29*v)+spotTint*.53*ao;
        pool+=edge*(.094+.69*glint)*smoothstep(.10,.78,h);
        base=mix(base,pool,amount);
        floorMix=1.-amount*clamp(.19+3.75*fres,.16,.79);
      }
    }
  }
  if(y>1.12&&y<3.5&&abs(s.x)<1.8){
    vec2 xz=vec2(s.x,y-.24*t);
    float dx=abs(s.x+.09*sin(y*5.-t))-(.9-.28*(y-1.1));
    float turb=cloud(xz*.36);
    float smoke=exp(-sq((dx+.62*(turb-.39))/.29));
    smoke*=smoothstep(1.12,1.8,y)*(1.-smoothstep(2.22,3.5,y))*smoothstep(.302,.58,turb);
    base=mix(base,vec3(.41,.52,.105)+tint*.18,smoke*.485);
  }
  gl_FragColor=vec4(encode(base),floorMix);
}`
export function pocket(canvas,config){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,powerPreference:'low-power'})
  if(!gl)throw Error('WebGL')
  const mesh=decodeMesh(inflate(config.mesh))
  const {mask,w}=createWaterField(512)
  function buffer(data,type=gl.ARRAY_BUFFER){
    const b=gl.createBuffer()
    gl.bindBuffer(type,b)
    gl.bufferData(type,data,gl.STATIC_DRAW)
    return b
  }
  const pos=buffer(mesh.position),norm=buffer(mesh.normal),light=buffer(mesh.light)
  buffer(mesh.index,gl.ELEMENT_ARRAY_BUFFER)
  const screen=buffer(new Float32Array([-1,-1,3,-1,-1,3]))
  function texture(i,width,format,data){
    gl.activeTexture(gl.TEXTURE0+i)
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture())
    gl.texImage2D(gl.TEXTURE_2D,0,format,width,width,0,format,gl.UNSIGNED_BYTE,data)
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR)
    if(i===0){
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
    }else{
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR)
    }
  }
  texture(0,config.image.width,gl.RGBA,detailMap(config.image))
  texture(1,w,gl.LUMINANCE,mask)
  texture(2,160,gl.LUMINANCE_ALPHA,inflate(config.shadow))
  function program(v,f,attrs){
    const p=gl.createProgram()
    for(const [type,source] of [[gl.VERTEX_SHADER,v],[gl.FRAGMENT_SHADER,f]]){
      const shader=gl.createShader(type)
      gl.shaderSource(shader,source)
      gl.compileShader(shader)
      gl.attachShader(p,shader)
    }
    gl.linkProgram(p)
    if(!gl.getProgramParameter(p,gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(p)+gl.getAttachedShaders(p).map(s=>gl.getShaderInfoLog(s)))
    gl.useProgram(p)
    const u={}
    for(const name of ['basis','eye','proj','mirror','t','red','blue','gold','dance','sweep'])
      u[name]=gl.getUniformLocation(p,name)
    ;['detail','wet','shadow'].forEach((key,i)=>gl.uniform1i(gl.getUniformLocation(p,key),i))
    const bindings=attrs.map(([name,b,n])=>[gl.getAttribLocation(p,name),b,n])
    return (mirror=1)=>{
      gl.useProgram(p)
      for(const [a,b,n] of bindings){
        gl.bindBuffer(gl.ARRAY_BUFFER,b)
        gl.enableVertexAttribArray(a)
        gl.vertexAttribPointer(a,n,gl.FLOAT,false,0,0)
      }
      gl.uniformMatrix3fv(u.basis,false,basis)
      gl.uniform3f(u.eye,8.633*basis[6],.99+8.633*basis[7],8.633*basis[8])
      gl.uniform2f(u.proj,projX,projY)
      gl.uniform1f(u.mirror,mirror)
      gl.uniform1f(u.t,clock)
      gl.uniform1f(u.dance,dancing?1:0)
      gl.uniform2f(u.sweep,.32*Math.sin(1.47*clock),-.3*Math.sin(1.31*clock))
      gl.uniform3fv(u.red,colors[0]);gl.uniform3fv(u.blue,colors[1]);gl.uniform3fv(u.gold,colors[2])
    }
  }
  const object=program(vertex,solid,[['position',pos,3],['normal',norm,3],['light',light,2]])
  const floor=program(quad,environment,[['screen',screen,2]])
  const basis=new Float32Array(9),colors=[new Float32Array(3),new Float32Array(3),new Float32Array(3)]
  let projX,projY,clock,dancing
  gl.clearColor(.89,.925,.963,1)
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA)
  function draw(yaw,pitch,zoom,time,on,fast){
    const width=canvas.clientWidth,height=canvas.clientHeight
    const ratio=Math.min(devicePixelRatio||1,3,Math.sqrt((fast?1200000:3000000)/(width*height)))
    const cx=Math.round(width*ratio),cy=Math.round(height*ratio)
    if(cx!==canvas.width||cy!==canvas.height){canvas.width=cx;canvas.height=cy;gl.viewport(0,0,cx,cy)}
    const {sin,cos}=Math
    const a=.42663+yaw,b=.20177+pitch
    basis.set([cos(a),0,-sin(a),-sin(a)*sin(b),cos(b),-cos(a)*sin(b),sin(a)*cos(b),sin(b),cos(a)*cos(b)])
    projY=zoom*3.73205/Math.max(1,.908*height/width)
    projX=projY*height/width
    clock=time;dancing=on
    for(let i=0;i<3;i++){
      const phase=([.915,.53,.109][i]+time*.115)*Math.PI*2
      const k=on?.70+.39*(.5+.5*cos(11.73*time+2.094*i))**3:0
      for(let j=0;j<3;j++)colors[i][j]=k*(.505+.495*cos(phase-j*2.094))**2
    }
    gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.DEPTH_TEST)
    gl.enable(gl.CULL_FACE)
    gl.cullFace(gl.FRONT)
    object(-1)
    gl.drawElements(gl.TRIANGLES,mesh.index.length,gl.UNSIGNED_SHORT,0)
    gl.disable(gl.CULL_FACE)
    gl.disable(gl.DEPTH_TEST)
    gl.enable(gl.BLEND)
    floor()
    gl.drawArrays(gl.TRIANGLES,0,3)
    gl.disable(gl.BLEND)
    gl.clear(gl.DEPTH_BUFFER_BIT)
    gl.enable(gl.CULL_FACE)
    gl.enable(gl.DEPTH_TEST)
    gl.cullFace(gl.BACK)
    object(1)
    gl.drawElements(gl.TRIANGLES,mesh.index.length,gl.UNSIGNED_SHORT,0)
  }
  return draw
}
