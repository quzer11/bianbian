import { DataTexture, RedFormat, LinearFilter, LinearMipmapLinearFilter } from 'three'

// Coordinates in the floor plane: lateral, towards the opening camera,
// major and minor radii, rotation in radians. Negative radii carve dry islands.
const pools = [
  // The large runnel flowing around the left and out towards the viewer.
  [-.52, .99, 1.09, .76, -.04], [-.64, 1.67, .92, .55, -.27],
  [-.69, 2.05, .85, .41, -.51], [-1.12, 2.37, .65, .33, -.18],
  [-1.43, 1.19, .56, .35, .75], [-1.74, .80, .51, .30, .40],
  [-1.83, 1.11, .40, .22, -.31], [-2.07, .61, .28, .19, -.5],
  [-1.33, 2.08, .19, .28, -.69], [-1.72, 2.48, .23, .14, -.10],
  [-.06, 1.71, .59, .33, -.15], [.23, 1.33, .62, .38, -.25],
  [.37, 2.17, .20, .15, -.16], [.03, 2.16, .24, .12, -.21],
  [-2.03, 1.82, .18, .12, -.16], [-2.25, 1.65, .12, .087, .42],
  [-1.38, 1.81, -.22, .148, -.10], [-.49, 2.44, -.17, .09, -.41],
  [-1.69, .96, -.095, .078, .28], [.02, 1.99, -.092, .081, .56],
  // Shallower spill on the right with a more fragmented wet edge.
  [1.03, .08, .92, .63, -.61], [1.59, -.31, .77, .42, -.31],
  [1.68, .35, .41, .42, .39], [1.26, .88, .62, .21, -.55],
  [2.05, .29, .28, .18, -.74], [2.42, .56, .21, .11, .29], [1.93, -.76, .36, .17, -.11],
  [2.28, -.71, .32, .14, .24], [1.38, .67, -.13, .089, -.25],
  [1.95, -.14, -.22, .12, -.4],
  [1.60, 1.26, .35, .17, .29], [1.87, 1.46, .17, .10, -.24],
  [.90, 1.65, .18, .11, .13], [2.17, 1.03, .16, .086, -.28],
  [.32, 2.57, .19, .12, -.31], [.57, 2.51, .11, .086, .34],
  // The back also has to hold up when the camera is orbited.
  [-.76, -.78, .62, .75, -.81], [-1.38, -.76, .77, .39, .42],
  [-1.22, -1.37, .62, .32, .41], [-1.68, -1.72, .35, .23, -.53],
  [-.73, -1.67, .42, .16, -.16], [-1.38, -1.09, -.19, .13, .12],
  [-.21, -2.06, .26, .14, -.28], [-.05, -2.16, .15, .16, -.52], [.71, -1.27, .49, .18, -.67], [.85, -1.50, .33, .17, .12], [.47, -1.56, .16, .11, .41]
]

export function createWetMap() {
  // Scalar field, positive inside the liquid. Join overlapping droplets with
  // a smooth maximum so the necks stay round under surface tension.
  const n = 1024, scale = n / 8, d = new Float32Array(n*n).fill(-.25)
  const heading = Math.atan2(3.5, 7.7)
  const ca = Math.cos(heading), sa = Math.sin(heading)
  let seed = 172263
  const rand = () => ((seed = Math.imul(1664525, seed) + 1013904223 >>> 0) / 4294967296)
  function ellipse(u, v, a, b, angle) {
    const sign = Math.sign(a)
    a = Math.abs(a)
    const cx = (ca*u + sa*v + 4)*scale - .5, cy = (ca*v - sa*u + 4)*scale - .5
    const rot = angle - heading
    const c = Math.cos(rot)/scale, s = Math.sin(rot)/scale
    const k = Math.min(.105,.65*b)
    const r = Math.ceil((Math.max(a,b)+.12)*scale)
    const x0 = Math.max(0, Math.floor(cx)-r), x1 = Math.min(n,Math.ceil(cx)+r)
    const y0 = Math.max(0, Math.floor(cy)-r), y1 = Math.min(n,Math.ceil(cy)+r)
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const p = (c*(x-cx)+s*(y-cy))/a, q = (c*(y-cy)-s*(x-cx))/b
      const rr = p*p+q*q
      // Normalize the ellipse field by its gradient near the contact line.
      const localRadius = rr > 0 ? Math.sqrt(rr/(p*p/(a*a)+q*q/(b*b))) : Math.min(a,b)
      const dist = (1-Math.sqrt(rr))*localRadius
      const i = y*n+x, value = d[i]*sign
      const h = Math.max(k-Math.abs(value-dist), 0)
      d[i] = sign*(Math.max(value, dist)+h*h/(4*k))
    }
  }
  // Leave breathing room in the foreground and pull the right-hand spill back.
  function place(u,v,a,b,angle) {
    const forward = Math.min(v,0)+.79*Math.max(v,0)
    const right = Math.max(0,Math.min(1,u/1.5))
    ellipse(u*.96, forward-.26*right, a*.92,b*.83,angle)
  }
  for (const pool of pools) place(...pool)
  // A non-periodic edge comes from several scales of noise. Smaller isolated
  // beads retain their near-spherical shape.
  const lut = Float32Array.from({length:65536}, () => rand()-.5)
  function noise(x, y) {
    const a = x|0, b = y|0, i = (a+256*b)&65535
    let u = x-a, v = y-b
    u *= u*(3-2*u); v *= v*(3-2*v)
    return (1-v)*((1-u)*lut[i] + u*lut[(i+1)&65535])
          + v*((1-u)*lut[(i+256)&65535] + u*lut[(i+257)&65535])
  }
  for (let i = 0; i < d.length; i++) {
    if (Math.abs(d[i]) >= .149) continue
    const x = i%n, y = (i/n)|0
    const ripple = .157*noise(x/41,y/41)+.056*noise(x/19,y/19)
               + .022*noise(x/9,y/9)+.007*noise(x/5,y/5)
    d[i] += ripple
  }
  // Clustered satellite drops, fewer and smaller at the tip of each splash.
  const sprays = [
    [-2.53, .54, -.72], [-2.38, 1.64, .38], [-1.78, 2.42, -.16],
    [-1.25, 2.88, .65], [.88, 2.75, -.19], [1.18, 2.02, -.18],
    [1.93, 1.30, .41], [2.38, .02, -.82], [2.38, -.88, .14],
    [-1.98, -1.32, .82], [-1.63, -2.04, .24], [.28, -1.96, -.28]
  ]
  for (const [u, v, angle] of sprays) {
    for (let i = 0; i < 12; i++) {
      const t = (rand()-.5)*1.26, j = (rand()+rand()-1)*.42
      const r = .016 + .086 * rand()**3 * (1-Math.abs(t))
      place(u+t*Math.cos(angle)-j*Math.sin(angle), v+t*Math.sin(angle)+j*Math.cos(angle),
              r*(1+rand()*.41),r,angle+rand()-.5)
    }
  }

  // The red channel is a height profile, with a 0.036-unit convex rim.
  // A DataTexture starts at v = 0, so row zero maps directly to z = -4.
  const w = 2*n, mask = new Uint8Array(w*w)
  for (let y = 1; y < w-1; y++) {
    const fy = (y-.5)/2, row = Math.floor(fy), v = fy-row
    for (let x = 1; x < w-1; x++) {
      const fx = (x-.5)/2, col = Math.floor(fx), u = fx-col
      const i = row*n+col
      const z = (1-v)*((1-u)*d[i]+u*d[i+1]) + v*((1-u)*d[i+n]+u*d[i+n+1])
      if (z <= 0) continue
      const h = Math.min(z/.036,1)
      mask[y*w+x] = Math.round(255*h*(2-h))
    }
  }
  const texture = new DataTexture(mask,w,w,RedFormat)
  texture.name = 'Water height'
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
