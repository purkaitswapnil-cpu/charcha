// Grounds and materials worked out pixel by pixel on the graphics chip: liquid chrome, psychedelic bands, a vaporwave sky,
// balloons, leather, paper and the rest. Returns a canvas to draw from at once, or null where there is no chip to use.
const HEAD = `#version 300 es
precision highp float;
out vec4 O;
uniform vec2 R; uniform float T, S, M; uniform vec3 C[6]; uniform vec4 A, B;
float h1(vec2 p){ p=fract(p*vec2(123.34,456.21)+S*0.013); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float vn(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.3; a*=.5; } return s; }
float rbox(vec2 p, vec4 b, float r){ vec2 q=abs(p-b.xy)-b.zw+r; return length(max(q,0.))+min(max(q.x,q.y),0.)-r; }
float smin(float a,float b,float k){ float h=clamp(.5+.5*(b-a)/k,0.,1.); return mix(b,a,h)-k*h*(1.-h); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }
float away(float y){ if(B.z<0.) return 0.; float q=(R.y/R.x-y)*540.; float edge=max(0.,(B.x+B.z-640.)/400.); return smoothstep(B.w+230.,B.w+60.,abs(q-B.y))*(.35+.65*edge); }
float safe(vec2 q){ float d=1e5; if(A.z>0.) d=min(d,rbox(q,A,60.)); if(B.z>0.) d=min(d,rbox(q,B,40.)); return d; }
`;
// A: the piece, B: the words (middle and half size, in 1080-wide units); q: this pixel in the same units, y down.
const BODY = {
  chrome: `
float map(vec3 p){ float d=1e5; float w=R.y/R.x;
  for(int i=0;i<8;i++){ float f=float(i); vec2 k=vec2(h1(vec2(f,1.7)),h1(vec2(f,9.1))); float side=mod(f,2.)<.5?-1.:1.;
    vec3 c=vec3(side*(.86+.34*k.x),(k.y*2.-1.)*w*1.02,(k.x-.5)*.5); c.x+=.1*sin(T*.5+f*1.3); c.y+=.12*cos(T*.43+f*2.1); c.x+=side*.34*away(c.y);
    d=smin(d,length(p-c)-(.16+.26*k.x*k.y+.1*k.x),.36); }
  d=smin(d,length(p-vec3(sin(T*.3+S)*.5,w*1.02,0.))-.34,.4); d=smin(d,length(p-vec3(cos(T*.27+S)*.6,-w*1.04,0.))-.3,.4);
  return d+.012*sin(9.*p.x+T)*sin(8.*p.y)*sin(7.*p.z); }
vec3 env(vec3 r){ float y=r.y*.5+.5; vec3 c=mix(vec3(.03,.035,.06),vec3(.62,.68,.85),smoothstep(.52,.95,y));
  c+=vec3(1.)*smoothstep(.06,.0,abs(y-.62)-.03)*.95; c+=vec3(.9,.95,1.)*smoothstep(.04,.0,abs(r.x*.7+r.y*.2-.35)-.04);
  c=mix(c,vec3(.02,.02,.03),smoothstep(.03,.0,abs(y-.5)-.05)); c+=C[1]*.55*smoothstep(.35,.1,y)+C[2]*.35*smoothstep(.2,.9,r.x)+C[3]*.4*smoothstep(.1,.8,-r.x)*smoothstep(.2,.6,y); return c; }
void main(){ vec2 f=gl_FragCoord.xy; vec2 uv=(2.*f-R)/R.x; float g=fbm(uv*1.3+T*.04);
  vec3 col=mix(C[0],C[0]*1.5+.05*C[1],smoothstep(.2,.9,g)); col+=.10*C[2]*smoothstep(.9,.0,length(uv-vec2(.5,.7)))+.10*C[1]*smoothstep(1.1,.0,length(uv+vec2(.6,.5)));
  vec3 ro=vec3(uv,2.),rd=vec3(0.,0.,-1.); float t=0.; bool hit=false; for(int i=0;i<46;i++){ float d=map(ro+rd*t); if(d<.0015){hit=true;break;} t+=d*.85; if(t>4.)break; }
  if(hit){ vec3 p=ro+rd*t; vec2 e=vec2(.003,0.); vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
    vec3 r=reflect(rd,n); float fr=pow(1.-max(n.z,0.),3.); vec3 m=env(r); m*=mix(vec3(.92,.95,1.02),C[1]*.6+.5,fr*.55); m+=.18*vec3(sin(n.x*5.+S),sin(n.y*5.+2.),sin(n.z*6.+4.))*fr; col=m; }
  vec2 q=vec2(f.x,R.y-f.y)*1080./R.x; float k=smoothstep(70.,-20.,safe(q)); col=mix(col,C[0]*.9+.02,k*(hit?.0:.55)); O=vec4(col,1.); }`,
  psych: `
void main(){ vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)*1080./R.x; vec2 w=q/520.;
  vec2 k=vec2(fbm(w+vec2(0.,T*.12)+S),fbm(w+vec2(5.2,1.3)-T*.1)); vec2 z=w+1.5*(k-.5);
  float d=safe(q); float base=d>9e4?length(q-vec2(540.,R.y/R.x*540.)):d;
  float v=base+230.*(fbm(z*1.25)-.5)+46.*sin(z.x*3.2+T*.9)*sin(z.y*2.6-T*.7);
  float b=v/58.-T*.55; float i=floor(b),e=fract(b); int n=int(mod(i,5.)); vec3 c=n==0?C[1]:n==1?C[2]:n==2?C[3]:n==3?C[4]:C[5];
  float aa=fwidth(b)*1.2; int m=int(mod(i+1.,5.)); vec3 c2=m==0?C[1]:m==1?C[2]:m==2?C[3]:m==3?C[4]:C[5]; c=mix(c,c2,smoothstep(1.-aa,1.,e));
  float calm=base+60.*(fbm(z*1.6+3.)-.5); float in1=smoothstep(8.,-2.,calm-30.); if(d<9e4) c=mix(c,C[0],in1);
  O=vec4(c,1.); }`,
  vapor: `
void main(){ vec2 f=gl_FragCoord.xy; vec2 q=vec2(f.x,R.y-f.y)*1080./R.x; float H=R.y/R.x*1080.; float hz=H*.66; vec3 c;
  vec2 s=A.z>0.?vec2(540.,clamp(A.y,H*.3,hz-120.)):vec2(540.,hz*.62); float rad=clamp(max(A.z,A.w)*1.02,250.,400.);
  float y=q.y/hz; c=mix(C[0],mix(C[1],C[2],smoothstep(.45,1.05,y)),smoothstep(.1,.85,y)); c=mix(c,C[3],smoothstep(.86,1.03,y)*.85);
  vec2 g=floor(q/7.); float st=h1(g); c+=step(.9965,st)*(.5+.5*sin(T*3.+st*90.))*(1.-smoothstep(.3,.7,y));
  float d=length(q-s)-rad; vec3 sun=mix(C[3],C[2],smoothstep(-rad,rad,q.y-s.y)); float yy=(q.y-s.y)/rad; float bar=step(0.02,yy)*step(fract(yy*7.-T*.22),.16+.42*yy); c+=C[2]*.35*exp(-max(d,0.)/120.); c=mix(c,sun,smoothstep(1.5,-1.5,d)*(1.-bar));
  float m=hz-150.*pow(fbm(vec2(q.x/210.+S,2.)),1.6)*1.6-18.; if(q.y>m&&q.y<hz){ float e=smoothstep(0.,40.,q.y-m); c=mix(C[4]*1.2,C[0]*.6,e); c+=C[1]*.25*smoothstep(6.,0.,q.y-m); }
  if(q.y>=hz){ float z=1./max((q.y-hz)/H+.012,.004); float x=(q.x-540.)*z*.0016; float gx=abs(fract(x*1.1)-.5),gy=abs(fract(z*.17+T*.5)-.5); float fx=fwidth(x*1.1),fy=fwidth(z*.17); float l=max(smoothstep(.5-fx*1.6,.5,gx+fx*.4),smoothstep(.5-fy*1.6,.5,gy+fy*.4)); float fade=smoothstep(0.,.1,(q.y-hz)/H); c=mix(C[0]*.55,C[0]*.9,fade); c=mix(c,C[4],l*(.35+.65*fade)); c+=C[1]*.5*exp(-(q.y-hz)/26.); }
  if(B.z>0.){ float k=smoothstep(60.,-30.,rbox(q,B,40.)); c=mix(c,C[0]*.75,k*.55); }
  c*=.97+.03*sin(q.y*3.14159); O=vec4(c,1.); }`,
  inflate: `
float heart(vec3 p){ p.y-=.02; p.x=abs(p.x); vec2 q=vec2(p.x*.9,p.y*.95-.1-sqrt(p.x)*.28); return (length(vec2(length(q)-.0,p.z*1.25))-.42)*.6; }
float star(vec3 p){ float a=atan(p.x,p.y),r=length(p.xy); float k=.36+.13*cos(a*5.); return (length(vec2(max(r-k*.55,0.),p.z*1.1))-.2)*.75; }
float torus(vec3 p){ return length(vec2(length(p.xy)-.33,p.z))-.18; }
float pill(vec3 p){ p.y-=clamp(p.y,-.26,.26); return length(p)-.2; }
float flower(vec3 p){ float d=length(p)-.2; for(int i=0;i<5;i++){ float a=6.2832*float(i)/5.; d=smin(d,length(p-vec3(cos(a)*.27,sin(a)*.27,0.))-.19,.06);} return d; }
float one(vec3 p,int k){ return k==0?heart(p):k==1?star(p):k==2?torus(p):k==3?pill(p):k==4?flower(p):length(p)-.34; }
int id=0;
float map(vec3 p){ float d=1e5; float w=R.y/R.x; for(int i=0;i<7;i++){ float f=float(i); vec2 k=vec2(h1(vec2(f,3.1)),h1(vec2(f,7.7))); float side=mod(f,2.)<.5?-1.:1.;
   vec3 c=vec3(side*(.84+.2*k.x),(f/6.*2.-1.)*w*.97+(k.y-.5)*.2,-.2*k.y); c.y+=.03*sin(T*1.1+f*2.); c.x+=side*.34*away(c.y); float s=.62+.5*k.y; vec3 q=(p-c)/s; q.xy*=rot((k.x-.5)*1.4+.12*sin(T*.8+f)); q.xz*=rot(.5*sin(T*.6+f*1.7)+(k.y-.5)*.9); float e=one(q,int(mod(f+floor(S),6.)))*s; if(e<d){d=e;id=i;} } return d; }
void main(){ vec2 f=gl_FragCoord.xy; vec2 uv=(2.*f-R)/R.x; vec3 col=mix(C[0],C[0]*.0+mix(C[0],vec3(1.),.55),smoothstep(-1.2,1.3,uv.y+uv.x*.3));
  vec3 ro=vec3(uv,2.4),rd=vec3(0.,0.,-1.); float t=0.; bool hit=false; float near=1.; for(int i=0;i<52;i++){ float d=map(ro+rd*t); near=min(near,d); if(d<.002){hit=true;break;} t+=d*.8; if(t>4.4)break; }
  vec2 q=vec2(f.x,R.y-f.y)*1080./R.x;
  if(hit){ map(ro+rd*t); int me=id; vec3 p=ro+rd*t; vec2 e=vec2(.004,0.); vec3 n=normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));
    int k=int(mod(float(me),4.)); vec3 c=k==0?C[1]:k==1?C[2]:k==2?C[3]:C[4]; vec3 L=normalize(vec3(-.5,.75,.8)); float df=max(dot(n,L),0.),sp=pow(max(dot(reflect(rd,n),L),0.),46.),fr=pow(1.-max(n.z,0.),2.6);
    col=c*(.52+.62*df)+vec3(1.)*sp*.95+mix(c,vec3(1.),.6)*fr*.45*(.4+.6*max(n.y,0.)); col+=vec3(1.)*.35*smoothstep(.8,1.,dot(reflect(rd,n),normalize(vec3(.6,.35,.6))));
    col=mix(col,c*.42,smoothstep(.1,-.9,n.y)*.5); }
  else col=mix(col,col*.86,smoothstep(.09,.0,near)*.5);
  float k=smoothstep(40.,-30.,B.z>0.?rbox(q,B,40.):1e5); col=mix(col,mix(C[0],vec3(1.),.35),k*(hit?.0:.0)); O=vec4(col,1.); }`,
  // Materials. M: 0 leather, 1 velvet, 2 wood, 3 brushed metal, 4 aged plate, 5 paper, 6 washi, 7 grunge, 8 concrete, 9 felt paper
  mat: `
void main(){ vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)*1080./R.x; vec3 c=C[0]; float H=R.y/R.x*1080.; vec2 uv=q/1080.; int m=int(M+.5);
  if(m==0){ vec2 g=q/13.; vec2 i=floor(g); float d1=9.,d2=9.; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 o=vec2(float(x),float(y)); vec2 p=o+vec2(h1(i+o),h1(i+o+31.))-fract(g); float d=length(p*vec2(1.,1.15)); if(d<d1){d2=d1;d1=d;}else if(d<d2)d2=d; }
    float cell=smoothstep(.02,.3,d2-d1); float lit=.82+.26*cell-.12*d1; float big=fbm(q/240.); c*=lit*(.82+.34*big); c+=.04*(vn(q/2.)-.5); float v=length((uv-vec2(.5,H/2160.))*vec2(1.,1080./H)); c*=1.08-.5*v*v; }
  else if(m==1){ float n=vn(q/2.2)*.5+vn(q/5.)*.5; c*=.9+.16*n; c*=.94+.12*fbm(q/190.); }
  else if(m==2){ float r=fbm(vec2(q.x/30.,q.y/620.)); float ring=sin((q.x+r*190.+fbm(q/400.)*260.)/21.); float gr=vn(vec2(q.x/1.6,q.y/70.)); c*=.84+.16*ring*.5+.14*gr+.12*r; }
  else if(m==3){ float n=vn(vec2(q.x/300.,q.y/1.1))*.6+vn(vec2(q.x/90.,q.y/2.3))*.4; c*=.9+.16*n; c*=1.+.1*sin(q.x/230.+S); }
  else if(m==4){ float r=fbm(q/150.),n=fbm(q/34.); c*=.72+.4*r; c=mix(c,C[1],smoothstep(.52,.78,n)*.38); c=mix(c,C[2],smoothstep(.6,.85,fbm(q/78.+9.))*.26); c*=.93+.1*vn(q/2.5); float sc=smoothstep(.993,1.,vn(vec2(q.x/240.+q.y/30.,q.y/2.)))*.5; c+=sc*.12; }
  else if(m==5){ c*=.965+.06*vn(q/2.6)-.05*abs(fbm(q/60.)-.5); c*=.98+.03*vn(vec2(q.x/1.4,q.y/26.)); }
  else if(m==6){ float f=vn(vec2(q.x/3.,q.y/60.)+fbm(q/40.)*3.); c*=.955+.05*vn(q/2.2)+.02*f; c=mix(c,c*.9,smoothstep(.62,.8,fbm(q/210.))*.35); }
  else if(m==7){ float a=fbm(q/120.),b=fbm(q/22.+4.); c*=.86+.2*a; c=mix(c,c*.6,smoothstep(.56,.78,b)*smoothstep(.35,.7,a)*.5); c=mix(c,C[1],smoothstep(.69,.74,fbm(q/46.+20.))*.55); float s=vn(q/1.8); c=mix(c,C[1],step(.95,s)*.16*smoothstep(.3,.7,a)); float l=smoothstep(.988,1.,vn(vec2(q.x/2.2,q.y/300.+S))); c=mix(c,vec3(.97),l*.5); float e=min(min(q.x,1080.-q.x),min(q.y,H-q.y)); c=mix(c*.62,c,smoothstep(0.,130.+90.*a,e+60.*(b-.5))); }
  else if(m==8){ c*=.9+.12*fbm(q/90.)+.05*vn(q/2.); float p=smoothstep(.74,.77,vn(q/15.+S)); c*=1.-.28*p*vn(q/80.); }
  else { c*=.97+.05*vn(q/1.9); }
  O=vec4(c,1.); }`,
  glitch: `
void main(){ vec2 q=vec2(gl_FragCoord.x,R.y-gl_FragCoord.y)*1080./R.x; float H=R.y/R.x*1080.; float bt=floor(T*7.); vec3 c=C[0]; c+=.05*C[4]*smoothstep(1000.,0.,length(q-vec2(820.,H*.18)))+.06*C[3]*smoothstep(900.,0.,length(q-vec2(180.,H*.86)));
  vec2 g=vec2(floor(q.x/54.),floor(q.y/27.)); float gl=max(smoothstep(.97,1.,fract(q.x/54.)),smoothstep(.94,1.,fract(q.y/54.))); c+=.045*gl*C[1];
  float s=safe(q); float out1=smoothstep(-10.,60.,s);
  for(int i=0;i<9;i++){ float f=float(i); float y0=h1(vec2(f,1.+bt*.0+S))*H; float hh=8.+h1(vec2(f,2.))*60.; if(abs(q.y-y0)<hh){ float j=h1(vec2(floor(q.y/6.),f+bt)); float x=fract((q.x+j*900.)/ (220.+400.*h1(vec2(f,5.)))); float k=step(.62,x)*step(.35,h1(vec2(floor(q.x/ (18.+60.*j)),f+bt))); vec3 col=i%3==0?C[1]:i%3==1?C[3]:C[2]; c=mix(c,col*(.5+.5*j),k*out1*.85); } }
  float n=h1(floor(q/vec2(6.,3.))+bt); c+=.05*(n-.5); c*=.86+.14*sin(q.y*1.57); float sweep=smoothstep(60.,0.,abs(q.y-mod(T*420.+S*99.,H+300.))); c+=.07*sweep*C[1]; O=vec4(c,1.); }`,
};

let gl = null, cv = null, lost = false;
const progs = new Map();
function start() {
  if (gl || lost) return gl;
  cv = document.createElement('canvas');
  gl = cv.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!gl) { lost = true; return null; }
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; progs.clear(); lost = true; });
  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  return gl;
}
function program(name) {
  if (progs.has(name)) return progs.get(name);
  const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(name, gl.getShaderInfoLog(s)); return s; };
  const p = gl.createProgram();
  gl.attachShader(p, sh(gl.VERTEX_SHADER, '#version 300 es\nin vec2 p; void main(){ gl_Position=vec4(p,0.,1.); }'));
  gl.attachShader(p, sh(gl.FRAGMENT_SHADER, HEAD + BODY[name]));
  gl.bindAttribLocation(p, 0, 'p');
  gl.linkProgram(p);
  const ok = gl.getProgramParameter(p, gl.LINK_STATUS);
  if (!ok) console.error(name, gl.getProgramInfoLog(p));
  const at = Object.fromEntries(['R', 'T', 'S', 'M', 'C', 'A', 'B'].map((n) => [n, gl.getUniformLocation(p, n)]));
  const out = ok ? { p, at } : null;
  progs.set(name, out);
  return out;
}
const hex = (c) => { const n = parseInt(c.slice(1, 7), 16); return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]; };
/** Draws one. o: { t, seed, mode, colors: six hexes, A, B: boxes [x, y, w, h] in 1080-wide units or null }. */
export function shade(name, w, h, { t = 0, seed = 0, mode = 0, colors, A = null, B = null }) {
  if (!start()) return null;
  const pr = program(name);
  if (!pr) return null;
  w = Math.max(2, Math.round(w));
  h = Math.max(2, Math.round(h));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  gl.viewport(0, 0, w, h);
  gl.useProgram(pr.p);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const box = (b) => (b ? [b[0] + b[2] / 2, b[1] + b[3] / 2, b[2] / 2, b[3] / 2] : [0, 0, -1, -1]);
  gl.uniform2f(pr.at.R, w, h);
  gl.uniform1f(pr.at.T, t);
  gl.uniform1f(pr.at.S, seed % 97);
  gl.uniform1f(pr.at.M, mode);
  gl.uniform3fv(pr.at.C, new Float32Array(Array.from({ length: 6 }, (_, i) => hex(colors[i % colors.length])).flat()));
  gl.uniform4fv(pr.at.A, box(A));
  gl.uniform4fv(pr.at.B, box(B));
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  return cv;
}
