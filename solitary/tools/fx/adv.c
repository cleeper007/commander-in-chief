// trilinear semi-lagrangian advection. mode: 0 clamp/zero outside, 1 periodic. cc -O3 -march=native -fopenmp -shared -fPIC
#include <math.h>
#include <stdlib.h>
static inline float at(const float*f,int nx,int ny,int nz,int x,int y,int z,int per){
  if(per){x=(x%nx+nx)%nx;y=(y%ny+ny)%ny;z=(z%nz+nz)%nz;}
  else{ if(x<0)x=0; if(y<0)y=0; if(z<0)z=0; if(x>=nx)x=nx-1; if(y>=ny)y=ny-1; if(z>=nz)z=nz-1; }
  return f[(size_t)(z*ny+y)*nx+x];
}
static inline float tri(const float*f,int nx,int ny,int nz,float x,float y,float z,int per,float*mn,float*mx){
  int i=(int)floorf(x),j=(int)floorf(y),k=(int)floorf(z); float a=x-i,b=y-j,c=z-k; float v[8]; int n=0;
  if(i>=0&&j>=0&&k>=0&&i<nx-1&&j<ny-1&&k<nz-1){ const float*p=f+(size_t)(k*ny+j)*nx+i; size_t sy=nx,sz=(size_t)nx*ny;
    v[0]=p[0];v[1]=p[1];v[2]=p[sy];v[3]=p[sy+1];v[4]=p[sz];v[5]=p[sz+1];v[6]=p[sz+sy];v[7]=p[sz+sy+1]; }
  else for(int dz=0;dz<2;dz++)for(int dy=0;dy<2;dy++)for(int dx=0;dx<2;dx++) v[n++]=at(f,nx,ny,nz,i+dx,j+dy,k+dz,per);
  if(mn){float lo=v[0],hi=v[0];for(int q=1;q<8;q++){if(v[q]<lo)lo=v[q];if(v[q]>hi)hi=v[q];}*mn=lo;*mx=hi;}
  float x0=v[0]+(v[1]-v[0])*a,x1=v[2]+(v[3]-v[2])*a,x2=v[4]+(v[5]-v[4])*a,x3=v[6]+(v[7]-v[6])*a;
  float y0=x0+(x1-x0)*b,y1=x2+(x3-x2)*b; return y0+(y1-y0)*c;
}
// MacCormack advect f->out by velocity (u,v,w) in cells/unit time
void advect(const float*f,float*out,const float*u,const float*v,const float*w,int nx,int ny,int nz,float dt,int per,int mac){
  size_t N=(size_t)nx*ny*nz; float*t=mac?malloc(N*4):0; float*lo=mac?malloc(N*4):0,*hi=mac?malloc(N*4):0;
  float*dst=mac?t:out;
  #pragma omp parallel for
  for(int z=0;z<nz;z++)for(int y=0;y<ny;y++)for(int x=0;x<nx;x++){ size_t i=(size_t)(z*ny+y)*nx+x;
    dst[i]=tri(f,nx,ny,nz,x-dt*u[i],y-dt*v[i],z-dt*w[i],per,mac?lo+i:0,mac?hi+i:0); }
  if(!mac) return;
  #pragma omp parallel for
  for(int z=0;z<nz;z++)for(int y=0;y<ny;y++)for(int x=0;x<nx;x++){ size_t i=(size_t)(z*ny+y)*nx+x;
    float b=tri(t,nx,ny,nz,x+dt*u[i],y+dt*v[i],z+dt*w[i],per,0,0); float r=t[i]+0.5f*(f[i]-b);
    out[i]=r<lo[i]?lo[i]:r>hi[i]?hi[i]:r; }
  free(t);free(lo);free(hi);
}
