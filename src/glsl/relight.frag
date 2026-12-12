uniform float keyPower, hasWater;
uniform sampler2D wetTex, normalsTex;
// Reuse the cached geometry depth to shade the moving beams without
// intersecting the BVH or marching the reflected ray each frame.
vec3 relight(vec3 p, vec3 base){
    vec3 n;
    vec3 v=normalize(eye-p);
    bool ground=p.y<.002;
    float water=0.;
    if(ground){
        n=vec3(0.,1.,0.);
        water=hasWater*textureLod(wetTex,p.xz/8.+.5,0.).r;
    }else{
        n=normalize(texture2D(normalsTex,coord).xyz*2.-1.);
    }
    vec3 energy=vec3(0.);
    float strength=0.;
    for(int i=0;i<3;i++){
        vec3 light=bulbs[i]-p;
        float d=length(light);
        vec3 l=light/d;
        float offset=1.+dot(l,axes[i]);
        float cone=1.-smoothstep(.001,.031,offset);
        float spot=power[i]*(.57*cone+.43*cone*cone);
        float nl=max(0.,dot(n,l));
        vec3 h=normalize(l+v);
        float nh=max(0.,dot(n,h));
        if(ground){
            float reflected=pow(nh,9.);
            energy+=colors[i]*spot*(.62+.38*water+.35*water*reflected);
        }else{
            // A glancing specular film picks up the color of each head.
            float spec=pow(nh,22.)+.53*pow(nh,5.);
            float gloss=smoothstep(.03,.31,base.g*2.+base.r);
            float rim=pow(1.-clamp(dot(n,v),.0,1.),2.);
            energy+=colors[i]*(spot+.15)*nl*(vec3(.035+.105*rim)+
                base*.61+spec*(.08+.56*gloss));
        }
        strength+=spot;
    }
    vec3 c;
    if(ground){
        // Tint diffuse white through the light pools, retaining the darker
        // contact occlusion and the reflected image on the liquid.
        c=base*max(.32,1.-.64*strength)+energy*(.24+.68*base);
    }else{
        c=base*.84+energy/(.86+.58*energy);
    }
    return mix(base,c,min(1.,keyPower));
}
void main(){
    float depth=texture2D(depthTex,coord).r;
    gl_FragDepth=depth;
    vec3 base=texture2D(colorTex,coord).rgb;
    if(disco>.5){
        vec3 p=unproject(coord,depth);
        if(dot(p,p)<24.)base=relight(p,base);
    }
    gl_FragColor=vec4(base,1.);
}
