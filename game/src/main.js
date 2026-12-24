'use strict';
/* Duskvale — The Sunken Bell. A real-time 3D open world in raw WebGL:
   golden dusk grassland, Mirror Lake, a ruined stone gate, snow peaks,
   a cloaked adventurer and a glowing clover signpost. No engine, no
   assets, no network — every vertex is generated below. */
const canvas=document.getElementById('gl');
const gl=canvas.getContext('webgl',{antialias:true,preserveDrawingBuffer:true});
if(!gl)document.body.innerHTML='<p style="padding:40px">WebGL is not available in this browser.</p>';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),lerp=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
let seed=20261224;const rnd=()=>{seed=(seed*1103515245+12345)&0x7fffffff;return seed/0x7fffffff};
const hash=(x,z)=>{const s=Math.sin(x*127.1+z*311.7)*43758.5453;return s-Math.floor(s)};
const noise=(x,z)=>{const xi=Math.floor(x),zi=Math.floor(z),xf=x-xi,zf=z-zi,u=xf*xf*(3-2*xf),v=zf*zf*(3-2*zf);
 return lerp(lerp(hash(xi,zi),hash(xi+1,zi),u),lerp(hash(xi,zi+1),hash(xi+1,zi+1),u),v)};
const fbm=(x,z)=>noise(x,z)*.55+noise(x*2.1,z*2.1)*.3+noise(x*4.3,z*4.3)*.15;

/* ---------- world layout (concept-art composition) ---------- */
const LAKE={x:16,z:-20,rx:64,rz:35,y:-.35};
const GATE={x:40,z:10,ry:-.5};
const SPAWN={x:-34,z:44};
const CLOVER={x:-27,z:39};
const BRAZIERS=[{x:31,z:18,lit:false},{x:49,z:16,lit:false},{x:40,z:-2,lit:false}];
const BELL={x:40,z:10};
const SHARDS=[[-18,26],[2,34],[24,30],[56,28],[-44,6],[-8,-2],[66,-16],[12,52]]
 .map(([x,z])=>({x,z,got:false}));
const PATH=[[-34,44],[-24,36],[-8,30],[10,27],[26,21],[36,15],[40,10]];

/* ---------- terrain height ---------- */
function groundH(x,z){
 let h=fbm(x*.018+7,z*.018+3)*7-2.2+Math.sin(x*.045)*Math.cos(z*.04)*1.1;
 h+=smooth(18,62,z)*7;                       // southern golden hill (spawn)
 h+=smooth(-58,-120,z)*16;                   // rise toward the snow peaks
 h+=smooth(72,130,x)*13;                     // eastern cliff shoulder
 h+=smooth(-78,-140,x)*10;                   // western ridge
 const d=((x-LAKE.x)/LAKE.rx)**2+((z-LAKE.z)/LAKE.rz)**2;
 h=lerp(-3.4,h,smooth(.42,1.12,d));          // Mirror Lake basin
 const g=Math.hypot(x-GATE.x,z-GATE.z);
 h=lerp(2.6,h,smooth(9,26,g));               // ruins terrace
 const s=Math.hypot(x-SPAWN.x,z-SPAWN.z);
 h=lerp(6.4,h,smooth(6,30,s));               // spawn overlook
 return h;
}
function pathDist(x,z){let m=1e9;for(let i=0;i<PATH.length-1;i++){const[a,b]=[PATH[i],PATH[i+1]];
 const dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1);
 m=Math.min(m,Math.hypot(x-a[0]-dx*t,z-a[1]-dz*t))}return m}

/* ---------- tiny matrix library ---------- */
const M={
 ident:()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
 mul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)
  o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o},
 persp(fov,asp,n,f){const t=1/Math.tan(fov/2),o=new Array(16).fill(0);
  o[0]=t/asp;o[5]=t;o[10]=(f+n)/(n-f);o[11]=-1;o[14]=2*f*n/(n-f);return o},
 look(e,c,up){const z=norm(sub(e,c)),x=norm(cross(up,z)),y=cross(z,x);
  return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]},
 trans:(x,y,z)=>[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1],
 rotY(a){const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]},
 rotX(a){const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]},
 rotZ(a){const c=Math.cos(a),s=Math.sin(a);return[c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]},
 scale:(x,y,z)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1],
};
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>{const l=Math.hypot(...a)||1;return[a[0]/l,a[1]/l,a[2]/l]};

/* ---------- shaders ---------- */
function shader(type,src){const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
 if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))console.error(gl.getShaderInfoLog(s));return s}
function program(vs,fs){const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));
 gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))console.error('LINK',gl.getProgramInfoLog(p));return p}
const VS=`precision mediump float;attribute vec3 aPos;attribute vec3 aNor;attribute vec3 aCol;attribute vec2 aData;
uniform mat4 uMVP;uniform mat4 uModel;uniform float uTime;
varying vec3 vCol;varying vec3 vNor;varying vec3 vWorld;varying vec2 vData;
void main(){vec3 p=aPos;
 p.x+=sin(uTime*1.7+p.z*.6+p.x*.4)*aData.x*.16;
 p.z+=cos(uTime*1.3+p.x*.5)*aData.x*.08;
 vec4 w=uModel*vec4(p,1.);vWorld=w.xyz;vCol=aCol;vData=aData;
 vNor=normalize(mat3(uModel[0].xyz,uModel[1].xyz,uModel[2].xyz)*aNor);
 gl_Position=uMVP*vec4(p,1.);}`;
const FS=`precision mediump float;
varying vec3 vCol;varying vec3 vNor;varying vec3 vWorld;varying vec2 vData;
uniform vec3 uCam;uniform float uTime;uniform vec2 uRes;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm2(vec2 p){return noise(p)*.62+noise(p*2.13+7.3)*.38;}
/* flags: 0 lit solid, 1 lake, 2 unlit, 3 emissive, 4 mountain, 5 grass, 6 terrain */
void main(){vec3 sunDir=normalize(vec3(-.72,.30,-.35));
 vec3 n=normalize(vNor);vec3 view=normalize(uCam-vWorld);
 float dist=length(uCam-vWorld);float flag=vData.y;
 vec3 albedo=vCol;
 float det=fbm2(vWorld.xz*.5),det2=noise(vWorld.xz*3.4);
 float detFade=exp(-dist*.012);
 if(flag>5.5){                                          // terrain detail
   albedo*=.82+.30*det;
   albedo*=.88+.24*noise(vWorld.xz*.16+5.);
   float patch=noise(vWorld.xz*.045+21.);
   albedo=mix(albedo,albedo*vec3(.80,.96,.60),smoothstep(.56,.82,patch)*.55);
   albedo=mix(albedo,albedo*vec3(1.10,.98,.72),smoothstep(.44,.18,patch)*.5);
   albedo=mix(albedo,albedo*vec3(.92,1.02,.78),smoothstep(.55,.8,noise(vWorld.xz*.07+3.))*.7);
   albedo=mix(albedo,albedo*vec3(1.08,.96,.78),smoothstep(.6,.85,noise(vWorld.xz*.05+11.))*.8);
   albedo*=.93+.14*det2*detFade;
   float steep=smoothstep(.78,.38,n.y);                 // slopes bare rock strata
   float strata=.5+.5*sin(vWorld.y*1.5+det*6.);
   vec3 rock=mix(vec3(.27,.25,.32),vec3(.54,.47,.42),strata)*(.75+.5*det);
   albedo=mix(albedo,rock,steep*.85);
 }else if(flag>3.5&&flag<4.5){                          // snow peaks
   float steep=smoothstep(.72,.30,n.y);
   float gully=fbm2(vec2(vWorld.x*.10+vWorld.z*.06,vWorld.y*.05));
   vec3 rock=mix(vec3(.20,.23,.37),vec3(.44,.38,.40),gully)*(.7+.55*det);
   albedo=mix(albedo,rock,steep*smoothstep(.5,.9,gully)*.38); // crags through snow
   albedo*=.88+.24*det;
 }else if(flag<.5){albedo*=.94+.12*det;}                // stone, trees, hero grain
 if(flag>4.5&&flag<5.5)n=normalize(mix(n,vec3(0.,1.,0.),.68)); // grass soft normal
 float ndl=dot(n,sunDir);
 float wrap=pow(clamp((ndl+.55)/1.55,0.,1.),1.7);      // soft dusk wrap diffuse
 vec3 hemi=mix(vec3(.26,.24,.38),vec3(.40,.44,.66),n.y*.5+.5);
 vec3 col=albedo*(hemi*((flag>3.5&&flag<4.5)?1.25:.85)+vec3(1.28,.76,.44)*wrap*1.02);
 col+=albedo*vec3(.38,.26,.16)*max(-n.y,0.)*.35;        // warm ground bounce
 col+=vec3(1.,.48,.20)*pow(1.-max(dot(n,view),0.),3.)*max(ndl,0.)*.20; // rim
 if(flag>4.5&&flag<5.5){                                // backlit grass translucency
   float trans=pow(max(dot(view,-sunDir),0.),2.5);
   col=col*1.22+albedo*vec3(.34,.22,.08)+albedo*vec3(1.1,.62,.24)*trans*.85;}
 if(flag>2.5&&flag<3.5){col=vCol*1.08;}                 // emissive
 else if(flag>1.5&&flag<2.5){col=vCol;}                 // unlit (clouds, birds)
 else if(flag>.5&&flag<1.5){                            // Mirror Lake
   float rip=noise(vWorld.xz*vec2(.35,.9)+vec2(uTime*.22,uTime*.5));
   float rip2=noise(vWorld.xz*vec2(1.4,3.2)-vec2(uTime*.4,uTime*.8));
   vec3 wn=normalize(vec3((rip-.5)*.09+(rip2-.5)*.045,1.,(rip2-.5)*.10));
   vec3 refl=reflect(-view,wn);
   float fres=pow(1.-max(dot(view,wn),0.),2.2);
   float sunAz=pow(max(dot(normalize(vec3(refl.x,0.,refl.z)),
     normalize(vec3(sunDir.x,0.,sunDir.z))),0.),2.5);
   vec3 skyRef=mix(vec3(.98,.50,.30),vec3(.24,.33,.64),clamp(refl.y*2.6+.18,0.,1.));
   skyRef=mix(skyRef,vec3(1.10,.58,.28),sunAz*.65);
   vec3 deep=mix(vec3(.03,.09,.23),vec3(.07,.17,.33),rip);
   col=mix(deep,skyRef,.32+.48*fres);
   col+=vec3(.85,.42,.18)*smoothstep(34.,-42.,vWorld.x)*fres*.30; // sunset lane
   float streak=noise(vec2(vWorld.x*.30,vWorld.z*.035)); // mirrored snow peaks
   col=mix(col,vec3(.88,.80,.90),smoothstep(.62,.88,streak)*.16*(.4+.6*fres));
   float cell=hash(floor(vWorld.xz*vec2(2.4,6.))+floor(uTime*2.4)*17.);
   float glitter=step(.978,cell)*(.15+.85*sunAz);
   col+=vec3(1.,.66,.34)*glitter*.5;
   col+=vec3(1.,.60,.30)*pow(max(dot(reflect(-sunDir,wn),view),0.),110.)*1.5;
   float ed=length(vec2((vWorld.x-16.)/64.,(vWorld.z+20.)/35.));
   float foam=smoothstep(.90,.995,ed)*(.45+.55*sin(ed*110.-uTime*1.6+det*9.));
   col=mix(col,vec3(.92,.88,.82),clamp(foam,0.,1.)*.34);}
 float fogF=1.-exp(-dist*.00155);
 fogF+=smoothstep(60.,260.,dist)*smoothstep(26.,2.,vWorld.y)*.10; // valley haze
 vec3 vd=-view;
 float sunAmt=pow(max(dot(normalize(vec3(vd.x,0.,vd.z)),
   normalize(vec3(sunDir.x,0.,sunDir.z))),0.),2.);
 vec3 fogCol=mix(vec3(.58,.54,.70),vec3(1.,.60,.34),sunAmt*.88);
 fogCol=mix(fogCol,vec3(.50,.52,.74),clamp(dist/520.,0.,1.)*.45);
 float fogScale=(flag>1.5&&flag<2.5)?.30:(flag>2.5&&flag<3.5)?.18:1.;
 col=mix(col,fogCol,clamp(fogF*fogScale,0.,.88));
 col=col/(1.+col*.42)*1.42;                             // soft filmic shoulder
 float lum=dot(col,vec3(.299,.587,.114));
 col=mix(vec3(lum),col,1.07);                           // saturation grade
 col*=vec3(1.03,.99,.96);
 vec2 uv=gl_FragCoord.xy/uRes;
 col*=1.-.20*pow(length(uv-vec2(.5,.46))*1.25,2.2);     // vignette
 gl_FragColor=vec4(col,1.);}`;
const SKY_VS=`precision mediump float;attribute vec3 aPos;varying vec3 vDir;uniform mat4 uMVP;
void main(){vDir=aPos;vec4 p=uMVP*vec4(aPos,1.);gl_Position=p.xyww;}`;
const SKY_FS=`precision mediump float;varying vec3 vDir;uniform float uTime;uniform vec2 uRes;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.62+noise(p*2.17+4.7)*.38;}
void main(){vec3 d=normalize(vDir);float h=clamp(d.y,-.08,1.);
 vec3 sunDir=normalize(vec3(-.72,.14,-.35));
 float sunAz=pow(max(dot(normalize(vec3(d.x,0.,d.z)),
   normalize(vec3(sunDir.x,0.,sunDir.z))),0.),1.6);
 vec3 horizon=mix(vec3(.88,.56,.46),vec3(1.08,.58,.26),sunAz);
 vec3 col=mix(horizon,vec3(.97,.46,.38),smoothstep(.0,.15,h)*(0.45+.55*sunAz));
 col=mix(col,vec3(.44,.38,.68),smoothstep(.06,.34,h));
 col=mix(col,vec3(.11,.17,.42),smoothstep(.30,.85,h));
 float s=max(dot(d,sunDir),0.);
 col+=vec3(1.,.52,.20)*pow(s,5.)*.42;                   // broad afterglow
 col+=vec3(1.,.60,.26)*pow(s,26.)*.85;                  // inner halo
 col+=vec3(1.,.78,.42)*pow(s,140.)*1.5;                 // corona
 col+=vec3(1.,.92,.70)*pow(s,900.)*2.4;                 // sun disc
 vec2 cuv=vec2(atan(d.x,d.z)*2.4-uTime*.006,d.y*6.5);
 float cl=fbm(cuv*vec2(1.5,3.4));
 float clLit=fbm(cuv*vec2(1.5,3.4)+vec2(-.10,.16));     // sample toward the sun
 float dens=smoothstep(.46,.74,cl);
 float edge=clamp((clLit-cl)*4.5,0.,1.);
 float band=dens*smoothstep(.62,.20,h)*smoothstep(-.015,.07,h);
 vec3 cloudCol=mix(vec3(.98,.58,.42),vec3(.34,.32,.56),clamp(h*2.1,0.,1.));
 cloudCol=mix(cloudCol,vec3(.30,.28,.48),dens*.55);    // shaded bellies
 cloudCol+=vec3(1.,.55,.28)*edge*(.35+.65*sunAz)*.9;    // lit rims
 col=mix(col,cloudCol,band*.82);
 float wisps=smoothstep(.60,.88,noise(cuv*vec2(2.6,9.)+31.))
   *smoothstep(.85,.35,h)*smoothstep(.10,.30,h);
 col=mix(col,mix(vec3(.95,.62,.55),vec3(.42,.40,.64),h),wisps*.35);
 col+=vec3(1.)*step(.9985,hash(floor(d.xz/max(.02,1.-d.y)*90.)))*smoothstep(.35,.8,h)*.7;
 col=col/(1.+col*.42)*1.42;
 float lum=dot(col,vec3(.299,.587,.114));
 col=mix(vec3(lum),col,1.07);col*=vec3(1.03,.99,.96);
 vec2 uv=gl_FragCoord.xy/uRes;
 col*=1.-.20*pow(length(uv-vec2(.5,.46))*1.25,2.2);
 gl_FragColor=vec4(col,1.);}`;
const prog=program(VS,FS),skyProg=program(SKY_VS,SKY_FS);
const loc={};['aPos','aNor','aCol','aData'].forEach(n=>loc[n]=gl.getAttribLocation(prog,n));
['uMVP','uModel','uTime','uCam','uRes'].forEach(n=>loc[n]=gl.getUniformLocation(prog,n));
const skyLoc={aPos:gl.getAttribLocation(skyProg,'aPos'),uMVP:gl.getUniformLocation(skyProg,'uMVP'),
 uTime:gl.getUniformLocation(skyProg,'uTime'),uRes:gl.getUniformLocation(skyProg,'uRes')};

/* ---------- geometry builder ---------- */
class Geo{
 constructor(){this.pos=[];this.nor=[];this.col=[];this.data=[]}
 tri(a,b,c,col,flag=0,sway=0){const n=norm(cross(sub(b,a),sub(c,a)));
  for(const p of[a,b,c]){this.pos.push(...p);this.nor.push(...n);
   this.col.push(...col);this.data.push(sway,flag)}return this}
 quad(a,b,c,d,col,flag=0){return this.tri(a,b,c,col,flag).tri(a,c,d,col,flag)}
 triC(a,b,c,ca,cb,cc){const n=norm(cross(sub(b,a),sub(c,a)));
  [[a,ca],[b,cb],[c,cc]].forEach(([p,col])=>{this.pos.push(...p);
   this.nor.push(...n);this.col.push(...col);this.data.push(0,6)});return this}
 triG(a,b,c,ca,cb,cc,flag,sway=0){const n=norm(cross(sub(b,a),sub(c,a)));
  [[a,ca],[b,cb],[c,cc]].forEach(([p,col])=>{this.pos.push(...p);
   this.nor.push(...n);this.col.push(...col);this.data.push(sway,flag)});return this}
 box(cx,cy,cz,sx,sy,sz,col,ry=0,flag=0){const c=Math.cos(ry),s=Math.sin(ry);
  const P=(x,y,z)=>[cx+x*c+z*s,cy+y,cz-x*s+z*c],x=sx/2,y=sy/2,z=sz/2;
  const v=[P(-x,-y,-z),P(x,-y,-z),P(x,y,-z),P(-x,y,-z),P(-x,-y,z),P(x,-y,z),P(x,y,z),P(-x,y,z)];
  [[0,1,2,3],[5,4,7,6],[4,0,3,7],[1,5,6,2],[3,2,6,7],[4,5,1,0]]
   .forEach(f=>this.quad(v[f[0]],v[f[1]],v[f[2]],v[f[3]],col,flag));return this}
 cone(cx,cy,cz,r,h,col,seg=9,flag=0){const tip=[cx,cy+h,cz];
  for(let i=0;i<seg;i++){const a=i/seg*6.283,b=(i+1)/seg*6.283;
   this.tri([cx+Math.cos(a)*r,cy,cz+Math.sin(a)*r],
            [cx+Math.cos(b)*r,cy,cz+Math.sin(b)*r],tip,col,flag)}return this}
 cyl(cx,cy,cz,r,h,col,seg=10,flag=0,r2){r2=r2===undefined?r:r2;
  for(let i=0;i<seg;i++){const a=i/seg*6.283,b=(i+1)/seg*6.283;
   this.quad([cx+Math.cos(a)*r,cy,cz+Math.sin(a)*r],[cx+Math.cos(b)*r,cy,cz+Math.sin(b)*r],
             [cx+Math.cos(b)*r2,cy+h,cz+Math.sin(b)*r2],[cx+Math.cos(a)*r2,cy+h,cz+Math.sin(a)*r2],col,flag);
   this.tri([cx,cy+h,cz],[cx+Math.cos(a)*r2,cy+h,cz+Math.sin(a)*r2],
            [cx+Math.cos(b)*r2,cy+h,cz+Math.sin(b)*r2],col,flag)}return this}
 sphere(cx,cy,cz,rx,ry,rz,col,seg=10,rings=7,flag=0,jitter=0){
  const J=(i,j)=>jitter?1+(hash(i*3.7+cx,j*5.3+cz)-.5)*2*jitter:1;
  for(let j=0;j<rings;j++){const p0=j/rings*Math.PI,p1=(j+1)/rings*Math.PI;
   for(let i=0;i<seg;i++){const a=i/seg*6.283,b=(i+1)/seg*6.283;
    const P=(t,ph,ii,jj)=>{const k=J(ii%seg,jj);
     return[cx+Math.cos(t)*Math.sin(ph)*rx*k,cy+Math.cos(ph)*ry*k,cz+Math.sin(t)*Math.sin(ph)*rz*k]};
    this.quad(P(a,p0,i,j),P(b,p0,i+1,j),P(b,p1,i+1,j+1),P(a,p1,i,j+1),col,flag)}}return this}
 build(){const mk=(arr)=>{const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STATIC_DRAW);return buf};
  return{pos:mk(this.pos),nor:mk(this.nor),col:mk(this.col),data:mk(this.data),
         count:this.pos.length/3}}
}
function drawGeo(g,mvp,model,time,cam){
 gl.useProgram(prog);
 const bind=(buf,at,size)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  gl.enableVertexAttribArray(at);gl.vertexAttribPointer(at,size,gl.FLOAT,false,0,0)};
 bind(g.pos,loc.aPos,3);bind(g.nor,loc.aNor,3);bind(g.col,loc.aCol,3);bind(g.data,loc.aData,2);
 gl.uniformMatrix4fv(loc.uMVP,false,mvp);gl.uniformMatrix4fv(loc.uModel,false,model);
 gl.uniform1f(loc.uTime,time);gl.uniform3fv(loc.uCam,cam);
 gl.uniform2f(loc.uRes,canvas.width,canvas.height);
 gl.drawArrays(gl.TRIANGLES,0,g.count);
}

/* ---------- palette ---------- */
const C={gold:[.80,.58,.27],goldLight:[.96,.76,.40],grass:[.42,.50,.22],meadow:[.52,.54,.26],
 deepGrass:[.28,.42,.20],sand:[.82,.70,.48],rock:[.42,.40,.44],stone:[.55,.50,.46],
 stoneDark:[.40,.37,.36],pine:[.16,.32,.24],pineLight:[.24,.44,.30],trunk:[.36,.24,.16],
 autumn:[.90,.55,.20],autumnGold:[.98,.72,.26],snow:[.94,.96,1.],mountain:[.30,.34,.52],
 mountainWarm:[.48,.42,.52],water:[.13,.30,.52],waterWarm:[.42,.42,.52],clover:[.13,.52,.30],
 cloak:[.13,.38,.48],cloakLight:[.92,.86,.72],skin:[.96,.76,.60],hair:[.85,.72,.48],
 leather:[.42,.28,.18],flame:[1.,.58,.18],crystal:[1.,.72,.30]};

/* ---------- terrain ---------- */
function terrainColor(x,z,h){
 const n=fbm(x*.06,z*.06),pd=pathDist(x,z);
 const d=((x-LAKE.x)/LAKE.rx)**2+((z-LAKE.z)/LAKE.rz)**2;
 let col;
 if(h<-.4)col=[.30,.34,.30];
 else if(d<1.25&&h<1.1)col=C.sand;
 else if(h>13)col=lerp3(C.rock,C.snow,smooth(15,26,h));
 else if(h>8.5)col=lerp3(C.meadow,C.rock,smooth(8.5,14,h)*.8);
 else{col=lerp3(C.deepGrass,lerp3(C.meadow,C.gold,n),smooth(-.5,5,h));
  col=lerp3(col,[.34,.46,.20],smooth(1.35,1.02,d)*.65);  // green shore ring
  col=lerp3(col,[.30,.34,.16],smooth(1.2,-.6,h)*.5);}    // olive dips
 if(z>14&&h>1)col=lerp3(col,C.goldLight,.22*n+.08);      // golden foreground
 col=lerp3(col,[.40,.44,.34],smooth(-30,-85,z)*.45);     // cooler toward peaks
 if(pd<2.4)col=lerp3(col,C.sand,smooth(2.4,.7,pd)*.85);  // clover road
 const v=.90+fbm(x*.12,z*.12)*.20;return[col[0]*v,col[1]*v,col[2]*v];
}
const lerp3=(a,b,t)=>[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)];
function buildTerrain(){const g=new Geo(),S=360,N=236,step=S/N;
 const H=[];for(let j=0;j<=N;j++){H.push([]);for(let i=0;i<=N;i++)
  H[j].push(groundH(-S/2+i*step,-S/2+j*step))}
 for(let j=0;j<N;j++)for(let i=0;i<N;i++){
  const x=-S/2+i*step,z=-S/2+j*step;
  const p=(di,dj)=>[x+di*step,H[j+dj][i+di],z+dj*step];
  const cc=(di,dj)=>terrainColor(x+di*step,z+dj*step,H[j+dj][i+di]);
  g.triC(p(0,0),p(0,1),p(1,1),cc(0,0),cc(0,1),cc(1,1));
  g.triC(p(0,0),p(1,1),p(1,0),cc(0,0),cc(1,1),cc(1,0))}
 return g.build()}

/* ---------- lake (with fake mirrored peaks) ---------- */
function buildLake(){const g=new Geo(),seg=72;
 for(let i=0;i<seg;i++){const a=i/seg*6.283,b=(i+1)/seg*6.283;
  const P=t=>[LAKE.x+Math.cos(t)*LAKE.rx,LAKE.y,LAKE.z+Math.sin(t)*LAKE.rz];
  const warm=.5+.5*Math.cos(a+2.4);
  g.tri([LAKE.x,LAKE.y,LAKE.z],P(b),P(a),lerp3(C.water,C.waterWarm,warm*.55),1)}
 return g.build()}

/* ---------- snow peaks ---------- */
function mountain(g,cx,cz,r,h,seedOff){
 const seg=80,rings=24,grid=[];
 const leanX=(hash(seedOff,1)-.5)*r*.30,leanZ=(hash(seedOff,2)-.5)*r*.16;
 for(let j=0;j<=rings;j++){grid.push([]);const t=j/rings;
  for(let i=0;i<=seg;i++){const a=i/seg*6.283,ca=Math.cos(a),sa=Math.sin(a);
   const ridge=1+(fbm(ca*2.6+seedOff,sa*2.6+t*3.8)-.5)*1.35*(1-t*.45)
     +(fbm(ca*6.5+seedOff*2,sa*6.5+t*7.)-.5)*.55*(1-t*.6)      // gullies
     +Math.sin(a*7+seedOff+t*3.)*.05*(1-t);
   const rr=r*Math.pow(1-t,1.12)*ridge;
   const y=-4+h*t+(fbm(ca*4+seedOff,t*6)-.5)*h*.05*(1-t);
   grid[j].push([cx+leanX*t*t+ca*rr,y,cz+leanZ*t*t+sa*rr*.72])}}
 for(let j=0;j<rings;j++)for(let i=0;i<seg;i++){
  const t=j/rings,a=i/seg*6.283,ca=Math.cos(a),sa=Math.sin(a);
  const sunFace=.5+.5*Math.cos(a+2.2);                 // west faces catch the sun
  const snowLine=.10+fbm(ca*3+seedOff,sa*3)*.20+sunFace*.06;
  const snowAmt=smooth(snowLine-.07,snowLine+.10,t);
  const rockCol=lerp3([.20,.23,.38],[.44,.38,.40],
    clamp(fbm(a*2.2+seedOff,t*5)*.7+sunFace*.45,0,1));
  const snowCol=lerp3([.76,.81,.98],[1.06,.92,.79],sunFace);
  let col=lerp3(rockCol,snowCol,snowAmt);
  col=lerp3(col,[.42,.40,.52],smooth(.16,0,t)*.7);     // forested foothill haze band
  g.quad(grid[j][i],grid[j][i+1],grid[j+1][i+1],grid[j+1][i],col,4)}
}
function buildMountains(){const g=new Geo();
 mountain(g,58,-196,86,118,11);mountain(g,-6,-214,72,92,23);
 mountain(g,132,-188,66,84,37);mountain(g,-84,-198,70,78,41);
 mountain(g,-152,-172,58,60,53);mountain(g,196,-168,60,66,67);
 mountain(g,20,-252,110,132,71);
 return g.build()}

/* ---------- vegetation, rocks, flowers ---------- */
function scatterOK(x,z){const h=groundH(x,z);
 const d=((x-LAKE.x)/LAKE.rx)**2+((z-LAKE.z)/LAKE.rz)**2;
 return h>.4&&h<11&&d>1.18&&pathDist(x,z)>3&&Math.hypot(x-GATE.x,z-GATE.z)>11}
function buildNature(){const g=new Geo();
 // grass blades — golden foreground, greener by the lake
 let placed=0,tries=0;
 while(placed<26000&&tries++<140000){const x=-120+rnd()*240,z=-78+Math.pow(rnd(),.72)*168;
  if(!scatterOK(x,z))continue;const h=groundH(x,z),bh=.42+rnd()*.58,w=.05+rnd()*.05;
  const warm=smooth(-10,48,z);
  const tip=lerp3(lerp3(C.grass,C.meadow,rnd()),C.goldLight,warm*(.4+rnd()*.6));
  const base=lerp3(tip,[.30,.34,.16],.45);
  const a=rnd()*6.283,dx=Math.cos(a)*w,dz=Math.sin(a)*w,lean=(rnd()-.5)*.42;
  g.triG([x-dx,h,z-dz],[x+dx,h,z+dz],[x+lean,h+bh,z+lean*.6],base,base,tip,5,1);
  g.triG([x-dz,h,z+dx],[x+dz,h,z-dx],[x-lean,h+bh*.85,z+lean],base,base,tip,5,1);
  placed++}
 for(let i=0;i<15000;i++){const a=rnd()*6.283,r=Math.pow(rnd(),.6)*30;
  const x=SPAWN.x+Math.cos(a)*r,z=SPAWN.z+Math.sin(a)*r*.8;
  if(!scatterOK(x,z))continue;const h=groundH(x,z),bh=.5+rnd()*.62,w=.06+rnd()*.05;
  const tip=lerp3(C.meadow,C.goldLight,.35+rnd()*.65),base=lerp3(tip,[.32,.36,.18],.42);
  const aa=rnd()*6.283,dx=Math.cos(aa)*w,dz=Math.sin(aa)*w,lean=(rnd()-.5)*.4;
  g.triG([x-dx,h,z-dz],[x+dx,h,z+dz],[x+lean,h+bh,z],base,base,tip,5,1);
  g.triG([x-dz,h,z+dx],[x+dz,h,z-dx],[x-lean,h+bh*.8,z+lean*.5],base,base,tip,5,1)}
 // flowers
 for(let i=0;i<700;i++){const x=-105+rnd()*210,z=-60+rnd()*140;
  if(!scatterOK(x,z))continue;const h=groundH(x,z);
  const col=[[1,.85,.9],[1,.95,.6],[.85,.75,1],[1,1,1]][i%4];
  g.sphere(x,h+.32,z,.09,.07,.09,col,5,3,3)}
 // pines and golden round trees
 let trees=0;tries=0;
 while(trees<190&&tries++<4000){const x=-135+rnd()*270,z=-92+rnd()*185;
  if(!scatterOK(x,z)||Math.hypot(x-SPAWN.x,z-SPAWN.z)<21||pathDist(x,z)<10)continue;const h=groundH(x,z),s=.65+rnd()*.9;
  if(rnd()<.62){g.cyl(x,h,z,.16*s,1.5*s,C.trunk,6);
   const pc=lerp3(C.pine,C.pineLight,rnd()*.8),pc2=lerp3(pc,[.30,.38,.20],rnd()*.4);
   g.cone(x,h+.9*s,z,1.45*s,2.4*s,pc,9);
   g.cone(x,h+2.0*s,z,1.12*s,2.2*s,pc2,9);
   g.cone(x,h+3.0*s,z,.78*s,2.0*s,pc,9);
   g.cone(x,h+3.9*s,z,.42*s,1.6*s,pc2,8)}
  else{g.cyl(x,h,z,.2*s,1.9*s,C.trunk,6);
   const col=lerp3(rnd()<.5?C.autumn:C.autumnGold,C.goldLight,rnd()*.35);
   g.sphere(x,h+2.9*s,z,1.55*s,1.25*s,1.55*s,col,10,7,0,.16);
   g.sphere(x+.9*s,h+2.3*s,z+.4*s,.95*s,.8*s,.95*s,lerp3(col,C.goldLight,.4),9,6,0,.18);
   g.sphere(x-.9*s,h+2.4*s,z-.3*s,.85*s,.72*s,.85*s,col,9,6,0,.18)}
  trees++}
 // hero golden tree, left foreground like the concept
 {const x=-58,z=30,h=groundH(x,z);g.cyl(x,h,z,.34,3.4,C.trunk,7);
  g.sphere(x,h+5.4,z,3.1,2.4,3.1,C.autumnGold,12,8,0,.15);
  g.sphere(x+2,h+4.4,z+1,1.9,1.5,1.9,C.autumn,10,7,0,.17);
  g.sphere(x-2.1,h+4.6,z-.8,1.7,1.4,1.7,C.goldLight,10,7,0,.17)}
 // rocks
 for(let i=0;i<240;i++){const x=-140+rnd()*280,z=-95+rnd()*195,h=groundH(x,z);
  if(h<-.2||Math.hypot(x-SPAWN.x,z-SPAWN.z)<15||pathDist(x,z)<4)continue;
  const s=.3+rnd()*1.05;
  g.sphere(x,h+s*.16,z,s,s*.6,s*.8,lerp3(C.rock,C.stone,rnd()),8,6,0,.24)}
 return g.build()}

/* ---------- ruins: stone gate, columns, braziers ---------- */
function stoneBlock(g,x,y,z,sx,sy,sz,ry){const v=.9+rnd()*.22;
 g.box(x,y,z,sx,sy,sz,[C.stone[0]*v,C.stone[1]*v,C.stone[2]*v],ry)}
function buildRuins(){const g=new Geo(),gy=groundH(GATE.x,GATE.z);
 const cos=Math.cos(GATE.ry),sin=Math.sin(GATE.ry);
 const L=(lx,ly,lz)=>[GATE.x+lx*cos+lz*sin,gy+ly,GATE.z-lx*sin+lz*cos];
 // terrace steps
 for(let i=0;i<3;i++){const p=L(0,.18+i*.34,7.5-i*1.5);
  stoneBlock(g,p[0],p[1],p[2],13-i*1.6,.36,1.7,GATE.ry)}
 // two great pillars of stacked blocks
 for(const side of[-1,1])for(let j=0;j<7;j++){
  const p=L(side*4.6,.8+j*1.55,(rnd()-.5)*.24);
  stoneBlock(g,p[0],p[1],p[2],2.5-(j>4?.35:0),1.6,2.6,GATE.ry+(rnd()-.5)*.05);
  if(j%2===0){const q=L(side*4.6,.8+j*1.55,1.45);
   g.box(q[0],q[1],q[2],.5,1.3,.3,C.deepGrass,GATE.ry)}} // vines
 // arch: curved segments across the top
 for(let i=0;i<=10;i++){const t=i/10,a=Math.PI*t;
  const lx=Math.cos(a)*4.6,ly=11.4+Math.sin(a)*2.5;
  const p=L(lx,ly,0);stoneBlock(g,p[0],p[1],p[2],2.15,1.7,2.8,GATE.ry);
  if(i%3===1){const q=L(lx,ly+.95,.8);g.sphere(q[0],q[1],q[2],.55,.34,.55,C.deepGrass,7,5)}}
 const cap=L(0,14.6,0);stoneBlock(g,cap[0],cap[1],cap[2],4.6,.8,3,GATE.ry);
 // broken columns around the plaza
 const cols=[[-10,4,5.2],[-13,-2,3.1],[10,5,6.4],[13,-3,2.2],[-8,-9,4.2],[9,-10,5.6],[0,-14,3.4]];
 for(const[lx,lz,h]of cols){const p=L(lx,0,lz);
  g.cyl(p[0],gy,p[2],.85,.6,C.stoneDark,10);
  g.cyl(p[0],gy+.6,p[2],.68,h,C.stone,10);
  g.cyl(p[0],gy+.6+h,p[2],.85,.5,C.stoneDark,10);
  g.box(p[0]+1.7,gy+.45,p[2]+.8,1.5,.9,1.1,C.stone,rnd()*3)}
 // plaza slabs
 for(let i=0;i<26;i++){const p=L((rnd()-.5)*24,.07,(rnd()-.5)*24);
  stoneBlock(g,p[0],p[1],p[2],2.2+rnd()*2,.14,1.8+rnd()*1.6,rnd()*.7)}
 // braziers (bowls; flames are dynamic)
 for(const b of BRAZIERS){const h=groundH(b.x,b.z);
  g.cyl(b.x,h,b.z,.34,1.15,C.stoneDark,8);
  g.cyl(b.x,h+1.1,b.z,.72,.42,C.leather,10,0,.95)}
 return g.build()}

/* ---------- clover signpost + clouds ---------- */
function buildClover(){const g=new Geo(),h=groundH(CLOVER.x,CLOVER.z);
 g.cyl(CLOVER.x,h,CLOVER.z,.16,1.7,[.20,.34,.26],8);
 g.sphere(CLOVER.x,h+.12,CLOVER.z,.62,.3,.62,C.rock,8,5);
 for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4;
  g.sphere(CLOVER.x+Math.cos(a)*.52,h+2.25+Math.sin(a)*.52,CLOVER.z,
   .46,.46,.16,C.clover,10,7,3)}
 g.sphere(CLOVER.x,h+2.25,CLOVER.z,.2,.2,.18,[.8,1,.85],8,6,3);
 return g.build()}
function buildClouds(){const g=new Geo();
 for(let i=0;i<34;i++){const x=-300+rnd()*600,y=96+rnd()*50,z=-340+rnd()*220;
  const warm=clamp(.5-x/420,0,1),col=lerp3([.48,.48,.70],[1.,.74,.55],warm);
  const s=13+rnd()*24;
  g.sphere(x,y,z,s,s*.20,s*.42,col,10,6,2);
  g.sphere(x+s*.55,y+1.6,z+3,s*.62,s*.17,s*.34,col,9,5,2);
  g.sphere(x-s*.55,y+1,z-2,s*.55,s*.15,s*.3,col,9,5,2)}
 return g.build()}
function buildSky(){const g=new Geo();g.sphere(0,0,0,1,1,1,[1,1,1],24,14);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(g.pos),gl.STATIC_DRAW);
 return{buf,count:g.pos.length/3}}

/* ---------- adventurer (dynamic parts) ---------- */
function partGeo(build){const g=new Geo();build(g);return g.build()}
const PARTS={
 cloak:partGeo(g=>{g.cone(0,-1.55,0,.62,1.75,C.cloak,10);
   g.cone(0,-1.5,.10,.5,1.6,C.cloakLight,10)}),
 torso:partGeo(g=>{g.box(0,0,0,.52,.72,.34,C.cloakLight);
   g.box(0,.12,-.20,.56,.5,.1,C.cloak);g.box(0,-.3,0,.54,.14,.36,C.leather)}),
 head:partGeo(g=>{g.sphere(0,0,0,.27,.30,.27,C.skin,10,7);
   g.sphere(0,.13,-.05,.30,.24,.30,C.hair,10,6);
   g.sphere(0,-.30,0,.30,.14,.30,C.cloak,9,5)}),
 armL:partGeo(g=>{g.box(0,-.34,0,.17,.72,.19,C.cloak);
   g.sphere(0,-.74,0,.11,.12,.11,C.skin,7,5)}),
 armR:partGeo(g=>{g.box(0,-.34,0,.17,.72,.19,C.cloakLight);
   g.sphere(0,-.74,0,.11,.12,.11,C.skin,7,5);
   g.box(.05,-1.05,.05,.07,.85,.07,[.75,.78,.85]);       // sword
   g.box(.05,-.66,.05,.3,.07,.1,C.leather)}),
 legL:partGeo(g=>g.box(0,-.4,0,.2,.85,.22,[.30,.26,.30])),
 legR:partGeo(g=>g.box(0,-.4,0,.2,.85,.22,[.30,.26,.30])),
 pack:partGeo(g=>{g.box(0,0,0,.44,.55,.24,C.leather);
   g.cyl(0,.34,0,.13,.44,C.cloak,7)}),
 crystal:partGeo(g=>{g.cone(0,0,0,.30,.85,C.crystal,6,3);
   g.cone(0,0,0,.30,-.6,[1.,.55,.2],6,3)}),
 flame:partGeo(g=>{g.cone(0,0,0,.55,1.5,C.flame,8,3);
   g.cone(0,.15,0,.32,1.05,[1.,.85,.4],8,3)}),
 bell:partGeo(g=>{g.sphere(0,0,0,.85,.95,.85,[.95,.72,.32],12,8);
   g.cyl(0,-1.15,0,.95,.3,[.8,.58,.24],12);
   g.sphere(0,-1.45,0,.22,.26,.22,C.leather,8,6)}),
 bird:partGeo(g=>{g.tri([0,0,.28],[-1.05,.22,-.3],[-.12,0,-.1],[.16,.16,.24],2);
   g.tri([0,0,.28],[.12,0,-.1],[1.05,.22,-.3],[.16,.16,.24],2)}),
 spark:partGeo(g=>g.sphere(0,0,0,.09,.09,.09,C.clover,6,4,3)),
};
const world={terrain:buildTerrain(),lake:buildLake(),mountains:buildMountains(),
 nature:buildNature(),ruins:buildRuins(),clover:buildClover(),clouds:buildClouds(),
 sky:buildSky()};

/* ---------- game state ---------- */
const params=new URLSearchParams(location.search),shot=params.get('shot');
if(shot)document.body.classList.add('shot');
const player={x:SPAWN.x,z:SPAWN.z,y:groundH(SPAWN.x,SPAWN.z),vy:0,face:2.55,
 speed:0,walkPhase:0};
let camYaw=2.55,camPitch=.30,camDist=13,questStage=0,started=performance.now(),won=false;
const keys={};
addEventListener('keydown',e=>{keys[e.code]=true;
 if(e.code==='KeyM')toggleMap();
 if(e.code==='KeyE')interact();
 if(e.code==='Space')e.preventDefault()});
addEventListener('keyup',e=>keys[e.code]=false);
let dragging=false,lastMX=0,lastMY=0;
canvas.addEventListener('pointerdown',e=>{dragging=true;lastMX=e.clientX;lastMY=e.clientY});
addEventListener('pointerup',()=>dragging=false);
addEventListener('pointermove',e=>{if(!dragging)return;
 camYaw-=(e.clientX-lastMX)*.005;camPitch=clamp(camPitch+(e.clientY-lastMY)*.004,-.05,1.15);
 lastMX=e.clientX;lastMY=e.clientY});
addEventListener('wheel',e=>camDist=clamp(camDist+e.deltaY*.02,6,30));
const $=id=>document.getElementById(id);
let toastTimer=0;
function toast(msg){$('toast').textContent=msg;$('toast').style.opacity=1;
 clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').style.opacity=0,3400)}
const QUESTS=[
 ['The Clover Road','Follow the golden path past the clover signpost, along Mirror Lake to the ruined gate.'],
 ['Three Braziers','Light the three braziers around the stone gate (walk close, press E).'],
 ['The Sunken Bell','Stand beneath the arch and ring the Sunken Bell (E).'],
 ['Dusk, Kept','The vale remembers the sun. Wander as long as you like.']];
function setQuest(){const q=QUESTS[questStage];
 $('questTitle').textContent=q[0];$('questText').textContent=q[1];
 $('shards').textContent=`✦ ${SHARDS.filter(s=>s.got).length} / 8 ember shards`;
 $('braziers').textContent=`♨ ${BRAZIERS.filter(b=>b.lit).length} / 3 braziers`}
function interact(){
 for(const b of BRAZIERS)if(!b.lit&&Math.hypot(player.x-b.x,player.z-b.z)<3.4){
  b.lit=true;toast('A brazier wakes — flame against the coming night.');
  if(BRAZIERS.every(x=>x.lit)){questStage=2;toast('All three burn. The arch is listening.')}
  else if(questStage<1)questStage=1;setQuest();return}
 if(questStage===2&&Math.hypot(player.x-BELL.x,player.z-BELL.z)<5&&!won){
  won=true;questStage=3;setQuest();
  $('endStats').textContent=`Ember shards gathered: ${SHARDS.filter(s=>s.got).length} / 8 · `+
   `Time in the vale: ${Math.round((performance.now()-started)/1000)}s`;
  $('ending').hidden=false}
}
$('again').onclick=()=>location.reload();
function toggleMap(){const m=$('bigmap');m.hidden=!m.hidden;if(!m.hidden)drawMap($('bigmapCanvas'),true)}

/* ---------- minimap / map ---------- */
function drawMap(cv,big){const c=cv.getContext('2d'),S=cv.width,sc=S/300;
 const X=x=>S/2+x*sc,Z=z=>S/2+z*sc;
 c.clearRect(0,0,S,S);
 const grad=c.createRadialGradient(S/2,S/2,10,S/2,S/2,S/2);
 grad.addColorStop(0,'#7d8a4a');grad.addColorStop(.7,'#a8843e');grad.addColorStop(1,'#4a4468');
 c.fillStyle=grad;c.beginPath();c.arc(S/2,S/2,S/2-2,0,7);c.fill();
 c.fillStyle='#33506e';c.beginPath();
 c.ellipse(X(LAKE.x),Z(LAKE.z),LAKE.rx*sc,LAKE.rz*sc,0,0,7);c.fill();
 c.fillStyle='#e8ecf5';for(const[mx,mz,mr]of[[58,-196,40],[-6,-214,34],[132,-188,30],[-84,-198,32]]){
  c.beginPath();c.moveTo(X(mx),Z(mz)-mr*sc);c.lineTo(X(mx-mr*.8),Z(mz)+mr*.6*sc);
  c.lineTo(X(mx+mr*.8),Z(mz)+mr*.6*sc);c.fill()}
 c.strokeStyle='rgba(255,240,200,.85)';c.lineWidth=big?3:2;c.setLineDash([6,5]);
 c.beginPath();PATH.forEach(([x,z],i)=>i?c.lineTo(X(x),Z(z)):c.moveTo(X(x),Z(z)));c.stroke();
 c.setLineDash([]);
 const dot=(x,z,col,r)=>{c.fillStyle=col;c.beginPath();c.arc(X(x),Z(z),r,0,7);c.fill()};
 dot(GATE.x,GATE.z,'#ffd98f',big?7:4);dot(CLOVER.x,CLOVER.z,'#5dff8f',big?6:3.5);
 SHARDS.forEach(s=>{if(!s.got)dot(s.x,s.z,'#ffb347',big?5:3)});
 BRAZIERS.forEach(b=>dot(b.x,b.z,b.lit?'#ff8c3a':'#888',big?6:3.5));
 c.save();c.translate(X(player.x),Z(player.z));c.rotate(-player.face);
 c.fillStyle='#fff';c.beginPath();c.moveTo(0,-(big?11:7));c.lineTo(big?7:4.5,big?8:5);
 c.lineTo(-(big?7:4.5),big?8:5);c.fill();c.restore();
 if(big){c.fillStyle='#fff3d6';c.font='italic 20px Georgia';c.textAlign='center';
  c.fillText('Mirror Lake',X(LAKE.x),Z(LAKE.z));c.fillText('Ruined Gate',X(GATE.x),Z(GATE.z)+26);
  c.fillText('Snow Peaks',X(40),Z(-168));c.fillText('Clover Signpost',X(CLOVER.x),Z(CLOVER.z)+24)}
}

/* ---------- update ---------- */
function update(dt,t){
 if(shot)return;
 const f=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);
 const r=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0);
 const sprint=keys.ShiftLeft||keys.ShiftRight;
 const target=(f||r)?(sprint?15:8.5):0;
 player.speed=lerp(player.speed,target,1-Math.exp(-dt*6));
 if(f||r){const moveYaw=camYaw+Math.atan2(r,f);
  let d=moveYaw-player.face;while(d>Math.PI)d-=6.283;while(d<-Math.PI)d+=6.283;
  player.face+=d*Math.min(1,dt*10);
  player.x+=Math.sin(player.face)*player.speed*dt;
  player.z+=Math.cos(player.face)*player.speed*dt;
  player.walkPhase+=dt*player.speed*1.35}
 player.x=clamp(player.x,-150,150);player.z=clamp(player.z,-105,105);
 const gy=Math.max(groundH(player.x,player.z),LAKE.y-.55);
 if(keys.Space&&player.y<=gy+.05)player.vy=8.5;
 player.vy-=24*dt;player.y+=player.vy*dt;
 if(player.y<gy){player.y=gy;player.vy=0}
 for(const s of SHARDS)if(!s.got&&Math.hypot(player.x-s.x,player.z-s.z)<2.6){
  s.got=true;toast('An ember shard, still warm from the day.');setQuest()}
 let prompt='';
 for(const b of BRAZIERS)if(!b.lit&&Math.hypot(player.x-b.x,player.z-b.z)<3.4)
  prompt='E — light the brazier';
 if(questStage===0&&Math.hypot(player.x-GATE.x,player.z-GATE.z)<16){
  questStage=1;setQuest();toast('The ruined gate. Three cold braziers wait.')}
 if(questStage===2&&Math.hypot(player.x-BELL.x,player.z-BELL.z)<5)
  prompt='E — ring the Sunken Bell';
 $('prompt').textContent=prompt;
}

/* ---------- screenshot poses (concept framing) ---------- */
const POSES={
 cover:{p:[-34,44],face:2.62,yaw:2.62,pitch:.13,dist:11.5},
 lake:{p:[-6,17],face:2.85,yaw:2.85,pitch:.18,dist:13},
 ruins:{p:[19,31],face:2.25,yaw:2.25,pitch:.17,dist:21},
 map:{p:[0,58],face:3.14,yaw:3.14,pitch:.95,dist:120},
};
if(shot&&POSES[shot]){const q=POSES[shot];
 player.x=q.p[0];player.z=q.p[1];player.y=groundH(player.x,player.z);
 player.face=q.face;camYaw=q.yaw;camPitch=q.pitch;camDist=q.dist;
 if(shot==='ruins')BRAZIERS.forEach(b=>b.lit=true);
 if(shot==='map')questStage=1;
}
setQuest();

/* ---------- render ---------- */
function resize(){const dpr=Math.min(devicePixelRatio||1,2);
 canvas.width=innerWidth*dpr;canvas.height=innerHeight*dpr;
 gl.viewport(0,0,canvas.width,canvas.height)}
addEventListener('resize',resize);resize();
let last=performance.now();
function frame(now){requestAnimationFrame(frame);
 const dt=Math.min(.05,(now-last)/1000);last=now;const t=shot?42:now/1000;
 update(dt,t);
 const target=[player.x,player.y+2.2,player.z];
 const cam=[target[0]-Math.sin(camYaw)*Math.cos(camPitch)*camDist,
            target[1]+Math.sin(camPitch)*camDist,
            target[2]-Math.cos(camYaw)*Math.cos(camPitch)*camDist];
 cam[1]=Math.max(cam[1],groundH(cam[0],cam[2])+1.6);
 const proj=M.persp(1.02,canvas.width/canvas.height,.1,900);
 const view=M.look(cam,target,[0,1,0]),vp=M.mul(proj,view);
 gl.clearColor(.55,.5,.62,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
 // sky
 gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.useProgram(skyProg);
 gl.bindBuffer(gl.ARRAY_BUFFER,world.sky.buf);
 gl.enableVertexAttribArray(skyLoc.aPos);
 gl.vertexAttribPointer(skyLoc.aPos,3,gl.FLOAT,false,0,0);
 const skyVP=M.mul(proj,M.look([0,0,0],sub(target,cam),[0,1,0]));
 gl.uniformMatrix4fv(skyLoc.uMVP,false,skyVP);gl.uniform1f(skyLoc.uTime,t);
 gl.uniform2f(skyLoc.uRes,canvas.width,canvas.height);
 gl.drawArrays(gl.TRIANGLES,0,world.sky.count);
 gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
 const I=M.ident();
 for(const g of[world.mountains,world.terrain,world.lake,world.nature,
                world.ruins,world.clover])
  drawGeo(g,vp,I,t,cam);
 const draw=(g,model)=>drawGeo(g,M.mul(vp,model),model,t,cam);
 // shards
 for(const s of SHARDS){if(s.got)continue;const y=groundH(s.x,s.z)+1.6+Math.sin(t*2+s.x)*.3;
  draw(PARTS.crystal,M.mul(M.trans(s.x,y,s.z),M.rotY(t*1.6+s.x)))}
 // brazier flames
 for(const b of BRAZIERS){if(!b.lit)continue;const y=groundH(b.x,b.z)+1.55;
  const fl=1+Math.sin(t*11+b.x)*.14;
  draw(PARTS.flame,M.mul(M.trans(b.x,y,b.z),M.scale(fl,fl,fl)))}
 // the Sunken Bell under the arch
 {const gy=groundH(GATE.x,GATE.z);
  const sway=won?Math.sin(t*2.4)*.35:Math.sin(t*.8)*.05;
  draw(PARTS.bell,M.mul(M.trans(GATE.x,gy+9.6,GATE.z),
    M.mul(M.rotY(GATE.ry),M.rotZ(sway))))}
 // clover fireflies
 for(let i=0;i<16;i++){const a=t*.7+i*2.4,r=1.2+Math.sin(t+i)*.7;
  draw(PARTS.spark,M.trans(CLOVER.x+Math.cos(a)*r,
    groundH(CLOVER.x,CLOVER.z)+1.4+Math.sin(t*1.7+i*1.3)*.8,CLOVER.z+Math.sin(a)*r))}
 // birds over the lake
 for(let i=0;i<9;i++){const bx=-70+((t*3.2+i*23)%190),bz=-38+Math.sin(i*7)*16,
   by=26+Math.sin(t*.9+i)*2.5;
  draw(PARTS.bird,M.mul(M.trans(bx,by,bz),
    M.mul(M.rotY(Math.PI/2),M.scale(1,1+Math.sin(t*7+i*2)*.5,1))))}
 // adventurer
 {const moving=player.speed>.6,sw=moving?Math.sin(player.walkPhase)*.62:Math.sin(t*1.6)*.05;
  const bob=moving?Math.abs(Math.sin(player.walkPhase))*.14:Math.sin(t*1.6)*.03;
  const base=M.mul(M.trans(player.x,player.y+bob,player.z),M.rotY(player.face));
  const at=(g,x,y,z,rx=0,rz=0)=>draw(g,M.mul(base,
    M.mul(M.trans(x,y,z),M.mul(M.rotX(rx),M.rotZ(rz)))));
  at(PARTS.legL,-.17,.88,0,sw);at(PARTS.legR,.17,.88,0,-sw);
  at(PARTS.cloak,0,2.28,-.14,moving?.14:.05);
  at(PARTS.torso,0,1.78,0);at(PARTS.pack,0,1.86,-.34);
  at(PARTS.armL,-.38,2.08,0,-sw*.85,.10);
  at(PARTS.armR,.38,2.08,0,sw*.85,-.10);
  at(PARTS.head,0,2.48,0)}
 if(!shot&&$('bigmap').hidden)drawMap($('minimap'),false);
}
requestAnimationFrame(frame);
