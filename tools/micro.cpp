// Build: c++ -std=c++17 -O3 -pthread tools/micro.cpp -o /tmp/micro && /tmp/micro
// Reuse the original dense field and illumination, with an independent sampling
// lattice. A sparse cell list plus the sign changes implies the connectivity.
#pragma GCC diagnostic push
#pragma GCC diagnostic ignored "-Wreturn-type"
#define main traditional_generator
#include "sculpt.cpp"
#undef main
#pragma GCC diagnostic pop
#include <cstdlib>

int main(int argc,char**argv){
    sculpt();
    const int n=argc>1?atoi(argv[1]):54, n2=n*n;
    float unit=3.52f/n;
    V tip=stroke.back().pos;
    V start=tip-V{round((tip.x-origin.x)/unit),round((tip.y-origin.y)/unit),round((tip.z-origin.z)/unit)}*unit;
    const int directions[]={1,n,n2};
    auto grid=[&](int i){return start+V{float(i%n),float(i/n%n),float(i/n2)}*unit;};
    vector<float> d(n*n*n);
    for(int i=0;i<n*n*n;i++){
        const V p=grid(i);
        d[i]=sdf(p);
        // Ensure the very end stays connected when sampled on a coarse lattice.
        if((p-tip).len()<.30f)
            for(int j=288;j<=300;j++)d[i]=min(d[i],(p-stroke[j].pos).len()-max(.037f,stroke[j].r));
    }
    vector<unsigned char> cells, positionX, positionYZ;
    int prior=0, faces=0;
    for(int i=0;i<n*n*n-n2-n-1;i++){
        if(i%n==n-1||i/n%n==n-1)continue;
        V sum{};int edges=0,mask=d[i]<0?8:0;
        for(int c=0;c<8;c++){
            int m=i+(c&1)+(c>>1&1)*n+(c>>2)*n2;
            for(int k=0;k<3;k++) if(!(c&(1<<k))){
                int other=m+directions[k];
                if((d[m]<0)==(d[other]<0))continue;
                if(c==0){mask|=1<<k;faces+=2;}
                sum=sum+grid(m)+(grid(other)-grid(m))*(d[m]/(d[m]-d[other]));
                edges++;
            }
        }
        if(edges==0)continue;
        V p=sum*(1.f/edges);
        V local=(p-grid(i))*(1.f/unit);
        // Quantize to the centre of each bin so adjacent cells never coincide.
        auto nib=[](float q){return clamp(int(16*q),0,15);};
        int gap=i-prior;
        while(gap>255){cells.push_back(0);gap-=255;}
        cells.push_back(gap);prior=i;
        positionX.push_back(mask|nib(local.x)<<4);
        positionYZ.push_back(nib(local.y)|nib(local.z)<<4);
        pts.push_back(p);
    }
    vector<unsigned char> nx(pts.size()),ny(nx),ao(nx),sun(nx);
    parallel(pts.size(),[&](int i){
        V p=pts[i];
        // Low-pass only the subcell noise, retaining natural surface creases.
        auto df=[&](V step){return sdf(p+step)-sdf(p-step);};
        float h=.57f*unit;
        V norm=V{df({h,0,0}),df({0,h,0}),df({0,0,h})}.unit();
        if(norm.len()<.001f)norm=normal(p);
        Light light=lights(p-norm*sdf(p),norm,128);
        ao[i]=light[0];sun[i]=light[1];
        V v=norm*(1.f/max(.00001f,abs(norm.x)+abs(norm.y)+abs(norm.z)));
        float x=v.x,y=v.y;
        if(v.z<0){x=copysign(1-abs(v.y),v.x);y=copysign(1-abs(v.x),v.y);}
        nx[i]=round(127.5f*(x+1));ny[i]=round(127.5f*(y+1));
    });
    const char* path=argc>2?argv[2]:"public/data/micro.bin";
    FILE* out=fopen(path,"wb");if(!out)return 1;
    uint32_t header[]={uint32_t(n),uint32_t(pts.size()),uint32_t(faces)};
    float xyz[]={start.x,start.y,start.z};
    fwrite(header,4,3,out);fwrite(xyz,4,3,out);
    for(auto bytes:{&positionX,&positionYZ,&nx,&ny,&ao,&sun,&cells})
        fwrite(bytes->data(),1,bytes->size(),out);
    printf("%d-grid: %zu vertices, %d triangles, %ld bytes\n",n,pts.size(),faces,ftell(out));
    fclose(out);
}
