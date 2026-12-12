import * as T from 'three'

// Suspended motes, advected with a small oscillating draft in the upper cone.
export function createDust(shared) {
  let state=74951
  function random(){
    state=(Math.imul(state,1664525)+1013904223)>>>0
    return state/4294967296
  }
  const particles=new Float32Array(3*130)
  for(let i=0;i<particles.length;i++)particles[i]=random()
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(particles,3))
  const mat=new T.ShaderMaterial({
    uniforms:shared,
    transparent:true,
    depthWrite:false,
    blending:T.AdditiveBlending,
    vertexShader:`
      uniform float now,keyPower;
      varying float flux;
      void main(){
        float age=fract(position.y+now*(.019+.013*position.x));
        float y=1.62+3.48*age;
        float phase=position.z*6.2831853;
        vec2 drift=vec2(cos(phase+.22*now),sin(phase+.22*now))*sqrt(position.x);
        vec2 xz=vec2(-.35,.53)*y/5.2 + drift*.23*(5.2-y);
        vec4 view=modelViewMatrix*vec4(xz.x,y,xz.y,1.);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((18.+26.*position.z)/-view.z,1.,7.);
        flux=keyPower*smoothstep(.0,.23,age)*(1.-smoothstep(.76,1.,age))*
          (.04+.25*pow(abs(sin(phase*3.+now*.92)),6.));
      }`,
    fragmentShader:`
      varying float flux;
      void main(){
        vec2 uv=gl_PointCoord-.5;
        gl_FragColor=vec4(1.,.98,.88,flux*exp(-21.*dot(uv,uv)));
      }`
  })
  const points=new T.Points(g,mat)
  points.frustumCulled=false
  return points
}
