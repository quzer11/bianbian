varying vec2 coord;
uniform mat4 clipToWorld, worldToClip;
uniform vec3 eye;
uniform sampler2D colorTex, depthTex;
vec3 unproject(vec2 uv,float d) {
    vec4 pos=clipToWorld*vec4(uv*2.-1.,d*2.-1.,1.);
    return pos.xyz/pos.w;
}
vec3 project(vec3 pos) {
    vec4 uv=worldToClip*vec4(pos,1.);
    return .5+.5*uv.xyz/uv.w;
}
