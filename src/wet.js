import { DataTexture, RedFormat, LinearFilter, LinearMipmapLinearFilter } from 'three'

import {createWaterField} from './water-field.js'
export function createWetMap(){
  const {mask,w}=createWaterField()
  const texture = new DataTexture(mask,w,w,RedFormat)
  texture.name = 'Water height'
  texture.magFilter = LinearFilter
  texture.minFilter = LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}
