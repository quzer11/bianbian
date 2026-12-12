varying vec2 coord;
uniform sampler2D colorTex, vapor;
void main(){
    vec3 base=texture2D(colorTex,coord).rgb;
    vec4 gas=texture2D(vapor,coord);
    vec3 result=base*(1.-gas.a)+gas.rgb;
    gl_FragColor=vec4(result,1.);
    #include <colorspace_fragment>
}
