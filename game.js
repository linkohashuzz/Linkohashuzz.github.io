"use strict";
const $=id=>document.getElementById(id),cv=$('c'),g=cv.getContext('2d'),glc=$('gl'),gl=glc.getContext('webgl2',{antialias:false,xrCompatible:true});
if(!gl){$('msg').textContent='This browser cannot run 3D graphics (WebGL 2). Try an up to date Chrome or Safari.';$('play').hidden=true;throw new Error('no webgl2')}
/* ---------- themes ---------- */
const FH=2.4,SLAB=.12,EYE=.85;
// wm/fm are shader materials for walls and floors
const THEMES=[
 {name:'The Facility',wall:[.62,.67,.72],wm:0,floor:[.45,.47,.5],fm:1,ceil:[.6,.62,.65],tint:[.93,.98,1.07],trim:[.25,.28,.32],tm:5,uni:[.16,.2,.15]},
 {name:'The House',wall:[.82,.73,.58],wm:2,floor:[.55,.33,.17],fm:3,ceil:[.9,.88,.83],tint:[1.12,.96,.78],trim:[.34,.2,.1],tm:3,uni:[.12,.14,.2]},
 {name:'The Bank',wall:[.82,.78,.7],wm:10,floor:[.62,.6,.56],fm:10,ceil:[.85,.83,.77],tint:[1.1,.98,.8],trim:[.3,.17,.08],tm:3,uni:[.09,.09,.1]},
 {name:'The Supermarket',wall:[.86,.87,.84],wm:12,floor:[.7,.68,.63],fm:1,ceil:[.8,.82,.84],tint:[1.02,1.03,1.02],trim:[.7,.12,.1],tm:6,uni:[.35,.05,.05]},
 {name:'The Office',wall:[.68,.71,.73],wm:12,floor:[.22,.27,.34],fm:9,ceil:[.85,.86,.86],tint:[1,1,1.03],trim:[.2,.23,.27],tm:5,uni:[.13,.15,.2]},
 {name:'The Hospital',wall:[.78,.88,.85],wm:12,floor:[.6,.7,.68],fm:1,ceil:[.9,.93,.93],tint:[.96,1.04,1.06],trim:[.25,.5,.48],tm:6,uni:[.14,.18,.24]},
 {name:'The School',wall:[.66,.36,.24],wm:8,floor:[.58,.52,.38],fm:1,ceil:[.82,.8,.74],tint:[1.08,1,.86],trim:[.1,.27,.2],tm:6,uni:[.2,.17,.1]},
 {name:'The Warehouse',wall:[.45,.46,.44],wm:8,floor:[.36,.35,.33],fm:6,ceil:[.3,.31,.32],tint:[1.08,.93,.72],trim:[.75,.52,.04],tm:6,uni:[.3,.2,.05]}];
let seed=1,level=1,MW,MH,NF,grid,rooms,L,open={},doorAnim={},startPos,R=Math.random;
function rng(a){return()=>{a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
function difficulty(n,sd){const theme=n<=8?n-1:(sd>>>3)%8;return{theme,name:THEMES[theme].name,
  hp:n===1?3:Math.min(9,5+((n-2)/2|0)),rate:n===1?1:Math.min(3,1.5+(n-2)*.15),hit:n===1?.2:Math.min(.75,.5+(n-2)*.03),speed:Math.min(2.4,1.3+(n-1)*.12)}}
const rint=(a,b)=>a+(R()*(b-a+1)|0),pick=a=>a[R()*a.length|0],shuffle=a=>a.map(v=>[R(),v]).sort((p,q)=>p[0]-q[0]).map(p=>p[1]);
const DIRS=[[0,1],[-1,0],[0,-1],[1,0]]; // direction a prop faces for rotation 0..3

/* ---------- map queries ---------- */
const cell=(x,y,k)=>x<0||y<0||k<0||x>=MW||y>=MH||k>=NF?null:grid[k][y|0][x|0];
const key=(x,y,k)=>(x|0)+','+(y|0)+','+k;
const layerOf=z=>Math.max(0,Math.min(NF-1,Math.floor((z+.3)/FH)));
function stairH(c,x,y,k){const fx=x-(x|0),fy=y-(y|0),t=c.dx>0?fx:c.dx<0?1-fx:c.dy>0?fy:1-fy;return k*FH+Math.min(24,c.s*6+Math.floor(t*6)+1)*FH/24}
// the walkable surface at (x,y) closest to height z
function support(x,y,z,doors){let best=null,bd=1e9;
  for(let k=0;k<NF;k++){const c=cell(x,y,k);if(!c||c.t==='#'||c.t==='W'||c.t==='H'||c.prop)continue;
    if(c.t==='D'&&!doors&&!open[key(x,y,k)])continue;
    const h=c.t==='S'?stairH(c,x,y,k):k*FH,d=Math.abs(h-z);if(d<bd){bd=d;best={h,k,c}}}
  return best}
function solidAt(x,y,z){const k=Math.floor(z/FH),c=cell(x,y,k);if(!c||c.t==='#')return true;
  const h=z-k*FH,above=cell(x,y,k+1);
  if(h>FH-SLAB&&!(above&&above.t==='H'))return true;
  if(c.t==='H')return false;
  if(c.t==='S')return z<stairH(c,x,y,k);
  if(c.t==='W')return h<.45||h>1.25;
  if(c.arch&&h>1.4)return true;
  if(c.t==='D'&&!open[key(x,y,k)])return true;
  if(c.prop&&h<c.prop){const fx=x-(x|0),fy=y-(y|0);return fx>.08&&fx<.92&&fy>.08&&fy<.92}
  return false}
function los(ax,ay,az,bx,by,bz){const d=Math.hypot(bx-ax,by-ay,bz-az),n=Math.ceil(d*12);
  for(let i=1;i<n;i++){const t=i/n;if(solidAt(ax+(bx-ax)*t,ay+(by-ay)*t,az+(bz-az)*t))return false}return true}
// graph node = x + y*MW + layer*MW*MH
function neighbours(n,out){const x=n%MW,y=(n/MW|0)%MH,k=n/(MW*MH)|0,c=grid[k][y][x];out.length=0;
  for(const[dx,dy]of DIRS){const nx=x+dx,ny=y+dy;if(nx<0||ny<0||nx>=MW||ny>=MH)continue;
    const h=c.t==='S'?stairH(c,x+.5+dx*.499,y+.5+dy*.499,k):k*FH;
    const s=support(nx+.5-dx*.499,ny+.5-dy*.499,h,true);
    if(s&&Math.abs(s.h-h)<.15)out.push(nx+ny*MW+s.k*MW*MH)}
  return out}
function flood(from){const prev=new Map([[from,-1]]),q=[from],nb=[];
  for(let i=0;i<q.length;i++)for(const n of neighbours(q[i],nb))if(!prev.has(n)){prev.set(n,q[i]);q.push(n)}return prev}
const nodeAt=(x,y,z)=>(x|0)+(y|0)*MW+support(x,y,z,true).k*MW*MH;
const nodePos=n=>{const x=n%MW+.5,y=(n/MW|0)%MH+.5,k=n/(MW*MH)|0,c=grid[k][y|0][x|0];return[x,y,c.t==='S'?stairH(c,x,y,k):k*FH]};
function path(sx,sy,sz,tx,ty,tz){const a=support(sx,sy,sz,true),b=support(tx,ty,tz,true);if(!a||!b)return[];
  const s=(sx|0)+(sy|0)*MW+a.k*MW*MH,t=(tx|0)+(ty|0)*MW+b.k*MW*MH,prev=flood(s);if(!prev.has(t))return[];
  const p=[];for(let c=t;c!==s;c=prev.get(c))p.push(nodePos(c));return p.reverse()}
function randomFloor(){for(;;){const x=R()*MW|0,y=R()*MH|0,k=R()*NF|0;if(grid[k][y][x].t==='.'&&!grid[k][y][x].prop)return[x+.5,y+.5,k*FH]}}

/* ---------- layout ---------- */
function split(g,x0,y0,x1,y1,max){ // walls between rooms of random sizes
  const w=x1-x0+1,h=y1-y0+1,canX=w>=7,canY=h>=7;
  if(!(canX||canY)||(w<=max&&h<=max&&R()<.8))return;
  if(canX&&(!canY||w>h*1.3||(h<=w*1.3&&R()<.5))){const s=rint(x0+3,x1-3);for(let y=y0;y<=y1;y++)g[y][s].t='#';split(g,x0,y0,s-1,y1,max);split(g,s+1,y0,x1,y1,max)}
  else{const s=rint(y0+3,y1-3);for(let x=x0;x<=x1;x++)g[s][x].t='#';split(g,x0,y0,x1,s-1,max);split(g,x0,s+1,x1,y1,max)}
}
function regions(k){const g=grid[k],id=new Map(),list=[];
  for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){if(g[y][x].t!=='.'||id.has(y*MW+x))continue;
    const r={k,tiles:[],hall:false},q=[[x,y]];id.set(y*MW+x,list.length);
    for(let i=0;i<q.length;i++){const[a,b]=q[i];r.tiles.push(q[i]);if(g[b][a].stairHall)r.hall=true;
      for(const[dx,dy]of DIRS){const n=(b+dy)*MW+a+dx;if(g[b+dy]&&g[b+dy][a+dx]&&g[b+dy][a+dx].t==='.'&&!id.has(n)){id.set(n,list.length);q.push([a+dx,b+dy])}}}
    list.push(r)}
  return{list,id}}
function connect(k){const g=grid[k],{list,id}=regions(k),walls=new Map();
  for(let y=1;y<MH-1;y++)for(let x=1;x<MW-1;x++){if(g[y][x].t!=='#'||g[y][x].void)continue;
    for(const v of[0,1]){const a=v?id.get((y-1)*MW+x):id.get(y*MW+x-1),b=v?id.get((y+1)*MW+x):id.get(y*MW+x+1);
      const s1=v?g[y][x-1]:g[y-1][x],s2=v?g[y][x+1]:g[y+1][x];
      if(a===undefined||b===undefined||a===b||s1.t!=='#'||s2.t!=='#')continue;
      const p=Math.min(a,b)+'-'+Math.max(a,b);if(!walls.has(p))walls.set(p,{a,b,t:[]});walls.get(p).t.push([x,y,v])}}
  const set=list.map((_,i)=>i),find=i=>set[i]===i?i:set[i]=find(set[i]);
  for(const w of shuffle([...walls.values()])){const join=find(w.a)!==find(w.b);if(!join&&R()>.3)continue;set[find(w.a)]=find(w.b);
    const mid=w.t[w.t.length*(.3+R()*.4)|0],[x,y,v]=mid,c=g[y][x];
    c.arch=true;c.v=v;c.t=R()<.65?'D':'.';
  }
  for(const w of walls.values())for(const[x,y,v]of w.t){const c=g[y][x];if(c.t!=='#'||R()>.14)continue;
    const n=v?[g[y][x-1],g[y][x+1]]:[g[y-1][x],g[y+1][x]];if(n.some(o=>o.arch))continue;c.t='W';c.v=v}
}
function layout(){
  const th=L.theme,big=th===2||th===3||th===7; // bank, market and warehouse have a large hall
  MW=rint(22,31);MH=rint(20,26);NF=level<3?2:rint(2,3);
  grid=[];const cut=[];
  for(const[cx,cy]of shuffle([[0,0],[1,0],[0,1],[1,1]]).slice(0,rint(0,2))){const w=rint(4,8),h=rint(4,7);cut.push([cx?MW-1-w:1,cy?MH-1-h:1,w,h])}
  for(let k=0;k<NF;k++){const g=[];grid.push(g);
    for(let y=0;y<MH;y++){g.push([]);for(let x=0;x<MW;x++)g[y].push({t:x<1||y<1||x>MW-2||y>MH-2?'#':'.'})}
    if(big&&k===0){const s=rint(MH*.55|0,MH*.68|0);for(let x=1;x<MW-1;x++)g[s][x].t='#';split(g,1,s+1,MW-2,MH-2,7)}
    else split(g,1,1,MW-2,MH-2,th===1?7:rint(7,10));
    for(const[x0,y0,w,h]of cut)for(let y=y0;y<y0+h;y++)for(let x=x0;x<x0+w;x++){g[y][x].t='#';g[y][x].void=true}
  }
  // stair halls: 8 x 3 open areas with a flight of 4 tiles down the middle
  const used=[];
  for(let k=0;k<NF-1;k++){let ok=false;
    for(let t=0;t<200&&!ok;t++){const v=R()<.5,dir=R()<.5?1:-1,w=v?3:8,h=v?8:3,x=rint(1,MW-1-w),y=rint(1,MH-1-h);
      if(used.some(u=>x<u[0]+u[2]+1&&x+w+1>u[0]&&y<u[1]+u[3]+1&&y+h+1>u[1]))continue;
      if([k,k+1].some(f=>{for(let b=y;b<y+h;b++)for(let a=x;a<x+w;a++)if(grid[f][b][a].void)return true}))continue;
      used.push([x,y,w,h]);ok=true;
      for(const f of[k,k+1])for(let b=y;b<y+h;b++)for(let a=x;a<x+w;a++)grid[f][b][a]={t:'.',stairHall:true};
      for(let s=0;s<4;s++){const o=dir>0?2+s:5-s,a=v?x+1:x+o,b=v?y+o:y+1;
        grid[k][b][a]={t:'S',s,dx:v?0:dir,dy:v?dir:0,stairHall:true};grid[k+1][b][a]={t:'H',s,dx:v?0:dir,dy:v?dir:0,stairHall:true}}
    }
    if(!ok)return false}
  for(let k=0;k<NF;k++)connect(k);
  // start on the ground floor, then wall off anything that cannot be reached
  const ground=regions(0).list.filter(r=>!r.hall&&r.tiles.length>5&&r.tiles.length<60);if(!ground.length)return false;
  const sr=pick(ground),st=pick(sr.tiles);startPos=[st[0]+.5,st[1]+.5];
  const seen=flood(st[0]+st[1]*MW);
  for(let k=0;k<NF;k++){let n=0;for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){const c=grid[k][y][x];
      if(c.t==='.'||c.t==='D'){if(seen.has(x+y*MW+k*MW*MH))n++;else grid[k][y][x]={t:'#'}}}
    if(n<60)return false}
  rooms=[];for(let k=0;k<NF;k++)rooms.push(...regions(k).list);
  return true}
function generate(n,sd){
  level=n;seed=sd;L=difficulty(n,sd);open={};doorAnim={};
  for(let t=0;;t++){R=rng(sd+t*7919);if(layout()&&furnish())break;if(t>80)throw new Error('map generation failed')}
  buildWorld();
}
/* ---------- WebGL ---------- */
const VS=`#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in float m;layout(location=3) in vec3 c;
uniform mat4 uVP,uM;uniform float uMat;uniform vec3 uCol;
out vec3 vP,vN,vC,vL;out float vM;
void main(){vec4 w=uM*vec4(p,1.);vP=w.xyz;vN=mat3(uM)*(n/vec3(dot(uM[0].xyz,uM[0].xyz),dot(uM[1].xyz,uM[1].xyz),dot(uM[2].xyz,uM[2].xyz)));
vM=uMat<0.?m:uMat;vC=uMat<0.?c:uCol;vL=p;gl_Position=uVP*w;}`;
const FS=`#version 300 es
precision highp float;
in vec3 vP,vN,vC,vL;in float vM;out vec4 o;
uniform vec3 uEye,uFlash;uniform float uFlashI,uHit,uView,uLite;uniform vec4 uLamp[20],uBox[20];uniform float uFloors;uniform int uN;uniform vec3 uTint;
uniform sampler2D uAO;uniform vec2 uSize;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<4;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
float groove(float x,float w){float f=fract(x);return smoothstep(0.,w,f)*smoothstep(0.,w,1.-f);}
// surface: returns height, writes colour and shininess
float surf(int m,vec2 u,vec3 base,out vec3 col,out float sp){
  col=base;sp=.1;float h=0.;
  if(m==0){float g=groove(u.x,.02)*groove(u.y/.85,.025);col*=(.8+.35*fbm(u*5.))*mix(.5,1.,g);h=g*.6+fbm(u*14.)*.25;sp=.25;
    float s=step(abs(u.y-.62),.045);col=mix(col,mix(vec3(.85,.55,.05),vec3(.08),step(.5,fract((u.x+u.y)*5.))),s);}
  else if(m==1){float g=groove(u.x,.015)*groove(u.y,.015);col*=(.75+.4*fbm(u*3.))*(.9+.2*hash(floor(u)))*mix(.4,1.,g);h=g*.5+fbm(u*20.)*.08;sp=.55;}
  else if(m==2){col*=.92+.1*noise(u*60.)+.06*sin(u.x*40.);if(u.y<.55){float g=groove(u.x*3.,.05)*groove((u.y-.08)*2.1,.06);col=vec3(.34,.19,.1)*(.75+.5*fbm(vec2(u.x*30.,u.y*3.)))*mix(.6,1.,g);h=g*.6;sp=.3;}
    else h=noise(u*60.)*.05;if(abs(u.y-.57)<.025){col=vec3(.8,.76,.68);h=1.;}}
  else if(m==3){float row=floor(u.y*5.);vec2 q=vec2(u.x*.8+hash(vec2(row,3.))*7.,u.y*5.);float g=groove(q.x,.008)*groove(q.y,.06);
    col*=(.6+.7*fbm(vec2(q.x*3.,u.y*55.)))*(.8+.35*hash(floor(q)))*mix(.45,1.,g);h=g*.35;sp=.45;}
  else if(m==4){float g=groove(u.x*2.,.04)*groove(u.y*2.,.04);col*=(.9+.15*noise(u*70.))*mix(.65,1.,g);h=g*.4;}
  else if(m==5){col*=.8+.3*noise(vec2(u.x*3.,u.y*90.))+.1*fbm(u*7.);sp=.8;h=fbm(u*9.)*.05;}
  else if(m==6){col*=.85+.3*fbm(u*24.);h=fbm(u*40.)*.08;sp=.12;}
  else if(m==8){vec2 q=vec2(u.x*3.,u.y*7.);q.x+=mod(floor(q.y),2.)*.5;float g=groove(q.x,.04)*groove(q.y,.09);
    col=mix(vec3(.35,.34,.32),base*(.7+.5*hash(floor(q))),g)*(.85+.3*fbm(u*30.));h=g*.8+fbm(u*40.)*.2;}
  else if(m==9){col*=.78+.3*noise(u*55.)+.12*fbm(u*6.);h=noise(u*55.)*.3;sp=.03;}
  else if(m==10){float v=abs(fbm(u*1.7+fbm(u*3.)*2.)-.5);float g=groove(u.x,.008)*groove(u.y,.008);col*=(.82+.3*fbm(u*4.))*mix(.8,1.,smoothstep(0.,.07,v))*mix(.6,1.,g);h=g*.3;sp=.7;}
  else if(m==12){col*=.93+.1*fbm(u*30.);h=fbm(u*50.)*.06;if(u.y<.5){col*=.72;sp=.2;}if(abs(u.y-.52)<.022){col*=.35;h=.6;}}
  return h;}
void main(){
  int m=int(vM+.5);
  if(m==7){o=vec4(vC,1.);return;}
  vec3 N=normalize(vN),a=abs(N);
  vec2 u=a.y>.5?vP.xz:(a.x>.5?vec2(vP.z,vP.y):vec2(vP.x,vP.y));
  float fk=floor((vP.y+N.y*.06)/2.4);
  if(a.y<.5&&(m==0||m==2||m==12))u.y=vP.y-fk*2.4;
  if(uView>.5&&(m==5||m==6))u=a.y>.5?vL.xz:vec2(vL.x+vL.z,vL.y);
  vec3 alb,t1;float sp,s1;float h=surf(m,u,vC,alb,sp);
  float e=.006,hx=h,hy=h;if(uLite<.5){hx=surf(m,u+vec2(e,0),vC,t1,s1);hy=surf(m,u+vec2(0,e),vC,t1,s1);}
  vec3 T=a.y>.5?vec3(1,0,0):(a.x>.5?vec3(0,0,1):vec3(1,0,0)),B=a.y>.5?vec3(0,0,1):vec3(0,1,0);
  vec3 Nb=normalize(N-(T*(hx-h)+B*(hy-h))*.9);
  vec3 V=normalize(uEye-vP);
  float ao=1.;
  if(uView<.5){vec2 q=clamp((vP.xz+N.xz*.22)/uSize,0.,1.);q.y=(clamp(q.y,.002,.998)+clamp(fk,0.,uFloors-1.))/uFloors;ao=mix(.4,1.,smoothstep(.2,.85,texture(uAO,q).r));
    if(a.y<.5){float ly=vP.y-fk*2.4;ao*=mix(.74,1.,smoothstep(0.,.3,ly))*mix(1.,.72,smoothstep(1.9,2.3,ly));}}
  if(uView<.5&&uLite<.5){float g=fbm(vP.xz*.55+vP.y*.8);alb*=.86+.26*g;sp*=.7+.6*g;}
  vec3 lit=vec3(.14,.16,.2)*(.7+.3*Nb.y)*ao;
  for(int i=0;i<20;i++){ if(i>=uN)break;
    if(abs(uLamp[i].w-fk)>.5)continue;
    vec4 b=uBox[i];vec2 q=vP.xz+N.xz*.1;
    float in_=smoothstep(b.x-1.2,b.x,q.x)*smoothstep(b.z+1.2,b.z,q.x)*smoothstep(b.y-1.2,b.y,q.y)*smoothstep(b.w+1.2,b.w,q.y);
    if(in_<=0.)continue;
    vec3 d=uLamp[i].xyz-vP;float r=length(d);vec3 l=d/r;
    float att=in_/(1.+.09*r*r),df=max(dot(Nb,l),0.);
    lit+=uTint*att*df*1.5*ao;
    lit+=uTint*att*sp*pow(max(dot(Nb,normalize(l+V)),0.),40.)*1.6/max(dot(alb,vec3(.33)),.2);
  }
  vec3 fd=uFlash-vP;float fr=length(fd);lit+=vec3(1.,.65,.25)*uFlashI*max(dot(Nb,fd/fr),0.)/(1.+fr*fr*.8);
  if(uView>.5)lit=vec3(.28)+vec3(.9,.92,1.)*max(dot(Nb,normalize(vec3(-.4,.8,.3))),0.)*.8+pow(max(dot(Nb,normalize(vec3(-.3,.6,.7)+V)),0.),30.)*sp+vec3(1.,.55,.15)*uFlashI*(.25+2.6*pow(max(Nb.y,0.),2.));
  vec3 c=pow(alb,vec3(2.2))*lit*1.7;
  c=mix(c,vec3(1.),uHit);
  c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);
  float dist=length(uEye-vP);if(uView<.5)c=mix(c,vec3(.02,.025,.035),1.-exp(-dist*dist*.0022));
  c=pow(clamp(c,0.,1.),vec3(1./2.2))+(hash(gl_FragCoord.xy)-.5)/255.;
  o=vec4(c,0.);
}`;
function shader(t,src){const s=gl.createShader(t);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(s));return s}
const prog=gl.createProgram();gl.attachShader(prog,shader(gl.VERTEX_SHADER,VS));gl.attachShader(prog,shader(gl.FRAGMENT_SHADER,FS));gl.linkProgram(prog);gl.useProgram(prog);
const U={};for(const n of['uVP','uM','uMat','uCol','uEye','uFlash','uFlashI','uHit','uView','uLite','uLamp','uBox','uN','uTint','uAO','uSize','uFloors'])U[n]=gl.getUniformLocation(prog,n);
function mesh(data,old){const m=old||{vao:gl.createVertexArray(),buf:gl.createBuffer()};gl.bindVertexArray(m.vao);gl.bindBuffer(gl.ARRAY_BUFFER,m.buf);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(data),gl.STATIC_DRAW);
  [[0,3,0],[1,3,12],[2,1,24],[3,3,28]].forEach(([i,s,o])=>{gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,s,gl.FLOAT,false,40,o)});
  m.n=data.length/10;return m}
function quad(d,a,b,c,e,n,m,col){for(const p of[a,b,c,a,c,e])d.push(...p,...n,m,...col)}
function box(d,x0,y0,z0,x1,y1,z1,m,col,top,topCol){
  quad(d,[x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],[0,0,1],m,col);
  quad(d,[x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],[0,0,-1],m,col);
  quad(d,[x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],[1,0,0],m,col);
  quad(d,[x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],[-1,0,0],m,col);
  quad(d,[x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],[0,1,0],top??m,topCol||col);
  quad(d,[x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],[0,-1,0],m,col)}
// smooth unit shapes
function lathe(profile,seg=20){const d=[];for(let i=0;i<profile.length-1;i++){const[r0,y0]=profile[i],[r1,y1]=profile[i+1];
  const nr=y1-y0,ny=r0-r1,l=Math.hypot(nr,ny)||1;
  for(let j=0;j<seg;j++){const a=j/seg*6.2832,b=(j+1)/seg*6.2832,P=(r,y,t)=>[Math.cos(t)*r,y,Math.sin(t)*r],N=t=>[Math.cos(t)*nr/l,ny/l,Math.sin(t)*nr/l];
    for(const[r,y,t]of[[r0,y0,a],[r1,y1,a],[r1,y1,b],[r0,y0,a],[r1,y1,b],[r0,y0,b]])d.push(...P(r,y,t),...N(t),6,1,1,1)}}return d}
const ball=[];for(let i=0;i<=12;i++){const a=-Math.PI/2+i/12*Math.PI;ball.push([Math.max(0,Math.cos(a)),Math.sin(a)])}
const SPHERE=mesh(lathe(ball)),CYL=mesh(lathe([[0,-.5],[.92,-.5],[1,-.46],[1,.46],[.92,.5],[0,.5]])),
  LIMB=mesh(lathe([[0,-.5],[.6,-.48],[.82,-.4],[.85,-.2],[1,.35],[.85,.47],[0,.5]])),
  BARREL=mesh(lathe([[0,-.5],[.9,-.5],[1,-.47],[.93,-.43],[.93,-.2],[1,-.17],[.93,-.14],[.93,.14],[1,.17],[.93,.2],[.93,.43],[1,.47],[.9,.5],[0,.5]],24));
const CUBE=(()=>{const d=[];box(d,-.5,-.5,-.5,.5,.5,.5,6,[1,1,1]);return mesh(d)})();
const RAW={};RAW.ball=lathe(ball.filter((_,i)=>i%2===0),10);RAW.cyl=lathe([[0,-.5],[.93,-.5],[1,-.45],[1,.45],[.93,.5],[0,.5]],12);
RAW.cube=[];box(RAW.cube,-.5,-.5,-.5,.5,.5,.5,6,[1,1,1]);
/* ---------- light beams and glow ---------- */
function program(vs,fs,names){const p=gl.createProgram();gl.attachShader(p,shader(gl.VERTEX_SHADER,vs));gl.attachShader(p,shader(gl.FRAGMENT_SHADER,fs));gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));const u={p};for(const n of names)u[n]=gl.getUniformLocation(p,n);return u}
const BEAM=program(`#version 300 es
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in float t;layout(location=3) in vec3 c;
uniform mat4 uVP;out vec3 vP,vN,vC;out float vT;void main(){vP=p;vN=n;vC=c;vT=t;gl_Position=uVP*vec4(p,1.);}`,
`#version 300 es
precision highp float;in vec3 vP,vN,vC;in float vT;out vec4 o;uniform vec3 uEye;uniform float uTime;
float hash(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float noise(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+1.),f.x),f.y),f.z);}
void main(){
  float d=length(uEye-vP),a;
  float haze=.55+.9*noise(vP*2.6+vec3(uTime*.12,-uTime*.07,uTime*.09));
  if(vN.y>1.5){ // sunlight pool on the floor: vN.x, vN.z run across it
    a=smoothstep(0.,.18,vN.x)*smoothstep(1.,.82,vN.x)*smoothstep(0.,.15,vN.z)*smoothstep(1.,.8,vN.z)*.34;
    a*=1.-.8*(1.-smoothstep(.015,.04,abs(vN.x-.5)));
  }else{
    if(vN.y>.5){vec2 q=vP.xz-vN.xz,v=uEye.xz-vP.xz;float f=abs(dot(normalize(q+1e-4),normalize(v+1e-4)));a=pow(f,2.5)*pow(1.-vT,1.1)*.3;} // lamp cone
    else a=pow(sin(3.14159*clamp(vN.x,0.,1.)),1.5)*(1.-vT)*.095;                    // window shaft
    a*=haze*smoothstep(.15,1.4,d);
    // drifting dust
    a+=a*step(.955,noise(vP*48.+vec3(0,uTime*.6,0)))*1.4;
  }
  o=vec4(vC,a);}`,['uVP','uEye','uTime']);
let beams=null,windowsLit=[];
function buildBeams(){
  const d=[],v=(p,n,t,c)=>d.push(...p,...n,t,...c),sheet=(a,b,c,e,col)=>{ // a,b at the window; c,e on the floor
    v(a,[0,0,0],0,col);v(b,[1,0,0],0,col);v(e,[1,0,0],1,col);v(a,[0,0,0],0,col);v(e,[1,0,0],1,col);v(c,[0,0,0],1,col)};
  const sun=[1,.9,.66];
  for(const w of windowsLit){
    // inward point: s along the window, h above this floor, q out from the wall
    const P=(s,h,q)=>[w.x+.5+w.dx*(.53+q)+(w.dx?0:s),w.Y+h,w.y+.5+w.dy*(.53+q)+(w.dy?0:s)];
    const far=h=>h*1.35;
    for(const h of[.7,1.2,1.72])sheet(P(-.4,h,0),P(.4,h,0),P(-.55,.02,far(h)),P(.55,.02,far(h)),sun);
    for(const s of[-.38,0,.38])sheet(P(s,.68,0),P(s,1.73,0),P(s*1.35,.02,far(.68)),P(s*1.35,.02,far(1.73)),sun);
    const Q=(u,t)=>P((u-.5)*(.8+.3*t),.016,far(.68)+t*(far(1.73)-far(.68)));
    for(const[u,t]of[[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]])v(Q(u,t),[u,2,t],0,sun);
  }
  const tint=THEMES[L.theme].tint[0]>1.05?[1,.84,.56]:[.82,.9,1];
  for(const l of lampList){const c=cell(l.x,l.z,l.k);if(!c||c.t==='H'||c.t==='S')continue;
    const top=l.y-.06,bot=l.k*FH+.02,N=24;
    for(let i=0;i<N;i++){const a=i/N*6.2832,b=(i+1)/N*6.2832,P=(t,r)=>[l.x+Math.cos(t)*r,r<.5?top:bot,l.z+Math.sin(t)*r],n=[l.x,1,l.z];
      v(P(a,.2),n,0,tint);v(P(a,1.25),n,1,tint);v(P(b,1.25),n,1,tint);v(P(a,.2),n,0,tint);v(P(b,1.25),n,1,tint);v(P(b,.2),n,0,tint)}}
  beams=mesh(d,beams);
}
const QUAD=`#version 300 es
out vec2 uv;void main(){uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(uv*2.-1.,0,1);}`;
const BLUR=program(QUAD,`#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex;uniform vec2 uStep;uniform float uMask;
void main(){vec3 c=vec3(0);float w[5]=float[](.227,.195,.122,.054,.016);
  for(int i=-4;i<=4;i++){vec4 t=texture(uTex,uv+uStep*float(i));c+=mix(t.rgb,t.rgb*t.a,uMask)*w[abs(i)];}o=vec4(c,1);}`,['uTex','uStep','uMask']);
const COMP=program(QUAD,`#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex,uGlow;uniform float uTime;
void main(){
  vec2 off=(uv-.5)*dot(uv-.5,uv-.5)*.006; // slight lens fringe
  vec3 c=vec3(texture(uTex,uv-off).r,texture(uTex,uv).g,texture(uTex,uv+off).b);
  vec3 g=texture(uGlow,uv).rgb;c=1.-(1.-c)*(1.-min(g*1.5,1.));
  c=mix(c,c*c*(3.-2.*c),.28);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,.94);
  c*=1.-.55*smoothstep(.25,.8,length(uv-.5));
  c+=(fract(sin(dot(gl_FragCoord.xy+fract(uTime)*91.,vec2(12.9898,78.233)))*43758.5453)-.5)*.028;
  o=vec4(c,1);}`,['uTex','uGlow','uTime']);
const emptyVAO=gl.createVertexArray();
let pfb=null;
function target(w,h){const t=gl.createTexture(),f=gl.createFramebuffer();gl.bindTexture(gl.TEXTURE_2D,t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const p of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
  for(const p of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER,f);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);return{t,f,w,h}}
function buffers(){
  if(pfb&&pfb.W===W&&pfb.H===H)return;
  if(pfb){for(const o of[pfb.full,pfb.a,pfb.b]){gl.deleteTexture(o.t);gl.deleteFramebuffer(o.f)}gl.deleteFramebuffer(pfb.ms);pfb.rb.forEach(x=>gl.deleteRenderbuffer(x))}
  gl.activeTexture(gl.TEXTURE1);
  const ms=gl.createFramebuffer(),rb=[gl.createRenderbuffer(),gl.createRenderbuffer()],n=Math.min(4,gl.getParameter(gl.MAX_SAMPLES));
  gl.bindFramebuffer(gl.FRAMEBUFFER,ms);
  [[gl.RGBA8,gl.COLOR_ATTACHMENT0],[gl.DEPTH_COMPONENT24,gl.DEPTH_ATTACHMENT]].forEach(([fmt,at],i)=>{gl.bindRenderbuffer(gl.RENDERBUFFER,rb[i]);gl.renderbufferStorageMultisample(gl.RENDERBUFFER,n,fmt,W,H);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,at,gl.RENDERBUFFER,rb[i])});
  pfb={W,H,ms,rb,full:target(W,H),a:target(W>>2||1,H>>2||1),b:target(W>>2||1,H>>2||1)};
  gl.activeTexture(gl.TEXTURE0);
}
function post(){
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER,pfb.ms);gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,pfb.full.f);gl.blitFramebuffer(0,0,W,H,0,0,W,H,gl.COLOR_BUFFER_BIT,gl.NEAREST);
  gl.disable(gl.DEPTH_TEST);gl.bindVertexArray(emptyVAO);gl.activeTexture(gl.TEXTURE1);
  const{a,b,full}=pfb;gl.useProgram(BLUR.p);gl.uniform1i(BLUR.uTex,1);gl.viewport(0,0,a.w,a.h);
  const pass=(src,dst,x,y,mask)=>{gl.bindFramebuffer(gl.FRAMEBUFFER,dst.f);gl.bindTexture(gl.TEXTURE_2D,src.t);gl.uniform2f(BLUR.uStep,x/a.w,y/a.h);gl.uniform1f(BLUR.uMask,mask);gl.drawArrays(gl.TRIANGLES,0,3)};
  pass(full,a,1,0,1);pass(a,b,0,1,0);pass(b,a,2.2,0,0);pass(a,b,0,2.2,0);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.useProgram(COMP.p);
  gl.bindTexture(gl.TEXTURE_2D,full.t);gl.activeTexture(gl.TEXTURE2);gl.bindTexture(gl.TEXTURE_2D,b.t);
  gl.uniform1i(COMP.uTex,1);gl.uniform1i(COMP.uGlow,2);gl.uniform1f(COMP.uTime,performance.now()/1000%100);gl.drawArrays(gl.TRIANGLES,0,3);
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(prog);
}
/* matrices (column major) */
const mul=(a,b)=>{const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o};
const I=[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1];
const Tm=(x,y,z)=>[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1],Sm=(x,y,z)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1];
const Rx=a=>{const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]};
const Ry=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]};
const Rz=a=>{const c=Math.cos(a),s=Math.sin(a);return[c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]};
const persp=(f,asp,n,fa)=>{const t=1/Math.tan(f/2);return[t/asp,0,0,0,0,t,0,0,0,0,(fa+n)/(n-fa),-1,0,0,2*fa*n/(n-fa),0]};
function draw(m,M,mat,col){gl.uniformMatrix4fv(U.uM,false,M);gl.uniform1f(U.uMat,mat);gl.uniform3fv(U.uCol,col);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.n)}
function part(base,mesh_,x,y,z,sx,sy,sz,col,mat=6,rx=0,rz=0){let M=mul(base,Tm(x,y,z));if(rz)M=mul(M,Rz(rz));if(rx)M=mul(M,Rx(rx));draw(mesh_,mul(M,Sm(sx,sy,sz)),mat,col)}

/* ---------- static world mesh ---------- */
let world=null,lampList=[],aoTex=gl.createTexture();

function bake(d,src,M,m,col){
  const s=[0,4,8].map(i=>M[i]*M[i]+M[i+1]*M[i+1]+M[i+2]*M[i+2]);
  for(let i=0;i<src.length;i+=10){const x=src[i],y=src[i+1],z=src[i+2],a=src[i+3]/s[0],b=src[i+4]/s[1],c=src[i+5]/s[2];
    const nx=M[0]*a+M[4]*b+M[8]*c,ny=M[1]*a+M[5]*b+M[9]*c,nz=M[2]*a+M[6]*b+M[10]*c,l=Math.hypot(nx,ny,nz)||1;
    d.push(M[0]*x+M[4]*y+M[8]*z+M[12],M[1]*x+M[5]*y+M[9]*z+M[13],M[2]*x+M[6]*y+M[10]*z+M[14],nx/l,ny/l,nz/l,m,col[0],col[1],col[2])}
}
function buildWorld(){
  windowsLit=[];
  const d=[],T=THEMES[L.theme],keepR=R;
  for(let k=0;k<NF;k++){const Y=k*FH,H=Y+FH;
    for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){const c=grid[k][y][x];
      if(c.t==='#'){let seen=false;for(let j=-1;j<2;j++)for(let i=-1;i<2;i++){const n=cell(x+i,y+j,k);if(n&&n.t!=='#')seen=true}
        if(!seen)continue;box(d,x,Y,y,x+1,H,y+1,T.wm,T.wall);
        // skirting boards, and daylight windows on the outside walls
        for(const[dx,dy]of DIRS){const n=cell(x+dx,y+dy,k);if(!n||n.t!=='.')continue;
          const F=(a0,a1,y0,y1,t,m,col)=>{const X=dx?(dx>0?[x+1,x+1+t]:[x-t,x]):[x+a0,x+a1],Z=dy?(dy>0?[y+1,y+1+t]:[y-t,y]):[y+a0,y+a1];box(d,X[0],y0,Z[0],X[1],y1,Z[1],m,col)};
          F(0,1,Y,Y+.09,.02,T.tm,T.trim);
          if((x===0||y===0||x===MW-1||y===MH-1||c.void)&&(x+y)%2===0){const q=cell(x+dx*2,y+dy*2,k);if(q&&q.t!=='H'&&q.t!=='S')windowsLit.push({x,y,dx,dy,Y});F(.1,.9,Y+.65,Y+1.75,.012,7,[.55,.74,.95]);F(.1,.9,Y+.65,Y+.88,.016,7,[.2,.3,.22]);
            for(const[a,b]of[[.06,.12],[.47,.53],[.88,.94]])F(a,b,Y+.62,Y+1.78,.035,T.tm,T.trim);for(const b of[.6,1.18,1.74])F(.06,.94,Y+b,Y+b+.06,.045,T.tm,T.trim)}}
        continue}
      // floor slab (and the ceiling of the floor below)
      if(c.t!=='H'&&c.t!=='S'){if(k===0)quad(d,[x,0,y+1],[x+1,0,y+1],[x+1,0,y],[x,0,y],[0,1,0],T.fm,T.floor);
        else{quad(d,[x,Y,y+1],[x+1,Y,y+1],[x+1,Y,y],[x,Y,y],[0,1,0],T.fm,T.floor);box(d,x,Y-SLAB,y,x+1,Y-.001,y+1,6,T.trim,4,T.floor)}}
      if(c.t!=='H'&&k>0)quad(d,[x,Y-SLAB-.001,y],[x+1,Y-SLAB-.001,y],[x+1,Y-SLAB-.001,y+1],[x,Y-SLAB-.001,y+1],[0,-1,0],4,T.ceil);
      if(k===NF-1&&c.t!=='S')quad(d,[x,H-SLAB,y],[x+1,H-SLAB,y],[x+1,H-SLAB,y+1],[x,H-SLAB,y+1],[0,-1,0],4,T.ceil);
      if(c.t==='S'){
        if(k===0)quad(d,[x,0,y+1],[x+1,0,y+1],[x+1,0,y],[x,0,y],[0,1,0],T.fm,T.floor);
        for(let i=0;i<6;i++){const top=Y+(c.s*6+i+1)*FH/24,a=i/6,b=(i+1)/6,
            X=c.dx>0?[x+a,x+b]:c.dx<0?[x+1-b,x+1-a]:[x+.04,x+.96],Z=c.dy>0?[y+a,y+b]:c.dy<0?[y+1-b,y+1-a]:[y+.04,y+.96];
          box(d,X[0],top-.22,Z[0],X[1],top-.03,Z[1],T.tm,T.trim);box(d,X[0]-.01,top-.03,Z[0]-.01,X[1]+.01,top,Z[1]+.01,T.fm===9?9:3,T.fm===9?T.floor:WOOD)}
        for(const s of[.05,.95]){const ang=Math.atan(FH/4),px=c.dx?x+.5:x+s,pz=c.dx?y+s:y+.5,top=Y+(c.s+.5)*FH/4;
          bake(d,RAW.cube,mul(Tm(px,top+.6,pz),mul(c.dx?Rz(c.dx*ang):Rx(-c.dy*ang),Sm(c.dx?1.17:.05,.05,c.dx?.05:1.17))),3,DARKW);
          box(d,px-.02,top,pz-.02,px+.02,top+.6,pz+.02,5,METAL)}}
      if(c.t==='H'){ // railing around the stairwell
        for(const[dx,dy]of DIRS){const n=cell(x+dx,y+dy,k);if(!n||n.t==='H'||(dx===c.dx&&dy===c.dy))continue;
          const px=x+.5+dx*.48,pz=y+.5+dy*.48,ax=dx?0:.5,az=dy?0:.5;
          box(d,px-ax-.025,Y+.52,pz-az-.025,px+ax+.025,Y+.58,pz+az+.025,3,DARKW);for(const t of[-.66,0,.66])box(d,px+ax*t-.018,Y,pz+az*t-.018,px+ax*t+.018,Y+.53,pz+az*t+.018,5,METAL)}}
      if(c.t==='W'||c.arch){
        const F=(a0,b0,a1,b1,m,col,t=.03)=>c.v?box(d,x+a0,Y+b0,y-t,x+a1,Y+b1,y+1+t,m,col):box(d,x-t,Y+b0,y+a0,x+1+t,Y+b1,y+a1,m,col);
        if(c.t==='W'){F(0,0,1,.45,T.wm,T.wall,0);F(0,1.25,1,FH,T.wm,T.wall,0);F(0,.42,1,.49,T.tm,T.trim,.05);F(0,1.22,1,1.28,T.tm,T.trim);F(0,.49,.05,1.22,T.tm,T.trim);F(.95,.49,1,1.22,T.tm,T.trim)}
        else{F(0,1.4,1,FH,T.wm,T.wall,0);F(0,0,.05,1.4,T.tm,T.trim);F(.95,0,1,1.4,T.tm,T.trim);F(0,1.35,1,1.43,T.tm,T.trim)}}
    }
  }
  for(const p of placed){R=rng(p.sd);PROPS[p.name][3](kit(d,mul(Tm(p.x,p.k*FH,p.y),Ry(-p.r*Math.PI/2)),p))}
  for(const r of rugs){const y=r.k*FH;box(d,r.x-r.w/2,y,r.y-r.d/2,r.x+r.w/2,y+.008,r.y+r.d/2,9,r.c.map(v=>v*.6));box(d,r.x-r.w/2+.12,y,r.y-r.d/2+.12,r.x+r.w/2-.12,y+.012,r.y+r.d/2-.12,9,r.c)}
  // one ceiling light per room, more in big ones
  lampList=[];
  for(const room of rooms){const xs=room.tiles.map(t=>t[0]),ys=room.tiles.map(t=>t[1]),x0=Math.min(...xs),x1=Math.max(...xs)+1,y0=Math.min(...ys),y1=Math.max(...ys)+1;
    const nx=Math.ceil((x1-x0)/10),ny=Math.ceil((y1-y0)/10);
    for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){const w=(x1-x0)/nx,h=(y1-y0)/ny,cx=x0+w*(i+.5),cz=y0+h*(j+.5),top=(room.k+1)*FH-SLAB;
      lampList.push({x:cx,y:top-.3,z:cz,k:room.k,box:[x0+w*i,y0+h*j,x0+w*(i+1),y0+h*(j+1)]});
      const c=cell(cx,cz,room.k+1);if(c&&c.t==='H')continue;
      const col=THEMES[L.theme].tint[0]>1.05?[1,.92,.72]:[.95,.98,1];
      if(L.theme===1||L.theme===2){box(d,cx-.01,top-.22,cz-.01,cx+.01,top,cz+.01,5,DARK);bake(d,RAW.cyl,mul(Tm(cx,top-.28,cz),Sm(.3,.12,.3)),5,L.theme===2?GOLD:DARKW);bake(d,RAW.ball,mul(Tm(cx,top-.34,cz),Sm(.19,.09,.19)),7,col)}
      else{box(d,cx-.55,top-.06,cz-.24,cx+.55,top,cz+.24,5,[.5,.5,.52]);box(d,cx-.49,top-.068,cz-.18,cx+.49,top-.05,cz+.18,7,col)}}
  }
  R=keepR;
  world=mesh(d,world);buildBeams();
  // soft shadows where walls and furniture meet the floor: one slice per floor
  const S=4,w=MW*S,h=MH*S,px=new Uint8Array(w*h*NF);
  for(let k=0;k<NF;k++){const occ=(x,y)=>{const c=cell(x,y,k);if(!c||c.t==='#')return 0;return c.prop?.4:1};
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){let n=0;for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++)n+=occ((x+.5+i*1.1)/S,(y+.5+j*1.1)/S);px[(k*h+y)*w+x]=n*255/25}}
  gl.bindTexture(gl.TEXTURE_2D,aoTex);gl.pixelStorei(gl.UNPACK_ALIGNMENT,1);gl.texImage2D(gl.TEXTURE_2D,0,gl.R8,w,h*NF,0,gl.RED,gl.UNSIGNED_BYTE,px);
  for(const p of[gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,p,gl.LINEAR);
  for(const p of[gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
}
/* ---------- props ----------
   Each model is built around the middle of its footprint, facing +z (its back is at -z). */
const WOOD=[.42,.25,.12],DARKW=[.24,.13,.07],METAL=[.5,.53,.57],DARK=[.07,.07,.08],WHITE=[.88,.89,.9],
  RED=[.55,.07,.06],BLUE=[.1,.2,.45],GREEN=[.12,.36,.16],GOLD=[.95,.68,.16],CARD=[.55,.38,.2],SKIN=[.7,.5,.36];
const PALETTE=[RED,BLUE,GREEN,[.75,.5,.06],[.45,.15,.45],[.1,.4,.45],[.8,.8,.75]];
function kit(d,M,r){ // drawing helpers in the prop's own space
  const at=(mesh,x,y,z,sx,sy,sz,m,c,rx=0,rz=0)=>{let T=mul(M,Tm(x,y,z));if(rz)T=mul(T,Rz(rz));if(rx)T=mul(T,Rx(rx));bake(d,mesh,mul(T,Sm(sx,sy,sz)),m,c)};
  return{ // b: box by centre x, bottom y, centre z, size
    b:(x,y,z,w,h,dp,m,c,rx,rz)=>at(RAW.cube,x,y+h/2,z,w,h,dp,m,c,rx,rz),
    c:(x,y,z,rad,h,m,c,rx,rz)=>at(RAW.cyl,x,y+h/2,z,rad,h,rad,m,c,rx,rz),
    s:(x,y,z,sx,sy,sz,m,c)=>at(RAW.ball,x,y,z,sx,sy,sz,m,c),
    legs(w,dp,h,c,m=3,t=.05){for(const i of[-1,1])for(const j of[-1,1])this.b(i*(w/2-t),0,j*(dp/2-t),t,h,t,m,c)}}}
const chair=(k,x,z,face,c=WOOD)=>{const f=face; // face: +1 looks toward +z
  for(const i of[-.12,.12])for(const j of[-.12,.12])k.b(x+i,0,z+j,.035,.3,.035,3,c);k.b(x,.3,z,.3,.04,.3,3,c);k.b(x,.34,z-f*.135,.3,.34,.035,3,c)};
// name: [width, depth, height used for cover, model]  (height 0 = can be walked through)
const PROPS={
 bed:[1,2,.45,k=>{k.b(0,.08,0,.86,.16,1.8,3,DARKW);k.legs(.86,1.8,.08,DARKW);k.b(0,.24,0,.82,.14,1.74,9,WHITE);k.b(0,.34,.25,.85,.08,1.25,9,pick(PALETTE));k.b(0,.38,-.66,.56,.1,.3,9,WHITE);k.b(0,.08,-.92,.9,.66,.07,3,DARKW);k.b(0,.08,.9,.9,.36,.06,3,DARKW)}],
 wardrobe:[1,1,1.5,k=>{k.b(0,0,-.2,.9,1.6,.55,3,WOOD);for(const i of[-.22,.22])k.b(i,.08,.08,.41,1.44,.02,3,DARKW);for(const i of[-.04,.04])k.s(i,.8,.11,.022,.022,.022,5,GOLD)}],
 nightstand:[1,1,.5,k=>{k.b(0,0,-.22,.5,.45,.42,3,WOOD);k.b(0,.25,0,.4,.14,.02,3,DARKW);k.c(0,.45,-.22,.1,.03,5,GOLD);k.c(0,.48,-.22,.015,.2,5,GOLD);k.c(0,.66,-.22,.14,.18,7,[1,.82,.5])}],
 sofa:[2,1,.6,k=>{const c=pick(PALETTE).map(v=>v*.75);k.b(0,.06,-.08,1.8,.2,.75,9,c);k.b(0,.2,-.38,1.8,.5,.2,9,c);for(const i of[-.86,.86])k.b(i,.06,-.08,.17,.42,.75,9,c);
   for(const i of[-.39,.39]){k.b(i,.26,0,.74,.13,.56,9,c);k.s(i,.55,-.23,.3,.2,.1,9,c)}k.legs(1.75,.7,.06,DARK)}],
 armchair:[1,1,.6,k=>{const c=pick(PALETTE).map(v=>v*.7);k.b(0,.06,0,.75,.24,.66,9,c);k.b(0,.2,-.3,.75,.55,.17,9,c);for(const i of[-.33,.33])k.b(i,.2,.02,.14,.26,.62,9,c);k.legs(.72,.62,.06,DARK)}],
 tv:[2,1,.45,k=>{k.b(0,0,-.2,1.5,.36,.45,3,DARKW);k.b(0,.36,-.25,.22,.04,.18,5,DARK);k.b(0,.4,-.28,1.25,.72,.05,5,DARK);k.b(0,.43,-.25,1.18,.65,.01,7,[.09,.14,.22])}],
 coffee:[1,1,.3,k=>{k.b(0,.24,0,.75,.05,.55,3,WOOD);k.legs(.72,.52,.24,DARKW);k.b(-.1,.29,0,.22,.04,.16,6,pick(PALETTE));k.c(.2,.29,.08,.04,.09,6,WHITE)}],
 bookshelf:[1,1,1.5,k=>{k.b(0,0,-.43,.92,1.55,.05,3,DARKW);for(const i of[-.45,.45])k.b(i,0,-.27,.05,1.55,.36,3,WOOD);
   for(let s=0;s<5;s++){const y=s*.37;k.b(0,y,-.27,.9,.04,.36,3,WOOD);if(s<4)for(let x=-.39;x<.38;){const w=.04+R()*.05;if(R()<.85)k.b(x+w/2,y+.04,-.28,w*.86,.2+R()*.11,.24,6,pick(PALETTE));x+=w}}}],
 table:[2,2,.45,k=>{k.b(0,.42,0,1.15,.05,.8,3,WOOD);k.legs(1.1,.75,.42,DARKW,3,.07);for(const x of[-.3,.3]){chair(k,x,-.6,1);chair(k,x,.6,-1);for(const z of[-.22,.22]){k.c(x,.47,z,.12,.012,6,WHITE);k.c(x+.18,.47,z,.028,.08,5,[.6,.75,.8])}}k.s(0,.53,0,.1,.06,.1,5,BLUE)}],
 counter:[1,1,.55,k=>{k.b(0,0,-.17,1,.5,.6,3,WOOD);k.b(0,.5,-.16,1,.05,.66,10,[.3,.3,.32]);k.b(0,.06,.14,.46,.38,.015,3,DARKW);k.s(0,.33,.16,.09,.012,.012,5,METAL);
   if(R()<.5){k.c(-.2,.55,-.2,.09,.14,5,METAL)}else{k.b(.1,.55,-.2,.26,.03,.2,3,CARD);k.s(.1,.61,-.2,.05,.045,.05,6,RED)}k.b(0,1.15,-.34,.96,.55,.3,3,WOOD)}],
 fridge:[1,1,1.3,k=>{k.b(0,0,-.14,.72,1.45,.68,5,WHITE);k.b(0,.92,.205,.72,.015,.01,6,DARK);for(const y of[.55,1])k.b(-.26,y,.23,.03,.3,.04,5,METAL);k.b(.12,1.15,.205,.14,.12,.008,6,pick(PALETTE))}],
 stove:[1,1,.55,k=>{k.b(0,0,-.17,.82,.54,.62,5,METAL);k.b(0,.08,.145,.62,.32,.012,5,DARK);k.b(0,.43,.17,.6,.03,.03,5,WHITE);for(const i of[-.2,.2])for(const j of[-.34,0])k.c(i,.54,j,.12,.02,5,DARK);k.b(0,.54,-.46,.82,.2,.04,5,METAL);k.c(-.2,.56,0,.11,.13,5,[.6,.62,.66])}],
 bathtub:[2,1,.45,k=>{k.b(0,0,-.08,1.75,.08,.72,6,WHITE);for(const z of[-.42,.26])k.b(0,.08,z,1.75,.34,.08,6,WHITE);for(const x of[-.84,.84])k.b(x,.08,-.08,.08,.34,.6,6,WHITE);k.b(0,.26,-.08,1.6,.02,.6,5,[.35,.6,.75]);k.c(-.72,.42,-.4,.025,.18,5,METAL);k.b(-.66,.58,-.4,.14,.03,.03,5,METAL)}],
 toilet:[1,1,.4,k=>{k.c(0,0,-.1,.13,.22,6,WHITE);k.s(0,.25,-.06,.19,.09,.23,6,WHITE);k.c(0,.3,-.04,.14,.02,5,[.4,.55,.65]);k.b(0,.25,-.34,.42,.45,.17,6,WHITE);k.b(0,.7,-.34,.46,.04,.2,6,WHITE)}],
 sink:[1,1,.55,k=>{k.c(0,0,-.3,.07,.45,6,WHITE);k.b(0,.45,-.28,.55,.14,.4,6,WHITE);k.b(0,.59,-.25,.4,.008,.24,5,[.4,.55,.65]);k.c(0,.59,-.42,.018,.13,5,METAL);k.b(0,.85,-.48,.5,.65,.02,3,DARKW);k.b(0,.89,-.465,.42,.57,.006,5,[.75,.85,.9])}],
 plant:[1,1,.3,k=>{k.c(0,0,0,.16,.28,6,[.55,.24,.12]);k.c(0,.28,0,.025,.3,3,DARKW);for(let i=0;i<34;i++)k.s((R()-.5)*.42,.5+R()*.5,(R()-.5)*.42,.085,.025,.045,6,[.07,.22+R()*.2,.08])}],
 lamp:[1,1,0,k=>{k.c(0,0,0,.14,.03,5,DARK);k.c(0,0,0,.014,1.2,5,METAL);k.c(0,1.12,0,.17,.22,7,[1,.84,.55])}],
 desk:[1,1,.45,k=>{k.b(0,.42,-.15,.9,.045,.55,3,WOOD);k.legs(.88,.5,.42,DARK,5,.035);k.b(.27,.08,-.18,.3,.34,.45,6,[.25,.27,.3]);
   k.b(-.1,.465,-.3,.14,.015,.1,5,DARK);k.b(-.1,.47,-.31,.03,.13,.02,5,DARK);k.b(-.1,.57,-.3,.46,.28,.025,5,DARK);k.b(-.1,.59,-.285,.42,.24,.006,7,[.15,.35,.6]);
   k.b(-.1,.465,-.04,.32,.015,.11,6,DARK);k.c(.28,.465,-.1,.035,.09,6,pick(PALETTE));k.b(.25,.465,-.27,.2,.02,.15,6,WHITE);
   k.c(0,0,.25,.16,.04,5,DARK);k.c(0,0,.25,.025,.28,5,DARK);k.b(0,.27,.25,.32,.06,.3,9,DARK);k.b(0,.33,.4,.3,.36,.05,9,DARK)}],
 cabinet:[1,1,.9,k=>{k.b(0,0,-.22,.6,1,.5,5,[.4,.43,.46]);for(let i=0;i<3;i++){k.b(0,.05+i*.32,.035,.54,.28,.012,5,[.48,.51,.54]);k.b(0,.22+i*.32,.05,.16,.025,.025,5,DARK)}}],
 cooler:[1,1,.9,k=>{k.b(0,0,-.2,.34,.75,.34,6,WHITE);k.c(0,.75,-.2,.15,.38,5,[.25,.55,.85]);k.b(0,.5,-.02,.05,.05,.05,5,BLUE)}],
 conference:[3,2,.45,k=>{k.b(0,.42,0,2.2,.06,.8,3,DARKW);for(const x of[-.8,.8])k.b(x,0,0,.14,.42,.45,5,DARK);for(const x of[-.75,-.25,.25,.75]){chair(k,x,-.6,1,DARK);chair(k,x,.6,-1,DARK);k.b(x,.48,x>0?.18:-.18,.18,.01,.24,6,WHITE)}}],
 teller:[1,1,.75,k=>{k.b(0,0,0,1,.72,.42,3,DARKW);k.b(0,.12,.215,.72,.45,.012,3,WOOD);k.b(0,.72,0,1,.06,.56,10,[.5,.46,.4]);k.b(0,.78,0,.82,.55,.025,5,[.5,.66,.72]);k.b(0,.84,0,.7,.4,.03,5,[.66,.8,.85]);for(const x of[-.47,.47])k.c(x,.78,0,.025,.6,5,GOLD);k.b(.2,.785,.18,.18,.012,.1,6,WHITE)}],
 post:[1,1,0,k=>{for(const x of[-.35,.35]){k.c(x,0,0,.11,.03,5,GOLD);k.c(x,0,0,.022,.6,5,GOLD);k.s(x,.62,0,.04,.04,.04,5,GOLD)}k.c(0,.2,0,.022,.7,9,RED,0,Math.PI/2)}],
 atm:[1,1,1.2,k=>{k.b(0,0,-.24,.6,1.35,.45,5,[.14,.25,.5]);k.b(0,.82,-.008,.42,.3,.012,7,[.2,.55,.75]);k.b(0,.6,.03,.42,.06,.14,5,METAL);k.b(0,.45,-.005,.25,.02,.015,6,DARK);k.b(0,1.18,-.005,.48,.1,.012,7,[.9,.9,.95])}],
 safe:[1,1,1,k=>{k.b(0,0,-.16,.82,1.05,.64,5,[.22,.24,.27]);k.b(0,.07,.17,.68,.9,.03,5,METAL);k.c(0,.45,.2,.16,.04,5,[.3,.32,.35],Math.PI/2);for(let a=0;a<3;a++)k.b(0,.512,.24,.36,.03,.03,5,GOLD,0,a*1.047)}],
 gold:[1,1,.45,k=>{k.b(0,0,0,.78,.08,.6,3,CARD);for(let row=0;row<4;row++)for(let i=row;i<6-row;i++)for(const z of[-.13,.13])k.b(-.3+i*.12,.08+row*.08,z,.105,.07,.23,5,GOLD)}],
 deposit:[1,1,1.4,k=>{k.b(0,0,-.3,1,1.6,.36,5,[.42,.45,.48]);for(let i=0;i<5;i++)for(let j=0;j<9;j++){k.b(-.39+i*.195,.08+j*.165,-.11,.18,.15,.015,5,METAL);k.s(-.39+i*.195,.155+j*.165,-.095,.018,.018,.012,5,GOLD)}}],
 bench:[2,1,.35,k=>{k.b(0,.28,-.05,1.5,.08,.42,9,DARKW);k.b(0,.36,-.27,1.5,.36,.07,3,WOOD);for(const x of[-.65,.65])k.b(x,0,-.08,.07,.28,.38,5,DARK)}],
 shelf:[1,1,1.25,k=>{k.b(0,0,0,.98,.09,.66,5,DARK);k.b(0,0,0,.98,1.3,.05,5,METAL);for(const y of[.09,.48,.87]){if(y>.1)k.b(0,y-.03,0,.98,.03,.66,5,METAL);
   for(const z of[-.2,.2]){const c=pick(PALETTE),round=R()<.35;for(let x=-.4;x<.42;x+=.16){if(R()<.1)continue;if(round){k.c(x,y,z,.065,.22,6,c);k.c(x,y+.07,z,.067,.08,6,WHITE)}else{const h=.2+R()*.1;k.b(x,y,z,.135,h,.19,6,c);k.b(x,y+h*.35,z+Math.sign(z)*.097,.1,h*.25,.004,6,WHITE)}}}}}],
 checkout:[1,2,.55,k=>{k.b(-.08,0,0,.55,.48,1.7,5,[.45,.47,.5]);k.b(-.08,.48,-.2,.46,.02,1.2,6,DARK);k.b(-.08,.48,.62,.55,.04,.42,5,METAL);k.b(.02,.52,.55,.22,.18,.2,6,DARK);k.b(.02,.7,.55,.26,.18,.04,7,[.2,.7,.4]);k.c(-.3,.48,.75,.02,.65,5,METAL);k.b(-.3,1.1,.75,.16,.18,.16,7,[1,.85,.2]);for(let i=0;i<4;i++)k.b(-.15+R()*.2,.5,-.6+i*.22,.13,.1+R()*.1,.13,6,pick(PALETTE))}],
 freezer:[1,1,.55,k=>{k.b(0,0,0,.96,.45,.7,5,WHITE);k.b(0,.45,0,.9,.05,.62,5,[.45,.7,.85]);for(let i=0;i<10;i++)k.b(-.34+(i%5)*.17,.5,(i<5?-.14:.14),.13,.05,.2,6,pick(PALETTE))}],
 produce:[1,1,.5,k=>{k.b(0,0,0,.8,.32,.65,3,WOOD);k.b(0,.32,0,.9,.1,.75,3,CARD);const c=pick([RED,[.95,.45,.03],[.4,.6,.08],[.9,.75,.08]]);for(let i=0;i<34;i++){const x=(R()-.5)*.75,z=(R()-.5)*.6;k.s(x,.45+R()*.04+(.2-x*x-z*z)*.3,z,.065,.065,.065,6,c)}}],
 cart:[1,1,.4,k=>{for(const x of[-.2,.2])for(const z of[-.28,.28]){k.c(x,.03,z,.045,.035,6,DARK,0,Math.PI/2);k.c(x,.06,z,.012,.22,5,METAL)}k.b(0,.28,0,.46,.03,.64,5,METAL);for(const y of[.4,.52,.64])for(const x of[-.23,.23])k.b(x,y,0,.015,.015,.66,5,METAL);for(const x of[-.23,.23])for(let z=-.32;z<.33;z+=.11)k.b(x,.3,z,.012,.36,.012,5,METAL);for(const z of[-.32,.32])for(const y of[.45,.64])k.b(0,y,z,.46,.015,.015,5,METAL);k.c(0,.45,-.42,.018,.52,6,RED,0,Math.PI/2)}],
 crate:[1,1,.65,k=>{const s=.62+R()*.14;k.b(0,0,0,s,s,s,3,CARD);for(const x of[-1,1])for(const z of[-1,1])k.b(x*s/2,0,z*s/2,.07,s+.02,.07,3,DARKW);for(const y of[.02,s-.08]){for(const z of[-1,1])k.b(0,y,z*s/2,s,.07,.03,3,WOOD);for(const x of[-1,1])k.b(x*s/2,y,0,.03,.07,s,3,WOOD)}if(R()<.4)k.b(.05,s,0,.34,.3,.34,6,CARD)}],
 barrel:[1,1,.65,k=>{const c=pick([RED,BLUE,[.65,.45,.03]]);k.c(0,0,0,.27,.68,5,c);for(const y of[.02,.22,.44,.65])k.c(0,y,0,.285,.025,5,c.map(v=>v*.6));k.c(.08,.68,.08,.05,.02,5,DARK)}],
 rack:[2,1,1.6,k=>{for(const x of[-.94,0,.94])for(const z of[-.3,.3])k.b(x,0,z,.06,1.75,.06,5,BLUE);for(const y of[.08,.66,1.24]){for(const z of[-.3,.3])k.b(0,y,z,1.94,.06,.05,5,[.85,.4,.03]);k.b(0,y+.05,0,1.88,.03,.62,3,WOOD);for(const x of[-.67,-.23,.23,.67])if(R()<.8){const h=.22+R()*.22;k.b(x,y+.08,0,.38,h,.5,6,CARD);k.b(x,y+.08,.252,.06,h,.004,6,[.75,.65,.45])}}}],
 forklift:[1,2,.8,k=>{const Y=[.9,.6,.02];k.b(0,.16,-.3,.66,.36,.9,5,Y);k.b(0,.52,-.62,.66,.2,.28,5,Y);for(const x of[-.34,.34])for(const z of[-.6,.05]){k.c(x,.06,z,.16,.14,6,DARK,0,Math.PI/2);k.c(x*1.22,.1,z,.07,.06,5,METAL,0,Math.PI/2)}k.b(0,.52,-.3,.3,.12,.25,9,DARK);for(const x of[-.3,.3])for(const z of[-.6,.02])k.b(x,.52,z,.04,.7,.04,5,DARK);k.b(0,1.22,-.29,.7,.04,.7,5,DARK);for(const x of[-.22,.22]){k.b(x,.05,.24,.06,1.4,.07,5,METAL);k.b(x,.07,.6,.09,.035,.68,5,METAL)}k.b(0,.11,.6,.6,.08,.55,3,CARD);k.b(0,.19,.6,.5,.36,.45,6,CARD)}],
 hbed:[1,2,.5,k=>{for(const x of[-.32,.32])for(const z of[-.75,.75]){k.c(x,.0,z,.05,.05,6,DARK,0,Math.PI/2);k.c(x,.05,z,.022,.25,5,METAL)}k.b(0,.3,0,.74,.07,1.72,5,METAL);k.b(0,.37,0,.68,.12,1.66,9,WHITE);k.b(0,.47,.22,.71,.05,1.15,9,[.25,.6,.62]);k.b(0,.49,-.6,.5,.09,.28,9,WHITE);for(const z of[-.86,.86])k.b(0,.3,z,.74,.45,.045,5,METAL);for(const x of[-.37,.37])k.b(x,.58,-.2,.025,.03,.8,5,METAL)}],
 iv:[1,1,0,k=>{k.c(0,0,0,.15,.025,5,METAL);k.c(0,0,0,.012,1.25,5,METAL);k.b(0,1.23,0,.26,.015,.015,5,METAL);k.b(.1,1.02,0,.11,.2,.04,5,[.6,.85,.9]);k.b(.1,.45,0,.008,.57,.008,5,[.6,.85,.9])}],
 curtain:[1,1,1.3,k=>{for(const x of[-.46,.46]){k.c(x,0,0,.018,1.45,5,METAL);k.b(x,0,0,.04,.03,.4,5,METAL)}k.b(0,1.43,0,.94,.025,.025,5,METAL);for(let i=0;i<9;i++)k.c(-.4+i*.1,.22,i%2*.04,.055,1.2,9,[.3,.62,.6])}],
 medcab:[1,1,1.3,k=>{k.b(0,0,-.27,.82,1.4,.42,5,WHITE);k.b(0,.62,-.05,.72,.7,.012,5,[.5,.7,.78]);for(const y of[.72,.98])for(let x=-.27;x<.3;x+=.14)k.c(x,y,-.04,.04,.13,5,pick(PALETTE));k.b(0,.25,-.05,.07,.24,.012,6,RED);k.b(0,.335,-.048,.24,.07,.012,6,RED)}],
 optable:[1,2,.55,k=>{k.b(0,0,0,.4,.06,.7,5,METAL);k.c(0,.06,0,.09,.4,5,METAL);k.b(0,.46,0,.6,.07,1.6,5,METAL);k.b(0,.53,0,.55,.07,1.55,9,[.12,.45,.4]);k.c(.42,0,-.5,.015,1.4,5,METAL);k.b(.2,1.4,-.5,.45,.025,.025,5,METAL);k.s(0,1.38,-.5,.22,.08,.22,5,WHITE);k.c(0,1.29,-.5,.16,.015,7,[1,.98,.9])}],
 monitor:[1,1,1,k=>{k.b(0,0,-.2,.6,.5,.45,6,WHITE);k.b(0,.55,-.2,.42,.32,.2,6,[.75,.77,.8]);k.b(0,.58,-.095,.35,.25,.006,7,[.02,.16,.09]);for(let i=0;i<9;i++)k.b(-.14+i*.035,.68+(i===4?.05:i===5?-.04:0),-.089,.03,.012,.004,7,[.2,1,.45]);k.b(0,.5,-.2,.05,.05,.05,5,METAL)}],
 sdesk:[1,1,.4,k=>{k.b(0,.36,-.05,.62,.04,.44,3,[.62,.45,.22]);k.legs(.6,.42,.36,METAL,5,.03);chair(k,0,.3,-1,[.18,.3,.55]);k.b(-.06,.4,-.06,.2,.02,.26,6,WHITE);k.b(.18,.4,-.05,.018,.012,.18,6,[.9,.7,.05])}],
 board:[3,1,0,k=>{k.b(0,.55,-.46,2.5,.95,.04,3,WOOD);k.b(0,.6,-.438,2.38,.85,.008,6,[.04,.17,.11]);for(let i=0;i<14;i++)k.b(-.9+R()*1.8,.75+R()*.55,-.43,.08+R()*.3,.016,.004,6,[.82,.86,.82]);k.b(0,.55,-.4,1.8,.03,.09,3,WOOD)}],
 lockers:[1,1,1.5,k=>{const c=[.12,.3,.5];for(const x of[-.33,0,.33]){k.b(x,0,-.3,.31,1.6,.36,5,c);for(let i=0;i<4;i++)k.b(x,1.25+i*.05,-.115,.18,.015,.008,6,DARK);k.b(x+.1,.8,-.11,.025,.09,.025,5,METAL)}}],
 server:[1,1,1.6,k=>{k.b(0,0,-.1,.7,1.7,.72,5,[.08,.09,.11]);for(let j=0;j<14;j++){k.b(0,.1+j*.11,.265,.6,.085,.012,5,[.17,.18,.2]);for(let i=0;i<5;i++)if(R()<.7)k.b(-.22+i*.055,.135+j*.11,.275,.02,.018,.004,7,pick([[.1,1,.3],[.1,1,.3],[1,.6,.05],[.2,.55,1]]))}}],
 console:[2,1,.65,k=>{k.b(0,0,-.2,1.7,.55,.5,5,[.3,.33,.37]);k.b(0,.55,-.12,1.7,.05,.6,5,[.18,.2,.23]);for(const x of[-.56,0,.56]){k.b(x,.6,-.34,.5,.36,.04,5,DARK);k.b(x,.63,-.315,.45,.3,.006,7,pick([[.03,.3,.4],[.05,.35,.12],[.12,.2,.5]]))}for(let i=0;i<26;i++)k.b(-.75+R()*1.5,.6,-.08+R()*.2,.04,.025,.04,7,pick(PALETTE))}],
 labbench:[2,1,.55,k=>{k.b(0,0,-.15,1.7,.5,.55,5,WHITE);k.b(0,.5,-.15,1.75,.05,.6,10,[.16,.17,.18]);for(let i=0;i<6;i++){const x=-.65+i*.26,c=pick([[.2,.8,.4],[.9,.3,.5],[.2,.5,.9],[.95,.75,.1]]);k.s(x,.62,-.2,.065,.07,.065,5,c);k.c(x,.66,-.2,.02,.12,5,[.75,.85,.9])}k.b(.7,.55,-.3,.16,.05,.22,5,DARK);k.c(.7,.6,-.34,.025,.24,5,DARK);k.c(.7,.77,-.27,.035,.17,5,METAL,.6)}]
};
// room kinds per theme. w: against walls, c: free standing, r: rows filling the room
const ROOMS=[
 [{w:['labbench','labbench','cabinet','server'],c:['barrel','crate']},{w:['server','server','server','console','server'],c:['server']},{w:['console','console','cabinet','cooler'],c:['desk','table']},{w:['barrel','crate','crate','barrel','cabinet'],c:['crate','barrel','crate']}],
 [{w:['bed','nightstand','wardrobe','plant','bookshelf'],c:[],rug:1},{w:['tv','sofa','bookshelf','lamp','plant','armchair'],c:['coffee','armchair'],rug:1},{w:['counter','counter','stove','counter','fridge','counter'],c:['table']},{w:['bathtub','toilet','sink','plant'],c:[],rug:1},{w:['desk','bookshelf','bookshelf','lamp','plant'],c:['armchair'],rug:1}],
 [{w:['atm','atm','bench','plant','plant','bench'],c:['teller','teller','teller','teller','post','post','post'],hall:1},{w:['deposit','deposit','deposit','deposit','safe','safe'],c:['gold','gold','gold']},{w:['desk','cabinet','plant','bookshelf','cabinet'],c:['desk'],rug:1},{w:['cabinet','plant','cooler'],c:['conference'],rug:1}],
 [{w:['freezer','freezer','freezer','produce','produce','cart','cart'],c:['checkout','checkout','checkout'],r:'shelf',hall:1},{w:['rack','crate','crate','rack'],c:['crate','crate']},{w:['shelf','shelf','shelf','freezer'],c:['produce','produce']},{w:['desk','cabinet','cooler','plant'],c:['table']}],
 [{w:['cabinet','plant','cooler','cabinet','bookshelf'],c:[],r:'desk'},{w:['cabinet','plant','bookshelf'],c:['conference'],rug:1},{w:['counter','counter','fridge','cooler','sofa'],c:['table']},{w:['server','server','server','cabinet','cabinet'],c:[]}],
 [{w:['hbed','iv','curtain','hbed','monitor','hbed','iv','curtain'],c:[]},{w:['medcab','medcab','medcab','medcab','cabinet'],c:['counter']},{w:['monitor','medcab','monitor','sink','iv'],c:['optable']},{w:['bench','bench','plant','cooler'],c:['desk','coffee']}],
 [{w:['board','bookshelf','cabinet','plant'],c:['desk'],r:'sdesk'},{w:['bookshelf','bookshelf','bookshelf','bookshelf','bookshelf'],c:['table','table'],rug:1},{w:['lockers','lockers','lockers','lockers','lockers','bench'],c:['bench']},{w:['counter','counter','fridge','stove'],c:['table','table','table']}],
 [{w:['rack','rack','rack','crate','barrel','forklift'],c:['forklift','crate','barrel','rack','rack','rack','rack'],hall:1},{w:['rack','rack','crate','crate'],c:['crate','barrel']},{w:['barrel','barrel','barrel','crate','crate'],c:['barrel','crate']},{w:['desk','cabinet','lockers','cooler'],c:['table']}]];
let placed=[],rugs=[];
// reach: how many places a guard or player can walk to
let reach=0;
const startNode=()=>(startPos[0]|0)+(startPos[1]|0)*MW;
function furnish(){
  placed=[];rugs=[];reach=flood(startNode()).size;
  const kinds=ROOMS[L.theme];let cycle=shuffle(kinds.map((_,i)=>i).filter(i=>!kinds[i].hall)),n=0;
  const biggest=rooms.filter(r=>r.k===0).sort((a,b)=>b.tiles.length-a.tiles.length)[0];
  for(const room of rooms){
    const kind=room===biggest&&kinds[0].hall?kinds[0]:kinds[cycle[n++%cycle.length]],k=room.k,g=grid[k];
    const inRoom=new Set(room.tiles.map(([x,y])=>x+y*MW));
    // keep doorways, stairs and the start clear
    const clear=(x,y)=>{if(!inRoom.has(x+y*MW)||g[y][x].prop||g[y][x].used||g[y][x].stairHall)return false;
      if(k===0&&Math.hypot(x+.5-startPos[0],y+.5-startPos[1])<1.6)return false;
      return DIRS.every(([dx,dy])=>{const c=g[y+dy][x+dx];return!c.arch&&c.t!=='S'&&c.t!=='H'})};
    const place=(name,x,y,r)=>{const[w,d,h]=PROPS[name],[fx,fy]=DIRS[r],sx=-fy,sy=fx; // s: along the width
      const tiles=[];for(let i=0;i<w;i++)for(let j=0;j<d;j++){const a=x+sx*i+fx*j,b=y+sy*i+fy*j;if(!clear(a,b))return false;tiles.push([a,b])}
      if(h){for(const[a,b]of tiles)g[b][a].prop=h;const now=flood(startNode()).size;
        if(now!==reach-tiles.length){for(const[a,b]of tiles)delete g[b][a].prop;return false}reach=now}
      else for(const[a,b]of tiles)g[b][a].used=true;
      placed.push({name,x:x+.5+(sx*(w-1)+fx*(d-1))/2,y:y+.5+(sy*(w-1)+fy*(d-1))/2,k,r,sd:R()*1e9|0});return true};

    const xs=room.tiles.map(t=>t[0]),ys=room.tiles.map(t=>t[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys);
    if(kind.rug&&!room.hall&&x1-x0>2&&y1-y0>2)rugs.push({x:(x0+x1+1)/2,y:(y0+y1+1)/2,k,w:Math.min(3,x1-x0-1),d:Math.min(2.4,y1-y0-1),c:pick(PALETTE).map(v=>v*.6)});
    if(kind.r){const counters=kind.hall?y1-3:y1; // market: leave the front clear for checkouts
      for(let y=y0+2;y<counters;y+=3)for(let x=x0+2;x<=x1-2;x++){if((x-x0)%7===0)continue;place(kind.r,x,y,0)}}
    const spots=[];for(const[x,y]of room.tiles)for(let r=0;r<4;r++){const[fx,fy]=DIRS[r],c=g[y-fy][x-fx];if(c.t==='#')spots.push([x,y,r])}
    const order=shuffle(spots),max=Math.max(2,room.tiles.length/(kind.hall?7:4.5));let count=0;
    for(let i=0;count<max&&i<kind.w.length*(kind.hall?3:1);i++){const name=kind.w[i%kind.w.length];
      for(const[x,y,r]of order)if(place(name,x,y,r)){count++;break}}
    const inner=shuffle(room.tiles.filter(([x,y])=>x>x0&&x<x1&&y>y0&&y<y1));
    const row=(x1-x0>y1-y0)?0:1;
    for(const name of kind.c)for(const[x,y]of inner)if(place(name,x,y,kind.hall?0:row))break;
    for(const[x,y,r]of order.slice(0,40))if(R()<.07&&g[y-DIRS[r][1]][x-DIRS[r][0]].t==='#')placed.push({name:'art',x:x+.5,y:y+.5,k,r,sd:R()*1e9|0});
  }
  return placed.length>12}
PROPS.art=[1,1,0,k=>{const kind=R();if(kind<.2){k.c(0,1.45,-.49,.2,.03,5,DARK,Math.PI/2);k.c(0,1.45,-.47,.17,.01,6,WHITE,Math.PI/2);k.b(0,1.45,-.458,.015,.12,.004,6,DARK);k.b(.04,1.445,-.458,.09,.015,.004,6,DARK)}
  else{const w=.45+R()*.4,h=.35+R()*.25;k.b(0,1.05,-.485,w,h,.025,3,DARKW);k.b(0,1.09,-.47,w-.08,h-.08,.006,6,pick(PALETTE));for(let i=0;i<4;i++)k.s((R()-.5)*(w-.25),1.05+h*(.25+R()*.5),-.468,.05+R()*.07,.03+R()*.06,.005,6,pick(PALETTE))}}];
/* ---------- game state ---------- */
const shuffleWith=(r,a)=>a.map(v=>[r(),v]).sort((p,q)=>p[0]-q[0]).map(p=>p[1]);
let camZ=0,W,H,pl,es,tracers=[],mode='menu',scoped=false,fov=1.2,firing=false,cool=0,flash=0,hurt=0,marker=0,bob=0,next=1,nextSeed=(Math.random()*1e9)|0,VP=I;
const keys={};
let rec=0,kick=0,shells=[],marks=[],stepAt=0;
let xr=null,gunAim=null; // set by VR mode
let quality=1,slow=0;
function resize(){const s=quality*Math.min(devicePixelRatio||1,1.5,1280/Math.max(innerWidth,innerHeight));W=cv.width=glc.width=Math.round(innerWidth*s);H=cv.height=glc.height=Math.round(innerHeight*s)}
addEventListener('resize',resize);resize();
function reset(n,sd){
  generate(n,sd);const R=rng(sd+7);
  const[px,py]=startPos;let a=0,far=0;
  for(let i=0;i<16;i++){const t=i*Math.PI/8;let l=0;while(l<8&&!solidAt(px+Math.cos(t)*l,py+Math.sin(t)*l,EYE))l+=.2;if(l>far){far=l;a=t}}
  pl={x:px,y:py,z:0,a,p:0,hp:100};camZ=0;
  // five guards in five different rooms, out of sight of the start
  const spots=[];
  for(const room of shuffleWith(R,rooms)){if(spots.length===5)break;
    const free=shuffleWith(R,room.tiles).find(([x,y])=>!grid[room.k][y][x].prop&&!grid[room.k][y][x].stairHall&&(room.k>0||Math.hypot(x+.5-px,y+.5-py)>7)&&!los(px,py,EYE,x+.5,y+.5,room.k*FH+.9));
    if(free)spots.push([free[0]+.5,free[1]+.5,room.k*FH])}
  while(spots.length<5){const p=randomFloor();if(p[2]>0||Math.hypot(p[0]-px,p[1]-py)>7)spots.push(p)}
  es=spots.map(([x,y,z])=>({x,y,z,a:R()*6.28,hp:L.hp,path:[],see:0,shot:0,flash:0,hit:0,last:null,walk:0,dead:0}));
  tracers=[];shells=[];marks=[];rec=kick=0;scoped=false;firing=false;cool=hurt=marker=flash=0;$('scope').classList.remove('on');
}
let AC;
function beep(freq,dur,vol){if(!AC)return;const t=AC.currentTime,n=AC.sampleRate*dur|0,b=AC.createBuffer(1,n,AC.sampleRate),d=b.getChannelData(0);
  for(let i=0;i<n;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3);
  const s=AC.createBufferSource(),f=AC.createBiquadFilter(),v=AC.createGain();s.buffer=b;f.type='lowpass';f.frequency.value=freq*5;v.gain.value=vol*2.5;s.connect(f).connect(v).connect(AC.destination);s.start(t)}
const angDiff=(a,b)=>Math.atan2(Math.sin(a-b),Math.cos(a-b));
function shoot(){
  cool=.2;flash=.075;rec=1;beep(320,.22,.14);beep(70,.25,.2);
  shells.push({t:0,v:.5+Math.random()*.3,s:Math.random()*9});
  const sp=scoped?.004:gunAim?.01:.022;
  const from=gunAim?gunAim.o:[pl.x,pl.z+EYE,pl.y],ox=from[0],oy=from[2],ez=from[1],
    a=(gunAim?Math.atan2(gunAim.d[2],gunAim.d[0]):pl.a)+(Math.random()-.5)*sp,
    slope=(gunAim?gunAim.d[1]/(Math.hypot(gunAim.d[0],gunAim.d[2])||1e-3):Math.tan(pl.p+kick))+(Math.random()-.5)*sp;
  if(gunAim&&!los(pl.x,pl.y,pl.z+.7,ox,oy,ez))return; // the gun is poking through a wall
  let best=null,bd=99;
  for(const e of es){if(e.hp<=0)continue;
    const dx=e.x-ox,dy=e.y-oy,along=dx*Math.cos(a)+dy*Math.sin(a),off=Math.abs(dy*Math.cos(a)-dx*Math.sin(a));
    if(along<=0||off>.27||along>=bd)continue;
    const z=ez+slope*along,pad=gunAim?.06:scoped?.08:.3; // a little vertical aim help for touch screens
    if(z<e.z-pad||z>e.z+1.05+pad)continue;
    const tz=Math.min(e.z+.95,Math.max(e.z+.15,z));
    if(los(ox,oy,ez,e.x,e.y,tz)){best=e;bd=along}}
  if(!best){ // leave a bullet hole where the shot lands
    const cx=Math.cos(a),cy=Math.sin(a);for(let t=.2;t<30;t+=.03){const x=ox+cx*t,y=oy+cy*t,z=ez+slope*t;
      if(solidAt(x,y,z)){marks.push({x:x-cx*.025,y:y-cy*.025,z:z-slope*.025,t:0});if(marks.length>40)marks.shift();break}}}
  kick=gunAim?0:Math.min(.07,kick+(scoped?.012:.024));
  if(best){best.hp--;best.hit=.12;marker=.2;beep(900,.07,.08);
    if(best.hp<=0){best.dead=.001;beep(120,.4,.15)}
    else{best.a=Math.atan2(pl.y-best.y,pl.x-best.x);best.last=[pl.x,pl.y,pl.z];best.path=[]}
    if(es.every(e=>e.hp<=0)){const n=level+1;nextSeed=(Math.random()*1e9)|0;const D=difficulty(n,nextSeed);
      end('Level '+level+' cleared!',`Level ${n} is ${D.name.replace('The','the')}, with a brand new layout. Guards: ${D.hp} hits each, ${Math.round(D.hit*100)}% accuracy, ${D.rate.toFixed(2)}x fire rate.`,'LEVEL '+n,n)}}
}
function end(t,m,label,n){mode='menu';firing=false;next=n;$('title').textContent=t;$('msg').textContent=m;$('play').textContent=label;$('menu').hidden=false}
function useDoor(){
  if(mode!=='play')return;let best=null,bd=1.8;const k=layerOf(pl.z);
  for(let y=0;y<MH;y++)for(let x=0;x<MW;x++)if(grid[k][y][x].t==='D'){const dx=x+.5-pl.x,dy=y+.5-pl.y,d=Math.hypot(dx,dy);
    if(d<bd&&(d<.7||Math.abs(angDiff(Math.atan2(dy,dx),pl.a))<1.1)){bd=d;best=[x,y]}}
  if(!best)return;const[x,y]=best,id=key(x,y,k);
  if(open[id]&&[pl,...es.filter(e=>e.hp>0)].some(o=>layerOf(o.z)===k&&Math.abs(o.x-x-.5)<.72&&Math.abs(o.y-y-.5)<.72))return;
  open[id]=!open[id];beep(90,.3,.1);
}
function move(o,dx,dy,r){
  const free=(x,y)=>{const s=support(x,y,o.z);if(!s||Math.abs(s.h-o.z)>.26)return null;
    for(const[i,j]of[[-r,-r],[r,-r],[-r,r],[r,r]]){const t=support(x+i,y+j,s.h);if(!t||Math.abs(t.h-s.h)>.3)return null}return s};
  let ok=false;
  for(const[mx,my]of[[dx,0],[0,dy]]){const s=free(o.x+mx,o.y+my);if(s){o.x+=mx;o.y+=my;o.z=s.h;ok=ok||Math.abs(mx+my)>.004}
    else if(mx||my){ // slide toward the middle of a staircase or doorway so you don't snag on its edge
      const c=support(o.x+mx*6,o.y+my*6,o.z),cur=support(o.x,o.y,o.z);
      if((c&&(c.c.t==='S'||c.c.arch))||(cur&&cur.c.t==='S')){const want=mx?Math.floor(o.y)+.5-o.y:Math.floor(o.x)+.5-o.x,n=Math.sign(want)*Math.min(Math.abs(want),Math.abs(mx+my));
        const q=free(o.x+(mx?0:n),o.y+(mx?n:0));if(q){o.x+=mx?0:n;o.y+=mx?n:0;o.z=q.h}}}}
}
function enemy(e,dt){
  e.hit-=dt;e.flash-=dt;
  if(e.hp<=0){e.dead+=dt;return}
    const dx=pl.x-e.x,dy=pl.y-e.y,d=Math.hypot(dx,dy),to=Math.atan2(dy,dx);
  if(d<15&&Math.abs(angDiff(to,e.a))<1&&(los(e.x,e.y,e.z+.9,pl.x,pl.y,pl.z+.8)||los(e.x,e.y,e.z+.9,pl.x,pl.y,pl.z+.5))){
    e.a=to;e.path=[];e.last=[pl.x,pl.y,pl.z];
    if(!e.see)e.shot=.7/L.rate;
    e.see=1;e.shot-=dt;
    if(e.shot<=0){
      e.shot=(.7+Math.random()*.7)/L.rate;e.flash=.08;beep(200,.2,Math.min(.12,.5/d));
      const hit=Math.random()<L.hit,m=hit?0:(Math.random()<.5?-1:1)*(.25+Math.random()*.5);
      tracers.push({a:[e.x+Math.cos(e.a)*.45,e.z+.68,e.y+Math.sin(e.a)*.45],b:[pl.x-Math.sin(to)*m,pl.z+.65+(hit?0:Math.random()*.4-.2),pl.y+Math.cos(to)*m],t:.09});
      if(hit){pl.hp-=8;hurt=.45;if(pl.hp<=0){pl.hp=0;nextSeed=seed;end('You got taken out',`Try level ${level} again.`,'TRY AGAIN',level)}}
    }
    return;
  }
  e.see=0;
  if(!e.path.length){R=Math.random;const goal=e.last||randomFloor();e.last=null;e.path=path(e.x,e.y,e.z,goal[0],goal[1],goal[2])}
  if(e.path.length){
    const[tx,ty]=e.path[0],vx=tx-e.x,vy=ty-e.y,l=Math.hypot(vx,vy),step=L.speed*dt;
    const tk=layerOf(e.path[0][2]);
    if(cell(tx,ty,tk).t==='D'&&!open[key(tx,ty,tk)]){open[key(tx,ty,tk)]=true;e.a=Math.atan2(vy,vx);beep(90,.3,Math.min(.1,.4/d));return}
    if(l<=step){e.x=tx;e.y=ty;e.path.shift()}else{e.x+=vx/l*step;e.y+=vy/l*step}
    const sup=support(e.x,e.y,e.z,true);if(sup)e.z=sup.h;
    if(l>.01)e.a+=angDiff(Math.atan2(vy,vx),e.a)*Math.min(1,dt*8);
    e.walk+=dt*L.speed*5.5;
  }
}
let stick=null,look=null;
function update(dt){
  let f=(keys.KeyW?1:0)-(keys.KeyS?1:0),s=(keys.KeyD?1:0)-(keys.KeyA?1:0);
  if(stick){f-=stick.dy;s+=stick.dx}
  turn(((keys.ArrowRight?1:0)-(keys.ArrowLeft?1:0))*dt*360,((keys.ArrowDown?1:0)-(keys.ArrowUp?1:0))*dt*240);
  const l=Math.hypot(f,s);if(l>1){f/=l;s/=l}
  const sp=(scoped?1.4:2.7)*dt,c=Math.cos(pl.a),n=Math.sin(pl.a);
  move(pl,(c*f-n*s)*sp,(n*f+c*s)*sp,.2);
  camZ+=(pl.z-camZ)*Math.min(1,dt*14);
  if(l>.1){bob+=dt*9;if((stepAt+=dt*9)>3.14){stepAt=0;beep(55,.09,.05)}}
  rec*=Math.exp(-dt*13);kick*=Math.exp(-dt*6);
  shells=shells.filter(o=>(o.t+=dt)<.5);for(const m of marks)m.t+=dt;
  cool-=dt;flash-=dt;hurt-=dt;marker-=dt;
  if((firing||keys.Space)&&cool<=0)shoot();
  for(const e of es)if(mode==='play')enemy(e,dt);
  tracers=tracers.filter(t=>(t.t-=dt)>0);
}

/* ---------- rendering ---------- */
function guard(e){
  const fall=e.hp>0?0:Math.min(1,e.dead/.45),sw=e.see||e.hp<=0?0:Math.sin(e.walk)*.55;
  let B=mul(Tm(e.x,e.z+fall*.1,e.y),Ry(Math.PI/2-e.a)); // local +z is forward
  if(fall)B=mul(B,Rx(-fall*fall*1.55));
  gl.uniform1f(U.uHit,e.hit>0?.35:0);
  const uni=THEMES[L.theme].uni,dark=[.06,.06,.07],skin=[.7,.47,.34],vest=[.09,.1,.09];
  for(const s of[-1,1]){
    const hip=mul(mul(B,Tm(s*.085,.48,0)),Rx(s*sw));
    part(hip,LIMB,0,-.13,0,.08,.27,.085,uni);
    const knee=mul(mul(hip,Tm(0,-.25,0)),Rx(Math.max(0,-s*sw)*.9));
    part(knee,LIMB,0,-.11,0,.062,.25,.066,uni);part(knee,SPHERE,0,-.215,.035,.065,.045,.11,dark);part(knee,SPHERE,0,.01,.035,.055,.06,.045,dark);
    // arms reach forward to hold the rifle
    const sh=mul(mul(B,Tm(s*.19,.8,0)),Rx(-.55));
    part(sh,SPHERE,0,0,0,.075,.075,.075,uni);part(sh,LIMB,0,-.1,0,.055,.22,.055,uni);
    const el=mul(mul(sh,Tm(0,-.2,0)),mul(Rz(-s*.6),Rx(-1.05)));
    part(el,LIMB,0,-.09,0,.045,.2,.045,uni);part(el,SPHERE,0,-.19,0,.042,.05,.042,dark);
  }
  part(B,SPHERE,0,.5,0,.13,.09,.1,uni);part(B,LIMB,0,.66,0,.16,.36,.11,uni);
  part(B,CYL,0,.69,0,.165,.2,.125,vest);part(B,CUBE,-.07,.63,.12,.08,.09,.045,vest);part(B,CUBE,.07,.63,.12,.08,.09,.045,vest);
  part(B,CYL,0,.52,0,.14,.045,.11,dark);part(B,CYL,0,.86,0,.052,.09,.052,skin);
  part(B,SPHERE,0,.95,0,.088,.105,.092,skin);part(B,SPHERE,0,.992,-.006,.106,.088,.112,uni,6);
  part(B,SPHERE,0,.955,.066,.078,.032,.036,[.02,.02,.03],5);part(B,SPHERE,0,.905,.045,.065,.048,.055,dark);
  part(B,CUBE,0,.68,.27,.06,.09,.28,[.3,.31,.34],5);part(B,CYL,0,.695,.49,.022,.22,.022,[.24,.25,.28],5,1.5708);part(B,CUBE,0,.61,.27,.04,.11,.055,dark,5,.2);
  if(e.flash>0&&e.hp>0){part(B,SPHERE,0,.695,.6,.06,.06,.09,[1,.85,.35],7)}
  gl.uniform1f(U.uHit,0);
}
function viewmodel(B,inVR){
  const metal=[.12,.13,.15],dark=[.05,.05,.06],skin=[.68,.45,.33],sleeve=[.13,.16,.12];
  part(B,CUBE,0,0,0,.055,.07,.25,metal,5);part(B,CYL,0,.032,0,.024,.25,.024,metal,5,1.5708);
  part(B,CYL,0,.018,-.21,.015,.18,.015,dark,5,1.5708);part(B,CYL,0,.018,-.3,.022,.05,.022,metal,5,1.5708);
  part(B,CUBE,0,-.012,-.15,.046,.042,.1,dark);part(B,CUBE,0,-.082,-.035,.034,.1,.055,dark,5,-.2);
  part(B,CUBE,0,-.07,.075,.04,.09,.045,dark,6,.35);
  part(B,CYL,0,.085,.01,.026,.1,.026,dark,5,1.5708);part(B,SPHERE,0,.085,-.04,.02,.02,.006,[.2,.5,.9],5);part(B,CUBE,0,.056,.01,.016,.025,.05,metal,5);
  for(let i=0;i<5;i++)for(const x of[-.029,.029])part(B,CUBE,x,.008,.055+i*.014,.003,.05,.005,dark,5);
  part(B,CUBE,.029,.012,-.02,.003,.028,.055,dark);part(B,CUBE,0,.042,-.11,.008,.018,.012,dark,5);part(B,CUBE,0,.04,.115,.028,.014,.012,dark,5);
  if(flash>0){part(B,CUBE,0,.0365,-.02,.012,.003,.22,[1,.72,.28],7);part(B,CYL,0,.1115,.01,.004,.1,.004,[1,.72,.28],7,1.5708);part(B,CYL,0,.033,-.215,.0165,.05,.0165,[1,.6,.2],7,1.5708)}
  for(const o of shells){const t=o.t;part(mul(inVR?B:Tm(.19,-.19,-.56),Tm(.03+t*o.v,.04+t*1.1-t*t*4,t*.12-.01)),CYL,0,0,0,.008,.03,.008,[.85,.62,.2],5,t*14+o.s,t*9)}
  part(B,SPHERE,.012,-.085,.08,.04,.05,.042,skin);if(!inVR)part(B,LIMB,.075,-.13,.18,.048,.26,.048,sleeve,6,2.1,.45);
  if(!inVR){part(B,SPHERE,-.022,-.045,-.15,.036,.032,.045,skin);part(B,LIMB,-.13,-.115,-.02,.04,.3,.04,sleeve,6,2,-.75)}
  if(flash>0){part(B,SPHERE,0,.018,-.37,.035,.035,.07,[1,.9,.45],7);for(const r of[0,1.05,2.1])part(B,SPHERE,0,.018,-.34,.075,.009,.02,[1,.7,.2],7,0,r)}
}
function drawScene(VP,ex,ey,ez,lite){
  gl.useProgram(prog);gl.enable(gl.DEPTH_TEST);
  gl.uniformMatrix4fv(U.uVP,false,VP);gl.uniform3f(U.uEye,ex,ey,ez);gl.uniform1f(U.uView,0);gl.uniform1f(U.uHit,0);
  const near=lampList.map(l=>[Math.hypot(l.x-ex,l.z-ez)+Math.abs(l.y-ey)*3,l]).sort((a,b)=>a[0]-b[0]).slice(0,20).map(o=>o[1]);
  gl.uniform4fv(U.uLamp,near.flatMap(l=>[l.x,l.y,l.z,l.k]));gl.uniform4fv(U.uBox,near.flatMap(l=>l.box));gl.uniform1i(U.uN,lite?Math.min(9,near.length):near.length);gl.uniform1f(U.uLite,lite?1:0);gl.uniform1f(U.uFloors,NF);gl.uniform3fv(U.uTint,THEMES[L.theme].tint);
  gl.uniform1i(U.uAO,0);gl.uniform2f(U.uSize,MW,MH);gl.bindTexture(gl.TEXTURE_2D,aoTex);
  let fx=ex+Math.cos(pl.a)*.6,fy=ez+Math.sin(pl.a)*.6,fi=flash>0?1.6:0,fz=ey;
  if(gunAim){fx=gunAim.o[0];fz=gunAim.o[1];fy=gunAim.o[2]}
  for(const e of es)if(e.flash>0&&e.hp>0){fx=e.x+Math.cos(e.a)*.55;fz=e.z+.7;fy=e.y+Math.sin(e.a)*.55;fi=1.4}
  gl.uniform3f(U.uFlash,fx,fz,fy);gl.uniform1f(U.uFlashI,fi);
  draw(world,I,-1,[1,1,1]);
  const T=THEMES[L.theme];
  for(let f=0;f<NF;f++)for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){const c=grid[f][y][x];if(c.t!=='D')continue;
    const k=key(x,y,f),a=doorAnim[k]=(doorAnim[k]||0)+((open[k]?1:0)-(doorAnim[k]||0))*.15;
    const B=mul(mul(Tm(x+.5,f*FH,y+.5),Ry(c.v?0:-Math.PI/2)),mul(mul(Tm(-.45,0,0),Ry(a*1.6)),Tm(.45,0,0)));
    const m=T.tm,col=T.trim.map(v=>Math.min(1,v*1.35+.05)),inset=col.map(v=>v*.7);
    part(B,CUBE,0,.68,0,.9,1.36,.07,col,m);for(const s of[-.042,.042]){part(B,CUBE,0,.98,s,.62,.5,.012,inset,m);part(B,CUBE,0,.36,s,.62,.5,.012,inset,m)}
    for(const s of[-.07,.07])part(B,SPHERE,.32,.66,s,.035,.035,.035,[.85,.65,.2],5)}
  for(const e of es){part(I,CYL,e.x,e.z+.004,e.y,.22,.004,.22,[.04,.04,.04]);guard(e)}
  for(const t of tracers){const d=[t.b[0]-t.a[0],t.b[1]-t.a[1],t.b[2]-t.a[2]],l=Math.hypot(...d);
    const M=mul(mul(Tm(...t.a.map((v,i)=>v+d[i]/2)),Ry(Math.atan2(d[0],d[2]))),mul(Rx(-Math.asin(d[1]/l)),Sm(.008,.008,l*.8)));draw(CUBE,M,7,[1,.85,.4])}
  for(const m of marks){part(I,SPHERE,m.x,m.z,m.y,.017,.017,.017,[.015,.012,.01],6);if(m.t<.09)part(I,SPHERE,m.x,m.z,m.y,.05,.05,.05,[1,.75,.3],7)}
  gl.useProgram(BEAM.p);gl.uniformMatrix4fv(BEAM.uVP,false,VP);gl.uniform3f(BEAM.uEye,ex,ey,ez);gl.uniform1f(BEAM.uTime,performance.now()/1000%1000);
  gl.enable(gl.BLEND);gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ZERO,gl.ONE);gl.depthMask(false);
  if(!lite){gl.bindVertexArray(beams.vao);gl.drawArrays(gl.TRIANGLES,0,beams.n)}
  gl.depthMask(true);gl.disable(gl.BLEND);gl.useProgram(prog);gl.uniform1f(U.uFlashI,flash>0?1:0);
}
function render(){
  fov+=((scoped?.4:1.2)-fov)*.3;
  const asp=W/H,vf=2*Math.atan(Math.tan(fov/2)/Math.max(asp,1.15));
  const ex=pl.x,ey=camZ+EYE+Math.sin(bob*2)*.0025,ez=pl.y;
  const V=mul(Rx(-pl.p-kick),mul(Ry(Math.PI/2+pl.a),Tm(-ex,-ey,-ez)));
  VP=mul(persp(vf,asp,.05,60),V);
  buffers();gl.bindFramebuffer(gl.FRAMEBUFFER,pfb.ms);gl.useProgram(prog);
  gl.viewport(0,0,W,H);gl.clearColor(.02,.025,.035,0);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
  drawScene(VP,ex,ey,ez,false);
  if(!scoped){gl.clear(gl.DEPTH_BUFFER_BIT);gl.uniform1f(U.uView,1);gl.uniformMatrix4fv(U.uVP,false,persp(.95/Math.max(1,asp*.7),asp,.02,5));gl.uniform3f(U.uEye,0,0,0);viewmodel(mul(Tm(.19+Math.sin(bob)*.0025,-.19-Math.abs(Math.cos(bob))*.002+rec*.012,-.56+rec*.085),mul(Ry(.06),Rx(rec*.24))),false)}
  post();
}
function project(x,y,z){const m=VP,w=m[3]*x+m[7]*y+m[11]*z+m[15];return w<.1?null:[(m[0]*x+m[4]*y+m[8]*z+m[12])/w*W/2+W/2,H/2-(m[1]*x+m[5]*y+m[9]*z+m[13])/w*H/2,w]}
function rect(c,x,y,w,h){g.fillStyle=c;g.fillRect(x,y,w,h)}
function hud(){
  g.clearRect(0,0,W,H);
  const u=Math.min(W,H)/400,cx=W/2,cy=H/2;
  let gr=g.createRadialGradient(cx,cy,Math.min(W,H)*.35,cx,cy,Math.max(W,H)*.7);gr.addColorStop(0,'#0000');gr.addColorStop(1,'#0008');g.fillStyle=gr;g.fillRect(0,0,W,H);
  for(const e of es){if(e.hp<=0||!los(pl.x,pl.y,pl.z+EYE,e.x,e.y,e.z+.95))continue;const p=project(e.x,e.z+1.22,e.y);if(!p)continue;
    const w=Math.min(70*u,110*u/p[2]);for(let i=0;i<L.hp;i++)rect(i<e.hp?'#4ade80':'#0009',p[0]-w/2+i*w/L.hp,p[1],w/L.hp-1.5,4*u);
    if(e.see){g.fillStyle='#fd3';g.font=`bold ${16*u|0}px system-ui`;g.textAlign='center';g.fillText('!',p[0],p[1]-4*u)}}
  if(scoped){const r=Math.min(W,H)*.44;
    g.fillStyle='#000f';g.beginPath();g.rect(0,0,W,H);g.arc(cx,cy,r,0,Math.PI*2,true);g.fill();
    g.strokeStyle='#111';g.lineWidth=10*u;g.beginPath();g.arc(cx,cy,r,0,7);g.stroke();
    g.strokeStyle='#e11';g.lineWidth=3*u;g.beginPath();g.moveTo(cx-r,cy);g.lineTo(cx+r,cy);g.moveTo(cx,cy-r);g.lineTo(cx,cy+r);g.stroke();rect('#ff1f1f',cx-5*u,cy-5*u,10*u,10*u);
  }else{const gap=(9+rec*9)*u,len=17*u,t=4*u;
    for(const pass of[['#000b',1.5*u],['#ff1f1f',0]]){const[c,o]=pass;
      for(const[x,y,w,h]of[[-gap-len,-t/2,len,t],[gap,-t/2,len,t],[-t/2,-gap-len,t,len],[-t/2,gap,t,len],[-t/2,-t/2,t,t]])rect(c,cx+x-o,cy+y-o,w+o*2,h+o*2)}}
  if(marker>0){g.strokeStyle='#fff';g.lineWidth=3;g.beginPath();for(const[a,b]of[[1,1],[1,-1],[-1,1],[-1,-1]]){g.moveTo(cx+a*7,cy+b*7);g.lineTo(cx+a*16,cy+b*16)}g.stroke()}
  if(hurt>0){g.fillStyle=`rgba(200,20,20,${hurt*.8})`;g.fillRect(0,0,W,H)}
  const top=14*u+4;
  rect('#000a',12,top,150*u,14*u);rect(pl.hp>35?'#22c55e':'#ef4444',14,top+2,(150*u-4)*pl.hp/100,14*u-4);
  g.fillStyle='#fff';g.textAlign='left';g.font=`bold ${14*u|0}px system-ui`;
  g.fillText(`Level ${level} · ${L.name}`,12,top+32*u);g.fillText(`Floor ${layerOf(pl.z)+1} of ${NF}`,12,top+68*u);g.fillText('Guards left: '+es.filter(e=>e.hp>0).length,12,top+50*u);
  const m=Math.min(2.8*u,W*.24/MW,82*u/MH),ox=W-MW*m-10,oy=top;g.textAlign='left';
  const f=layerOf(pl.z);
  rect('#000b',ox,oy,MW*m,MH*m);
  for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){const c=grid[f][y][x],below=f>0&&grid[f-1][y][x].t==='S';
    const col=c.t==='#'?'#8a97a8':c.t==='W'?'#38bdf8':c.t==='D'&&!open[key(x,y,f)]?'#f59e0b':c.t==='S'||below?'#c084fc':c.prop?'#47556999':null;if(col)rect(col,ox+x*m,oy+y*m,m+.3,m+.3)}
  for(const e of es)if(e.hp>0){const k=layerOf(e.z),x=ox+e.x*m,y=oy+e.y*m;
    if(k===f)rect('#ef4444',x-m*.7,y-m*.7,m*1.4,m*1.4);else{g.fillStyle='#ef4444aa';g.font=`bold ${m*4|0}px system-ui`;g.textAlign='center';g.fillText(k>f?'▲':'▼',x,y+m*1.4)}}
  g.strokeStyle='#4ade80';g.lineWidth=2;g.beginPath();g.moveTo(ox+pl.x*m,oy+pl.y*m);g.lineTo(ox+(pl.x+Math.cos(pl.a)*2.5)*m,oy+(pl.y+Math.sin(pl.a)*2.5)*m);g.stroke();
  rect('#4ade80',ox+pl.x*m-3,oy+pl.y*m-3,6,6);
  if(stick){const s=W/innerWidth,x=stick.ox*s,y=stick.oy*s;g.strokeStyle='#fff8';g.lineWidth=3;g.beginPath();g.arc(x,y,50*s,0,7);g.stroke();g.fillStyle='#fff8';g.beginPath();g.arc(x+stick.dx*50*s,y+stick.dy*50*s,22*s,0,7);g.fill()}
}
let prev=0;
function loop(t){const dt=Math.min(.05,(t-prev)/1000||0);
  // lower the resolution on phones that cannot keep up
  if(mode==='play'&&prev){slow=slow*.97+(t-prev>30?1:0)*.03;if(slow>.6&&quality>.55){quality-=.15;slow=0;resize()}}prev=t;if(!xr){if(mode==='play')update(dt);render();hud();}requestAnimationFrame(loop)}

glc.addEventListener('webglcontextlost',e=>{e.preventDefault();$('msg').textContent='The graphics stopped (the device ran out of graphics power). Reload the page.';$('menu').hidden=false;mode='menu';xr?.end()});
/* ---------- controls ---------- */
function turn(dx,dy){const k=scoped?.0022:.0062;pl.a+=dx*k;pl.p=Math.max(-.7,Math.min(.7,pl.p-dy*k*.8))}
cv.addEventListener('pointerdown',e=>{if(mode!=='play')return;cv.setPointerCapture(e.pointerId);
  if(e.pointerType!=='mouse'&&e.clientX<innerWidth*.45&&!stick)stick={id:e.pointerId,ox:e.clientX,oy:e.clientY,dx:0,dy:0};
  else look={id:e.pointerId,x:e.clientX,y:e.clientY}});
cv.addEventListener('pointermove',e=>{
  if(stick&&e.pointerId===stick.id){let x=(e.clientX-stick.ox)/50,y=(e.clientY-stick.oy)/50;const l=Math.hypot(x,y);if(l>1){x/=l;y/=l}stick.dx=x;stick.dy=y}
  if(look&&e.pointerId===look.id){turn(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY}});
for(const n of['pointerup','pointercancel'])cv.addEventListener(n,e=>{if(stick&&e.pointerId===stick.id)stick=null;if(look&&e.pointerId===look.id)look=null});
const fb=$('fire');let fp=null;
fb.addEventListener('pointerdown',e=>{e.preventDefault();fb.setPointerCapture(e.pointerId);fp={id:e.pointerId,x:e.clientX,y:e.clientY};firing=true;fb.classList.add('on');if(cool<=0&&mode==='play')shoot()});
fb.addEventListener('pointermove',e=>{if(firing&&fp&&e.pointerId===fp.id){turn(e.clientX-fp.x,e.clientY-fp.y);fp.x=e.clientX;fp.y=e.clientY}});
for(const n of['pointerup','pointercancel','lostpointercapture'])fb.addEventListener(n,()=>{firing=false;fb.classList.remove('on')});
function toggleScope(){scoped=!scoped;$('scope').classList.toggle('on',scoped)}
$('scope').addEventListener('pointerdown',e=>{e.preventDefault();toggleScope()});
$('door').addEventListener('pointerdown',e=>{e.preventDefault();useDoor()});
addEventListener('contextmenu',e=>e.preventDefault());
addEventListener('keydown',e=>{if(e.code==='Space'||e.code.startsWith('Arrow'))e.preventDefault();keys[e.code]=true;if(e.repeat||mode!=='play')return;if(e.code==='KeyF')toggleScope();if(e.code==='KeyO')useDoor()});
addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('blur',()=>{for(const k in keys)keys[k]=false;firing=false;stick=look=null});
$('play').addEventListener('click',()=>{try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();AC.resume()}catch(e){}startLevel();$('play').blur()});
function startLevel(){reset(next,nextSeed);stick=look=null;mode='play';$('menu').hidden=true}
function start(d){const s=d&&d.pl?d:null;next=s?s.level:1;if(s)nextSeed=s.seed;reset(next,nextSeed);if(s){pl=s.pl;es=s.es;open=s.open||{};camZ=pl.z;$('play').textContent='PLAY LEVEL '+next}requestAnimationFrame(loop)}
window.claude?.hot?.snapshot?.(()=>({pl,es,open,level,seed}));
window.claude?.hot?.ready?window.claude.hot.ready(start):start(window.claude?.hot?.data??{});
