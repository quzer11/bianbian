// c++ -O3 -std=c++17 -pthread tools/sculpt.cpp -o /tmp/sculpt && /tmp/sculpt
// Add -DQUICK to emit public/data/{quick,soft}.bin for first interaction.
// Swept, tapered clay, surface nets and deterministic cosine-ray irradiance.
#include <algorithm>
#include <array>
#include <atomic>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <thread>
#include <vector>
using namespace std;
struct V {
    float x,y,z;
    V operator+(V b)const{return{x+b.x,y+b.y,z+b.z};}
    V operator-(V b)const{return{x-b.x,y-b.y,z-b.z};}
    V operator*(float k)const{return{x*k,y*k,z*k};}
    float dot(V b)const{return x*b.x+y*b.y+z*b.z;}
    float len()const{return sqrt(dot(*this));}
    V unit()const{return *this*(1/max(1e-7f,len()));}
    V cross(V b)const{return{y*b.z-z*b.y,z*b.x-x*b.z,x*b.y-y*b.x};}
};
float mixf(float a,float b,float f){return a+f*(b-a);}
float sm(float x){x=clamp(x,0.f,1.f);return x*x*(3-2*x);}
float rand1(unsigned h){
    h^=h>>16;h*=0x7feb352d;h^=h>>15;h*=0x846ca68b;h^=h>>16;
    return h*(2.f/4294967296.f)-1.f;
}
float noise(V p){
    float x=floor(p.x),y=floor(p.y),z=floor(p.z);
    unsigned h=int(x)+391u*int(y)+77837u*int(z);
    auto row=[&](unsigned k){return mixf(rand1(k),rand1(k+1),sm(p.x-x));};
    auto layer=[&](unsigned k){return mixf(row(k),row(k+391),sm(p.y-y));};
    return mixf(layer(h),layer(h+77837),sm(p.z-z));
}
template<class F>void parallel(int count,F fn) {
    atomic<int> next{0}; vector<thread> workers;
    for(int i=0;i<min(12u,max(1u,thread::hardware_concurrency()));i++)
        workers.emplace_back([&]{for(;;){int k=next++;if(k>=count) break;fn(k);}});
    for(auto &th:workers) th.join();
}
#ifdef QUICK
// Centre one lattice point on the narrow tip to keep it on the coarser grid.
constexpr int N=72, W=160;
const V origin={-1.775f,-.35f,-1.79f};
const char *meshPath="public/data/quick.bin", *floorPath="public/data/soft.bin";
#else
constexpr int N=186, W=384;
const V origin={-1.76f,-.36f,-1.76f};
const char *meshPath="public/data/coil.bin", *floorPath="public/data/light.bin";
#endif
constexpr int NN=N*N, K=N*N*N;
constexpr float step=3.52f/N;
vector<float> field(K,.5f);
V at(int i){return origin+V{float(i%N),float(i/N%N),float(i/NN)}*step;}
float sdf(V pos){
    V q=(pos-origin)*(1/step);
    float bound=max({-q.x,-q.y,-q.z,q.x-N+2,q.y-N+2,q.z-N+2});
    if(bound>0)return .035f+step*bound;
    int i=int(q.x)+N*int(q.y)+NN*int(q.z);
    float x=q.x-int(q.x),y=q.y-int(q.y),z=q.z-int(q.z);
    auto col=[&](int j){return mixf(field[j],field[j+1],x);};
    auto layer=[&](int j){return mixf(col(j),col(j+N),y);};
    return mixf(layer(i),layer(i+NN),z);
}
V normal(V p){
    const float h=.016f;
    auto diff=[&](V e){return sdf(p+e)-sdf(p-e);};
    return V{diff({h,0,0}),diff({0,h,0}),diff({0,0,h})}.unit();
}
struct Ball {V pos;float r;};
vector<Ball> stroke;
void draw() {
    // Radius from axis, elevation and section radius. One sample per quarter-turn.
    V keys[]={{.80f,.21f,.38f},{.932f,.271f,.52f},{.947f,.282f,.546f},
      {.903f,.338f,.542f},{.81f,.566f,.502f},{.746f,.789f,.48f},
      {.651f,.989f,.455f},{.569f,1.095f,.449f},{.486f,1.292f,.41f},
      {.379f,1.469f,.39f},{.296f,1.612f,.35f},{.195f,1.747f,.32f},
      {.099f,1.879f,.273f},{.079f,2.013f,.18f},{.044f,2.15f,.1f},
      {.06f,2.246f,.021f}};
    for(int i=0;i<=300;i++){
        float f=i/20.f; int k=min(14,int(f)); float t=f-k;
        V a=keys[max(0,k-1)],b=keys[k],c=keys[k+1],d=keys[min(15,k+2)];
        V v=b+((c-a)+((a*2-b*5+c*4-d)+(b*3-c*3+d-a)*t)*t)*(.5f*t);
        float ang=f*1.5707963f-.36f;
        float x=sin(ang)*v.x+.045f*sin(ang*1.43f)-.024f;
        float z=-cos(ang)*v.x+.037f*cos(ang*2.16f);
        float y=v.y+.026f*sin(ang*1.7f-.8f)+.021f*sin(ang*2.1f);
        float r=v.z*(1+.031f*sin(ang*2.43f)+.023f*cos(ang*4.2f));
        if(f>12) {
            float w=sm((f-12)/2.9f);
            x=mixf(x,.079f-.34f*powf((f-12)/3,2.9f),w);
            z=mixf(z,.065f,w); y=mixf(y,2.29f+.09f*(f-15),w);
        }
#ifdef QUICK
        r+=.016f*sm((f-14.4f)/.55f);
#endif
        stroke.push_back({{.91f*x+.414f*z,y,-.414f*x+.91f*z},r});
    }
}
void sculpt() {
    draw();
    parallel(N,[&](int z){
        for(int i=z*NN;i<(z+1)*NN;i++){
            V p=at(i);
            if(p.y>2.78f)continue;
            float ds[7]={1,1,1,1,1,1,1};
            int ids[7]={};
            // Minimize each section first. Blend only different turns of the coil.
            for(int j=0;j<int(stroke.size())-1;j++){
                auto a=stroke[j], b=stroke[j+1];
                V w=p-a.pos;
                if(abs(w.y)>a.r+.48f) continue;
                V e=b.pos-a.pos;
                float s=clamp(w.dot(e)/e.dot(e),0.f,1.f);
                V q=w-e*s;
                q.y*=1.25f;
                float value=q.len()-mixf(a.r,b.r,s);
                int k=j/48;
                if(value<ds[k])ds[k]=value,ids[k]=j;
            }
            int k=min_element(ds,ds+7)-ds;
            float a=ds[k],b=1;
            for(int j=0;j<7;j++) if(abs(ids[j]-ids[k])>32)b=min(ds[j],b);
            float h=max(.071f-abs(a-b),0.f);
            float d=a-h*h/(4*.071f);
            // Soft core fills the centre under the outer winding.
            float core=V{p.x,p.y*.36f-.28f,p.z}.len()-.548f;
            d=min(d,core);
            if(abs(d)<.28f){
                float ridged=abs(noise({p.x*8,p.y*18,p.z*8}));
                float wrinkled=noise({p.x*16,p.y*34,p.z*16});
                float variation=.048f*noise(p*3.4f)+.028f*noise(p*7.8f)+.018f*(ridged-.3f)
                    +.011f*wrinkled+.0075f*noise(p*37)+.004f*noise(p*71);
                d+=variation*(1-.8f*sm((p.y-1.91f)/.36f));
            }
            field[i]=max(d,-p.y-.014f);
        }
    });
}
vector<V> pts;
vector<unsigned> tris;
void surface(){
    vector<int> cells(K,-1);
    int axis[]={1,N,NN},o[]={0,1,N,N+1,NN,NN+1,NN+N,NN+N+1};
    for(int i=0;i<K-NN-N-1;i++){
        if(i%N==N-1||i/N%N==N-1) continue;
        unsigned mask=0;
        for(int k=0;k<8;k++)mask|=(field[i+o[k]]<0)<<k;
        if(mask==0||mask==255)continue;
        V sum{};int count=0;
        for(int k=0;k<8;k++) for(int j=0;j<3;j++)if(!(k&(1<<j))){
            int m=i+o[k],l=m+axis[j];
            if((field[m]<0)==(field[l]<0)) continue;
            sum=sum+at(m)+(at(l)-at(m))*(field[m]/(field[m]-field[l]));
            count++;
        }
        cells[i]=int(pts.size());pts.push_back(sum*(1.f/count));
        for(int j=0;j<3;j++) if((mask&1)!=((mask>>(1<<j))&1)){
            int u=axis[(j+1)%3],v=axis[(j+2)%3];
            if(!(mask&1))swap(u,v);
            unsigned a=cells[i],b=cells[i-u],c=cells[i-u-v],d=cells[i-v];
            if((pts[a]-pts[c]).len()<(pts[b]-pts[d]).len())
                tris.insert(tris.end(),{a,b,c,a,c,d});
            else tris.insert(tris.end(),{a,b,d,b,c,d});
        }
    }
}
float trace(V p, V d, float far) {
    float t=.012f;
    for(int i=0;i<60 && t<far;i++){
        float r=sdf(p+d*t);
        if(r<.0028f)return t;
        t+=max(.004f,.81f*r);
    }
    return far;
}
using Light=array<unsigned char,2>;
Light lights(V p,V n,int rays){
    V u=n.cross(abs(n.y)<.8f?V{0,1,0}:V{1,0,0}).unit(),v=n.cross(u);
    V lamp={-.35f,5.2f,.53f};
    float ao=0,key=0;
    V q=p+n*.009f;
    for(int i=0;i<rays;i++){
        float f=(i+.5f)/rays,phi=i*2.399963f;
        float x=sqrt(f)*cos(phi),y=sqrt(f)*sin(phi);
        V dir=n*sqrt(1-f)+u*x+v*y;
        float t=trace(q,dir,2.95f);
        if(dir.y<0)t=min(t,max(0.f,-q.y/dir.y)*1.12f);
        ao+=1-exp(-2.5f*t);
        V sun=(lamp+V{x,0,y}*1.34f-q).unit();
        if(sun.dot(n)>0 && trace(q,sun,3.f)>=3.f)key+=1;
    }
    return {uint8_t(round(255*ao/rays)),uint8_t(round(255*key/rays))};
}
int main(){
    sculpt();surface();
    printf("%zu points, %zu triangles\n",pts.size(),tris.size()/3);
    vector<int16_t> v(pts.size()*7);
    parallel(pts.size(),[&](int i){
        V p=pts[i],n=normal(p);
        Light light=lights(p,n,128);
        float values[]={p.x,p.y,p.z,n.x,n.y,n.z};
        for(int j=0;j<6;j++){
#ifdef QUICK
            // Keep the full decoder's scale. Dropping low bits improves gzip
            // and bounds position errors to 1/1500 in each dimension.
            int q=j<3?16:256;
            int val=int(round(values[j]*(j<3?12000:32767)/q))*q;
            v[7*i+j]=int16_t(clamp(val,-32768,32768-q));
#else
            v[7*i+j]=int16_t(round(values[j]*(j<3?12000:32767)));
#endif
        }
        v[7*i+6]=light[0]+256*light[1];
    });
    FILE* m=fopen(meshPath,"wb");
    if(!m)return 1;
    unsigned count=pts.size();
    fwrite(&count,4,1,m);fwrite(v.data(),2,v.size(),m);
    // Indices relative to the last surface-net cell, in scan order.
    int prev=0;
    for(int index:tris){int16_t delta=index-prev;if(delta!=index-prev)abort();fwrite(&delta,2,1,m);prev=index;}
    fclose(m);
    vector<Light> ground(W*W);
    parallel(W*W,[&](int i){
        V p={((i%W+.5f)/W-.5f)*7.f,0,((i/W+.5f)/W-.5f)*7.f};
        ground[i]=p.len()>3.36f?Light{255,255}:lights(p,{0,1,0},144);
    });
    FILE* g=fopen(floorPath,"wb");
    if(!g)return 1;
    fwrite(ground.data(),2,ground.size(),g);fclose(g);
}
