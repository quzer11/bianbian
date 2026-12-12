// Run from the source tree with Node and sharp installed. No remote inputs.
// The first texture set has the same physical scale as the 4K set. Preserve
// the original channel layout so both can use the same triplanar shader.
import sharp from 'sharp'
import { fileURLToPath } from 'node:url'

const directory = fileURLToPath(new URL('../public/maps/', import.meta.url))
const maps = [
  // Give the height field a higher bit budget to preserve specular detail.
  { name: 'albedo', small: 61, full: 35 },
  { name: 'orm',    small: 54, full: 29 },
  { name: 'height', small: 64, full: 44 },
]

for (const [variant, side] of [['small', 512], ['full', 4096]]) {
  const sizes = await Promise.all(maps.map(async map => {
    const image = sharp(directory + map.name + '.jpg')
    if (side < 4096) image.resize(side,side,{ kernel:'lanczos3', fastShrinkOnLoad:false })
    const path = directory + map.name + '-' + variant + '.webp'
    const info = await image.webp({ quality:map[variant], effort:5 }).toFile(path)
    if (info.width !== side || info.height !== side) throw Error('Incorrect dimensions: ' + path)
    return info.size
  }))
  console.log(variant, sizes, sizes.reduce((a,b)=>a+b,0), 'bytes')
}
