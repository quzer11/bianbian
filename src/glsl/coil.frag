layout(location=1) out vec4 packedNormal;
varying vec3 world, norm;
varying vec2 painted;
void main(){
    vec3 n=normalize(norm),V=normalize(cameraPosition-world);
    float footprint=max(length(dFdx(world)),length(dFdy(world)));
    float lod=clamp(log2(footprint*float(textureSize(relief,0).x)/1.7)-.66,0.,7.);
    float visibility=1.;
    #ifdef TRACE_RAYS
    if(useRT>.5){
        vec3 d=reflect(-V,n);
        uvec4 face;vec3 geometric,bary;
        float dist=1000.,side;
        if(bvhIntersectFirstHit(tree,world+.004*n,d,face,geometric,bary,side,dist))
            visibility=1.-.67*exp(-1.86*dist);
    }
    #endif
    gl_FragColor=vec4(shade(world,n,V,painted,lod,visibility),1.);
    packedNormal=vec4(.5+.5*detailNormal,painted.x);
}
