import { Vector3, Color } from 'three'

// Three moving heads in world space. Their power and sweep change to a
// common 112 BPM clock. Each has its own phase, so the stage stays lit.
export function danceRig() {
  const bulbs=[],axes=[],colors=[],power=new Vector3()
  const c=7.7/Math.hypot(7.7,3.5),s=3.5/Math.hypot(7.7,3.5)
  function position(p,x,y,z){
    return p.set(c*x+s*z,y,c*z-s*x)
  }
  const anchors=[[-3.52,5.48,.35],[3.47,5.56,.62],[-.3,5.24,-.25]]
  for(const [x,y,z] of anchors){
    bulbs.push(position(new Vector3(),x,y,z))
    axes.push(new Vector3())
    colors.push(new Color())
  }
  const phases=[0,2.09,4.19],hues=[.913,.526,.113]
  const {sin,cos}=Math
  function update(seconds,aspect=1.6){
    // Keep both outer beams within the opening portrait composition.
    const spread=Math.min(1,Math.max(.48,aspect*.78))
    for(const [i,[x,y,z]] of anchors.entries())
      position(bulbs[i],x*spread,y,z)
    const beat=seconds*(112/60)*Math.PI*2
    const swing=beat/8
    position(axes[0],-1.04+.74*sin(swing),0,.86+.35*cos(.71*swing))
    position(axes[1],1.11-.69*sin(swing*.83),0,1.02-.47*sin(.71*swing))
    position(axes[2],.38*sin(.63*swing),0,-.12+.56*sin(swing))
    for(let i=0;i<3;i++){
      axes[i].sub(bulbs[i]).normalize()
      const pulse=(.5+.5*cos(beat+phases[i]))**3
      power.setComponent(i,.70+.33*pulse+.08*cos(swing+phases[i]))
      colors[i].setHSL((hues[i]+seconds*.106)%1,1,.51)
    }
  }
  update(0)
  return {uniforms:{bulbs,axes,colors,power,disco:1},update}
}
