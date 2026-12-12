uniform sampler2D wetTex, floorLight;
uniform float hasWater, useSSR;
vec3 softboxes(vec3 r) {
    float horizon=smoothstep(.03,.51,r.y);
    vec3 shade=mix(vec3(.57,.61,.67),vec3(.93,.96,1.),horizon);
    float strips=smoothstep(.69,.88,cos(atan(r.z,r.x)*5.-.4))*(1.-horizon);
    return shade+strips*.52+vec3(1.6)*smoothstep(.94,1.,r.y);
}
// March the reflected ray through projected depth. Only trust continuous,
// in-frame intersections. Reproject each step to account for perspective.
vec4 screenRay(vec3 ro,vec3 rd) {
    float t=.006,stepSize=.037;
    for(int i=0;i<28;i++){
        float prev=t;t+=stepSize;stepSize*=1.105;
        vec3 s=project(ro+t*rd);
        if(any(lessThanEqual(s,vec3(.0)))||any(greaterThanEqual(s,vec3(1.))))break;
        float d=textureLod(depthTex,s.xy,0.).r;
        if(s.z>=d){
            for(int j=0;j<5;j++){
                float mid=.5*(prev+t);
                vec3 uv=project(ro+mid*rd);
                if(uv.z>textureLod(depthTex,uv.xy,0.).r)t=mid;
                else prev=mid;
            }
            vec3 uv=project(ro+t*rd);
            float sd=textureLod(depthTex,uv.xy,0.).r;
            vec3 hit=unproject(uv.xy,sd);
            float miss=length(hit-(ro+t*rd));
            vec2 edge=abs(uv.xy*2.-1.);
            float confidence=(1.-smoothstep(.012,.05,miss))*(1.-smoothstep(.89,.998,max(edge.x,edge.y)));
            // Without a BVH fallback the nearest surface at a depth discontinuity
            // gives a more stable edge than breaking the reflection into holes.
            if(useRT<.5)confidence=1.-smoothstep(.89,.998,max(edge.x,edge.y));
            return vec4(textureLod(colorTex,uv.xy,.0).rgb,confidence);
        }
    }
    return vec4(0.);
}
vec3 reflected(vec3 p,vec3 r) {
    vec3 light=softboxes(r);
    if(r.y<0.)return vec3(.21,.23,.26);
    vec4 ssr=vec4(0.);
    if(useSSR>.5)ssr=screenRay(p,r);
    #ifdef TRACE_RAYS
    if(useRT>.5 && ssr.a<.999){
        uvec4 face;vec3 gn,bary;
        float dist=1e5,side=1.;
        if(bvhIntersectFirstHit(tree,p,r,face,gn,bary,side,dist)){
            vec4 attr=textureSampleBarycoord(vertexLight,bary,face.xyz);
            vec2 irr=vec2(attr.w,0.);
            vec3 n=normalize(attr.xyz);
            irr.y=smoothstep(.03,.4,n.y)*irr.x;
            light=shade(p+dist*r,n,-r,irr,log2(float(textureSize(relief,0).x))-8.,1.);
        }
    }
    #endif
    return mix(light,ssr.rgb,ssr.a);
}
vec3 water(vec3 p,vec3 d,vec3 base,float ao,vec2 uv,float h){
    vec2 ofs=vec2(.0008,0);
    vec2 grad=vec2(textureLod(wetTex,uv+ofs,0.).r-textureLod(wetTex,uv-ofs,0.).r,
        textureLod(wetTex,uv+ofs.yx,0.).r-textureLod(wetTex,uv-ofs.yx,0.).r);
    vec2 ripple=vec2(sin(p.z*15.+sin(p.x*32.)),cos(p.x*24.+sin(p.z*13.)));
    vec2 wrinkle=textureLod(orm,p.xz*.71,log2(float(textureSize(orm,0).x))-7.).rg-vec2(.94,.44);
    vec2 g=-grad*.79+ripple*.005+wrinkle*.119;
    vec3 n=normalize(vec3(g.x,1.,g.y));
    vec3 r=reflect(d,n);
    vec3 env=reflected(p+vec3(0,.005,0),r);
    float nv=sat(dot(n,-d));
    float F=.0204+.9796*pow5(1.-nv);
    float rim=sat(length(grad)*2.5);
    float refraction=1.-rim*(.21-.11*dot(n,normalize(lamp-p)));
    vec3 under=base*vec3(.765,.811,.86)*refraction;
    float reflection=clamp(.20+4.2*F,.09,.94);
    vec3 col=mix(under,env*(.51+.49*ao),reflection);
    float caustic=pow(sat(dot(r,normalize(vec3(-.42,.62,-.69)))),33.);
    col+=rim*(.05+caustic*.88)*smoothstep(.15,.88,h);
    col+=.68*keyPower*pow(sat(dot(r,normalize(lamp-p))),70.);
    return mix(base,col,smoothstep(.005,.19,h));
}
void main(){
    float depth=texture2D(depthTex,coord).r;
    vec3 d=normalize(unproject(coord,.7)-eye);
    float dist=-eye.y/min(-.0001,d.y);
    vec3 p=eye+dist*d;
    float planeDepth=d.y<-.0001 ? min(project(p).z,1.) : 1.;
    if(depth<planeDepth){
        gl_FragDepth=depth;
        gl_FragColor=texture2D(colorTex,coord);
        return;
    }
    gl_FragDepth=planeDepth;
    float rad=length(p.xz);
    vec2 irr=texture2D(floorLight,p.xz/7.+.5).rg;
    float ao=irr.x;
    float pool=1.-smoothstep(1.45,3.45,rad);
    float ambient=pow(ao,1.9)*(.96+.04*ao);
    // Tonal separation around the cone of light on a high-key white cyclorama.
    vec3 anchor=vec3(0.,1.15,0.);
    float closest=dot(anchor-eye,d);
    vec3 viewPos=eye+d*closest;
    float fall=exp(-.42*dot(viewPos.xz,viewPos.xz));
    float halo=fall*smoothstep(.7,2.97,viewPos.y)*(1.-smoothstep(4.28,5.88,viewPos.y));
    vec3 base=vec3(1.)-vec3(.34,.305,.256)*halo;
    if(rad<7.){
        vec3 fill=vec3(.856,.879,.912)*ambient;
        vec3 spot=vec3(.246,.23,.201)*pool*keyPower*irr.y;
        base=mix(fill+spot,base,smoothstep(2.0,5.4,rad));
        base*=mix(vec3(.41,.30,.24),vec3(1.),smoothstep(.12,.8,ao));
        vec2 uv=p.xz/8.+.5;
        float h=textureLod(wetTex,uv,0.).r;
        if(h>.002 && hasWater>.5)base=water(p,d,base,ao,uv,h);
    }
    gl_FragColor=vec4(base,1.);
}
