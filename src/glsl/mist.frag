uniform int samples;
uniform highp sampler3D eddies;
uniform float now, odour, keyPower;
float noise3(vec3 p){return textureLod(eddies,p/64.,0.).r;}
float plume(vec3 p){
    // Two rising streams curl in opposite directions in a moving noise field.
    float t=now*.42;
    vec3 q=p-vec3(.06*t,t,0.);
    vec3 drift=vec3(noise3(q*1.83+4.),noise3(q*1.9+21.),noise3(q*1.63+39.))-.5;
    q+=drift*.48;
    vec2 xz=p.xz+drift.xz*.48;
    vec2 a=vec2(-.83+.29*(p.y-1.3)+.17*sin(3.7*q.y+t),.12+.16*sin(3.*q.y));
    vec2 b=vec2(.79-.22*(p.y-1.1)+.21*cos(4.4*q.y),-.36+.25*cos(2.6*q.y+t));
    float sigma=.21+.095*max(0.,p.y-1.35);
    float e=min(length(xz-a),length(xz-b));
    float mass=exp(-1.1*e*e/(sigma*sigma));
    mass+=.48*exp(-dot(xz,xz)/.23)*smoothstep(1.8,2.55,p.y);
    float turb=.52*noise3(q*4.6)+.265*noise3(q*9.8)+.145*noise3(q*21.)+.07*noise3(q*43.);
    float wisp=smoothstep(.31,.71,turb);
    return mass*wisp*wisp*smoothstep(.68,1.58,p.y)*(1.-smoothstep(2.12,3.39,p.y));
}
// Analytic closest approach of the view ray to each spotlight axis.
// Limit the lit path to the first opaque surface, and keep the color
// additive in front of the subject while giving haze a tinted extinction.
vec4 shafts(vec4 mist,vec3 rd,float limit){
    if(disco<.5)return mist;
    for(int i=0;i<3;i++){
        vec3 delta=eye-bulbs[i];
        vec3 axis=axes[i];
        float a=dot(rd,axis);
        float loc=(dot(delta,axis)*a-dot(delta,rd))/max(.012,1.-a*a);
        float t=clamp(loc,.0,limit);
        vec3 q=delta+rd*t;
        float z=dot(q,axis);
        float w=max(.002,z*.168);
        float x=length(q-z*axis)/w;
        float h=q.y+bulbs[i].y;
        if(z<=0.||x>=1.7||h<.0)continue;
        float core=1.-smoothstep(.1,1.,x);
        float glow=1.-smoothstep(.0,1.7,x);
        float streak=noise3(vec3((q.xz/z-axis.xz)*24.,14.+now*.18));
        float density=(.56*core+.15*glow)*(.53+.85*streak)*power[i];
        float visible=smoothstep(-w,w,limit-loc)*smoothstep(.0,.35,z);
        float weight=clamp(density*visible*keyPower*smoothstep(.0,2.45,h),.0,.74);
        mist=mix(mist,vec4(colors[i]*.91+.095,1.),weight);
    }
    return mist;
}
void main(){
    vec3 rd=normalize(unproject(coord,.6)-eye);
    vec3 lamp=vec3(-.35,5.2,.53);
    vec3 toLamp=normalize(lamp);
    float end=length(unproject(coord,texture2D(depthTex,coord).r)-eye);
    float limit=end;
    vec3 center=vec3(0.,2.44,0.);
    float closest=dot(center-eye,rd);
    float radius2=9.24-dot(eye+rd*closest-center,eye+rd*closest-center);
    if(radius2<=0.){gl_FragColor=shafts(vec4(0.),rd,limit);return;}
    float span=sqrt(radius2), start=max(.0,closest-span);
    end=min(end,closest+span);
    float stride=(closest+span-start)/float(samples);
    float jitter=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    if(samples<30)jitter=mix(.5,jitter,.36);
    float trans=1.;
    vec3 light=vec3(0.);
    for(int i=0;i<samples;i++){
        float dist=start+(float(i)+jitter)*stride;
        if(dist>end)break;
        vec3 p=eye+rd*dist;
        if(p.y<.0)continue;
        vec3 l=lamp-p;
        float dz=dot(l,toLamp);
        if(dz<=.02)continue;
        float r=length(l-toLamp*dz)/max(.1,dz);
        if(r>.58)continue;
        float haze=0.;
        if(odour>.001 && p.y>.66 && p.y<3.39 && abs(p.x)<1.74 && abs(p.z)<1.22)
            haze=odour*plume(p)*2.76;
        // Single-scattered white light with a forward phase function.
        float mu=dot(normalize(l),rd);
        float phase=.84/pow(1.16-.8*mu,1.5);
        float cone=1.-smoothstep(.139,.218,r);
        float streak=noise3(vec3(dot(l.xz,normalize(vec2(.91,-.413)))/dz*46.,.12*now,31.));
        float shaft=cone*(.45+1.29*streak)*smoothstep(.14,2.3,p.y);
        float scatter=mix(1.,.42,disco)*shaft*(.003+.254*smoothstep(1.93,3.,p.y))*keyPower*phase;
        float absorb=1.-exp(-(haze+scatter)*stride);
        vec3 green=mix(vec3(.23,.289,.044),vec3(.535,.615,.172),cone*.57+.31*noise3(p*3.));
        vec3 tint=(haze*green+scatter*vec3(3.1,2.96,2.75))/max(.0001,haze+scatter);
        light+=trans*absorb*tint;
        trans*=1.-absorb;
    }
    gl_FragColor=shafts(vec4(light,1.-trans),rd,limit);
}
