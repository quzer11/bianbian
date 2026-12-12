uniform sampler2D pigment, orm, relief;
uniform float keyPower, useRT;
#ifdef TRACE_RAYS
uniform BVH tree;
#endif
uniform sampler2D vertexLight;
const vec3 lamp=vec3(-.35,5.2,.53);
const vec3 warm=vec3(1.0,.958,.883);
float sat(float x){ return clamp(x,0.,1.); }
float pow5(float x){ float y=x*x;return x*y*y; }
vec3 weights(vec3 n) {
    vec3 v=n*n; v*=v;
    return v/(v.x+v.y+v.z);
}
vec3 triplanar(sampler2D tex,vec3 p,vec3 w,float lod) {
    return textureLod(tex,p.zy,lod).rgb*w.x+textureLod(tex,p.xz,lod).rgb*w.y+textureLod(tex,p.xy,lod).rgb*w.z;
}
vec2 slopes(vec2 p,float lod) {
    float s=exp2(lod)/float(textureSize(relief,0).x);
    vec2 o=vec2(s,0);
    float x=textureLod(relief,p+o,lod).r-textureLod(relief,p-o,lod).r;
    float y=textureLod(relief,p+o.yx,lod).r-textureLod(relief,p-o.yx,lod).r;
    return vec2(x,y)*(.011/(2.*s*1.7));
}
vec3 bumpy(vec3 p,vec3 n,vec3 w,float lod){
    vec2 a=slopes(p.zy,lod), b=slopes(p.xz,lod), c=slopes(p.xy,lod);
    vec3 g=vec3(0.,a.yx)*w.x+vec3(b.x,0.,b.y)*w.y+vec3(c,0.)*w.z;
    g-=n*dot(g,n);
    return normalize(n-g/(1.+length(g)*1.35));
}
// GGX, Schlick and height-correlated visibility. Integrate the wide lamp
// approximately by adding the subtended solid angle to the squared slope.
vec3 studioLight(vec3 n,vec3 v,vec3 l,vec3 base,vec3 f0,float rough,float spread){
    float nv=max(dot(n,v),.001),nl=sat(dot(n,l));
    vec3 h=normalize(l+v);
    float nh=sat(dot(n,h)),vh=sat(dot(v,h));
    float a=rough*rough,a2=a*a+spread;
    float f=(nh*a2-nh)*nh+1.;
    float D=a2/(3.141593*f*f);
    float vis=.5/max(.0001,nl*sqrt(nv*nv*(1.-a2)+a2)+nv*sqrt(nl*nl*(1.-a2)+a2));
    vec3 F=mix(f0,vec3(1.),pow5(1.-vh));
    return nl*(base*.31831*(1.-F)+D*vis*F);
}
vec3 detailNormal;
vec3 shade(vec3 point,vec3 normal,vec3 V,vec2 irradiance,float lod,float visibility){
    vec3 p=point/1.70, w=weights(normal);
    vec3 m=triplanar(orm,p,w,lod);
    vec3 col=triplanar(pigment,p,w,lod);
    vec3 n=bumpy(p,normal,w,lod);
    detailNormal=n;
    float metal=m.b, r=clamp(m.g*.88,.18,.78);
    float ambient=irradiance.x, direct=irradiance.y;
    vec3 base=col*(1.-metal)*vec3(.79,.69,.63);
    vec3 f0=mix(vec3(.047),col,metal);
    vec3 l=lamp-point;
    float falloff=24./(dot(l,l)+4.);
    float cone=1.-smoothstep(.065,.186,1.-dot(normalize(l),normalize(lamp)));
    vec3 top=studioLight(n,V,normalize(l),base,f0,r,.015)*falloff*warm*4.65*direct*cone*keyPower;
    vec3 left=studioLight(n,V,normalize(vec3(-3.,2.,3.2)),base,f0,r,.042)*1.12;
    vec3 edge=studioLight(n,V,normalize(vec3(2.8,1.7,-3.4)),base,f0,r,.029)*2.3;
    vec3 hemi=mix(vec3(.38,.286,.21),vec3(.57,.60,.67),n.y*.5+.5);
    vec3 fill=(left+edge+hemi*base)*pow(ambient,1.51);
    float fresnel=.02+.36*pow5(1.-sat(dot(n,V)));
    vec3 bounce=vec3(1.,.95,.9)*fresnel*.26*ambient*visibility;
    vec3 result=((top+fill)*(.21+.79*visibility)+bounce)*pow(m.r,1.6);
    return result/(1.+.56*result);
}
