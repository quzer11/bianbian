varying vec3 world, norm;
varying vec2 painted;
void main(){
    vec3 n=normalize(norm),V=normalize(cameraPosition-world);
    float footprint=max(length(dFdx(world)),length(dFdy(world)));
    float lod=clamp(log2(footprint*4096./1.7)-.66,0.,7.);
    float visibility=1.;
    if(useRT>.5){
        vec3 d=reflect(-V,n);
        uvec4 face;vec3 geometric,bary;
        float dist=1000.,side;
        if(bvhIntersectFirstHit(tree,world+.004*n,d,face,geometric,bary,side,dist))
            visibility=1.-.67*exp(-1.86*dist);
    }
    gl_FragColor=vec4(shade(world,n,V,painted,lod,visibility),1.);
}
