"use strict";
/* ---------- VR mode (WebXR) ---------- */
const M=.53; // game units per real metre
let xrSpace=null,vrYaw=0,headYaw=0,lastHead=null,headY0=null,gunM=null,menuArmed=false,menuSince=0,snapReady=true,pad={},hudTick=0,needCentre=true;
const PANEL=program(`#version 300 es
uniform mat4 uMVP;out vec2 uv;void main(){vec2 q=vec2(gl_VertexID&1,gl_VertexID>>1);uv=q;gl_Position=uMVP*vec4(q*2.-1.,0,1);}`,
`#version 300 es
precision highp float;in vec2 uv;out vec4 o;uniform sampler2D uTex;uniform vec4 uCol;uniform int uKind;
void main(){
  if(uKind==2){o=uCol;return;}                       // red flash when hit
  if(uKind==1){ vec2 q=uv-.5;float r=length(q);if(r>.5)discard;     // gun scope
    vec3 c=texture(uTex,uv).rgb;if(r>.45)c=vec3(.02);
    if((abs(q.x)<.008||abs(q.y)<.008)&&r<.45)c=vec3(1,.05,.05);o=vec4(c,1);return;}
  o=texture(uTex,vec2(uv.x,1.-uv.y));}`,['uMVP','uTex','uCol','uKind']);
function canvasTexture(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;const t=gl.createTexture();return{c,g:c.getContext('2d'),t}}
const hudPanel=canvasTexture(512,384),menuPanel=canvasTexture(1024,576);
function upload(p){gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,p.t);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,p.c);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);gl.activeTexture(gl.TEXTURE0)}
function panel(mvp,kind,tex,col){
  gl.useProgram(PANEL.p);gl.bindVertexArray(emptyVAO);gl.uniformMatrix4fv(PANEL.uMVP,false,mvp);gl.uniform1i(PANEL.uKind,kind);gl.uniform1i(PANEL.uTex,3);
  if(col)gl.uniform4fv(PANEL.uCol,col);gl.activeTexture(gl.TEXTURE3);gl.bindTexture(gl.TEXTURE_2D,tex);
  gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE0);gl.useProgram(prog)}
function drawHudPanel(){
  const c=hudPanel.g;c.clearRect(0,0,512,384);c.fillStyle='#000c';c.fillRect(0,0,512,384);
  c.fillStyle='#333';c.fillRect(16,16,480,30);c.fillStyle=pl.hp>35?'#22c55e':'#ef4444';c.fillRect(16,16,4.8*pl.hp,30);
  c.fillStyle='#fff';c.font='bold 28px system-ui';c.fillText(`Level ${level} · ${L.name}`,16,80);
  c.fillText(`Guards ${es.filter(e=>e.hp>0).length} · Floor ${layerOf(pl.z)+1}/${NF}`,16,116);
  const m=Math.min(480/MW,240/MH),ox=(512-MW*m)/2,oy=132,f=layerOf(pl.z);
  for(let y=0;y<MH;y++)for(let x=0;x<MW;x++){const s=grid[f][y][x];const col=s.t==='#'?'#8a97a8':s.t==='W'?'#38bdf8':s.t==='D'&&!open[key(x,y,f)]?'#f59e0b':s.t==='S'||(f>0&&grid[f-1][y][x].t==='S')?'#c084fc':null;if(col){c.fillStyle=col;c.fillRect(ox+x*m,oy+y*m,m+.5,m+.5)}}
  for(const e of es)if(e.hp>0){c.fillStyle=layerOf(e.z)===f?'#ef4444':'#ef444466';c.fillRect(ox+e.x*m-m*.7,oy+e.y*m-m*.7,m*1.4,m*1.4)}
  c.strokeStyle='#4ade80';c.lineWidth=4;c.beginPath();c.moveTo(ox+pl.x*m,oy+pl.y*m);c.lineTo(ox+(pl.x+Math.cos(pl.a)*2)*m,oy+(pl.y+Math.sin(pl.a)*2)*m);c.stroke();
  c.fillStyle='#4ade80';c.fillRect(ox+pl.x*m-6,oy+pl.y*m-6,12,12);
  upload(hudPanel)}
function drawMenuPanel(){
  const c=menuPanel.g;c.fillStyle='#0b0f14';c.fillRect(0,0,1024,576);c.textAlign='center';
  c.fillStyle='#fff';c.font='bold 64px system-ui';c.fillText($('title').textContent,512,100);
  c.font='30px system-ui';c.fillStyle='#bcd';let line='',y=170;
  for(const w of $('msg').textContent.split(' ')){if(c.measureText(line+w).width>920){c.fillText(line,512,y);line='';y+=40}line+=w+' '}c.fillText(line,512,y);
  c.fillText('Left stick: move    Right stick: turn',512,360);c.fillText('Right trigger: fire    Right grip: scope    A: door',512,404);
  c.fillStyle='#22c55e';c.font='bold 46px system-ui';c.fillText('Pull the trigger to play',512,500);
  upload(menuPanel)}

/* the scope is a small zoomed picture on top of the gun */
let scopeFB=null;
function scopeTarget(){
  if(scopeFB)return scopeFB;gl.activeTexture(gl.TEXTURE3);const t=target(384,384),d=gl.createRenderbuffer();gl.activeTexture(gl.TEXTURE0);
  gl.bindRenderbuffer(gl.RENDERBUFFER,d);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT24,384,384);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,d);
  return scopeFB=t}
// inverse of a rotation + translation, dropping the scale
function viewFrom(m,p){const n=i=>{const l=Math.hypot(m[i],m[i+1],m[i+2]);return[m[i]/l,m[i+1]/l,m[i+2]/l]},X=n(0),Y=n(4),Z=n(8),d=v=>-(v[0]*p[0]+v[1]*p[1]+v[2]*p[2]);
  return[X[0],Y[0],Z[0],0,X[1],Y[1],Z[1],0,X[2],Y[2],Z[2],0,d(X),d(Y),d(Z),1]}
const point=(m,x,y,z)=>[m[0]*x+m[4]*y+m[8]*z+m[12],m[1]*x+m[5]*y+m[9]*z+m[13],m[2]*x+m[6]*y+m[10]*z+m[14]];
const noTranslation=m=>{const o=Array.from(m);o[12]=o[13]=o[14]=0;return o};

// headsets differ in what they accept, so try the next setup if the drawing surface is unusable
const SETUPS=[{antialias:true,framebufferScaleFactor:.7},{antialias:false,framebufferScaleFactor:.7},{antialias:false},{}];
let setup=0,badFrames=0;
function makeLayer(s){s.updateRenderState({baseLayer:new XRWebGLLayer(s,gl,SETUPS[setup]),depthNear:.05,depthFar:100})}
function note(where){if(stats.frames>30)return;const e=gl.getError();if(e&&!stats.first)stats.first=e+' at '+where}
async function enterVR(){
  try{
    const s=await navigator.xr.requestSession('immersive-vr',{optionalFeatures:['local-floor']});
    await gl.makeXRCompatible?.();
    setup=0;badFrames=0;makeLayer(s);
    xrSpace=await s.requestReferenceSpace('local-floor').catch(()=>s.requestReferenceSpace('local'));
    try{AC=AC||new(window.AudioContext||window.webkitAudioContext)();AC.resume()}catch(e){}
    xr=s;stats={frames:0,noPose:0,error:'',start:performance.now(),first:'',buffer:'ok',size:''};while(gl.getError());lastHead=null;headY0=null;needCentre=true;menuArmed=false;menuSince=performance.now();scoped=false;stick=look=null;firing=false;
    s.addEventListener('end',()=>{report();xr=null;gunAim=null;stick=null;firing=false;scoped=false;$('vr').blur();gl.bindFramebuffer(gl.FRAMEBUFFER,null)});
    s.requestAnimationFrame(vrFrame);
  }catch(e){$('msg').textContent='VR could not start: '+e.message+'. Open the game directly in the Quest browser, not inside another page.'}
}
function buzz(src,power,ms){const h=src?.gamepad?.hapticActuators?.[0];h?.pulse?.(power,ms)?.catch?.(()=>{})}

let prevT=0,stats={frames:0,noPose:0,error:'',start:0};
// shown on the start screen after leaving VR, so a problem can be reported
function report(){
  const secs=(performance.now()-stats.start)/1000;
  $('msg').textContent=`VR report (v3): ${stats.frames} frames in ${secs.toFixed(0)}s, setup ${setup}, buffer ${stats.buffer}, view ${stats.size}, first error ${stats.first||'none'}, lost ${gl.isContextLost()?'yes':'no'}. ${stats.error||''}`;
  $('menu').hidden=false;mode='menu';
}
function vrFrame(t,frame){
  const s=frame.session;s.requestAnimationFrame(vrFrame);
  try{drawVR(t,frame,s)}
  catch(e){if(!stats.error){stats.error='Error: '+e.message+' '+String(e.stack||'').split('\n').slice(0,2).join(' ');s.end().catch(()=>{})}}
  finally{gl.colorMask(true,true,true,true)}
}
function drawVR(t,frame,s){
  const dt=Math.min(.05,(t-prevT)/1000||0);prevT=t;
  const pose=frame.getViewerPose(xrSpace);if(!pose){stats.noPose++;return}
  stats.frames++;
  const hm=pose.transform.matrix,head=pose.transform.position;
  headYaw=Math.atan2(-hm[8],hm[10]);
  if(headY0===null)headY0=head.y; // your height, standing or seated
  if(needCentre){vrYaw=pl.a-headYaw;needCentre=false;lastHead=null}
  let right=null,left=null;
  for(const i of s.inputSources){if(i.handedness==='right')right=i;else if(i.handedness==='left')left=i}
  const rb=right?.gamepad?.buttons||[],lb=left?.gamepad?.buttons||[],ra=right?.gamepad?.axes||[],la=left?.gamepad?.axes||[];
  const down=b=>!!b&&(b.pressed||b.value>.5),trigger=down(rb[0]),grip=down(rb[1]),door=down(rb[4])||down(lb[4])||down(lb[0]);
  // right stick: turn in steps, which is easier on the stomach than turning smoothly
  const tx=ra[2]||0;if(Math.abs(tx)<.3)snapReady=true;else if(snapReady&&Math.abs(tx)>.7){vrYaw+=Math.sign(tx)*Math.PI/6;snapReady=false}
  pl.a=vrYaw+headYaw;
  // walking around your real room moves you too, but never through walls
  const theta=-vrYaw-Math.PI/2;
  if(lastHead&&mode==='play'){const d=point(Ry(theta),(head.x-lastHead[0])*M,0,(head.z-lastHead[1])*M);if(Math.hypot(d[0],d[2])<.3)move(pl,d[0],d[2],.14)}
  lastHead=[head.x,head.z];
  const dead=v=>Math.abs(v||0)<.18?0:v;
  stick={dx:dead(la[2]),dy:dead(la[3])};
  const eyeY=()=>camZ+EYE+Math.max(-.55,Math.min(.25,(head.y-headY0)*M));
  // where things in your room end up in the game
  const toWorld=()=>mul(mul(mul(Tm(pl.x,eyeY(),pl.y),Ry(theta)),Sm(M,M,M)),Tm(-head.x,-head.y,-head.z));
  gunM=null;gunAim=null;
  const rp=right&&frame.getPose(right.targetRaySpace,xrSpace);
  if(rp){
    gunM=mul(mul(toWorld(),Array.from(rp.transform.matrix)),mul(Rx(rec*.28),Tm(0,.045,-.06+rec*.035)));
    const o=point(gunM,0,.018,-.34),q=point(gunM,0,.018,-1.34),d=q.map((v,i)=>v-o[i]),l=Math.hypot(...d);
    gunAim={o,d:d.map(v=>v/l)};
  }
  if(mode==='play'){
    const fire=trigger&&!!gunAim;if(fire&&cool<=0)buzz(right,.9,50);firing=fire;
    if(grip&&!pad.grip)scoped=!scoped;
    if(door&&!pad.door)useDoor();
    update(dt);
    menuArmed=false;menuSince=t;
    if(pl.hp<pad.hp)buzz(left,1,120);
  }else{ // between levels: wait for the trigger to be let go, then pressed again
    firing=false;if(!trigger&&t-menuSince>900)menuArmed=true;
    if(trigger&&menuArmed){menuArmed=false;startLevel();needCentre=true}
  }
  pad={grip,door,hp:pl.hp};

  const layer=s.renderState.baseLayer,ex=pl.x,ey=eyeY(),ez=pl.y;
  note('start');
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
  const status=gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  if(status!==gl.FRAMEBUFFER_COMPLETE){stats.buffer=status;
    if(++badFrames>15&&setup<SETUPS.length-1){setup++;badFrames=0;makeLayer(s)}return}
  stats.buffer='ok';badFrames=0;
  gl.uniform1f(U.uView,0);
  if(mode==='play'&&scoped&&gunM){const f=scopeTarget(),o=point(gunM,0,.1,-.1);
    gl.bindFramebuffer(gl.FRAMEBUFFER,f.f);gl.viewport(0,0,384,384);gl.clearColor(.02,.025,.035,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
    drawScene(mul(persp(.22,1,.05,60),viewFrom(gunM,o)),o[0],o[1],o[2],true);note('scope')}
  gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);gl.useProgram(prog);
  gl.disable(gl.SCISSOR_TEST);gl.clearColor(.03,.05,mode==='play'?.07:.25,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);note('clear');
  // keep the picture solid: the game's shaders use the fourth channel for glow
  gl.colorMask(true,true,true,false);
  if(mode==='play'&&hudTick++%12===0)drawHudPanel();
  if(mode!=='play'&&hudTick++%30===0)drawMenuPanel();
  const lp=left&&frame.getPose(left.gripSpace||left.targetRaySpace,xrSpace);
  for(const view of pose.views){
    const v=layer.getViewport(view),p=view.transform.position;gl.viewport(v.x,v.y,v.width,v.height);
    const rel=[p.x-head.x,p.y-head.y,p.z-head.z];
    // world -> this eye, measured in metres
    const V=mul(mul(mul(mul(noTranslation(view.transform.inverse.matrix),Tm(-rel[0],-rel[1],-rel[2])),Sm(1/M,1/M,1/M)),Ry(-theta)),Tm(-ex,-ey,-ez));
    const P=Array.from(view.projectionMatrix),eyePos=point(mul(Tm(ex,ey,ez),mul(Ry(theta),Sm(M,M,M))),...rel);
    stats.size=v.width+'x'+v.height;
    drawScene(mul(P,V),...eyePos,true);note('scene');
    const vp=mul(P,V);
    if(mode==='play'){
      for(const e of es)if(e.hp>0)for(let i=0;i<L.hp;i++)part(I,CUBE,e.x+Math.sin(pl.a)*(.03*(L.hp-1)-i*.06),e.z+1.18,e.y-Math.cos(pl.a)*(.03*(L.hp-1)-i*.06),.04,.02,.04,i<e.hp?[.1,.9,.3]:[.15,.02,.02],7);
      if(gunM){
        if(gunAim){ // big red crosshair where the gun is pointing
          const{o,d}=gunAim;let r=.1;while(r<14&&!solidAt(o[0]+d[0]*r,o[2]+d[2]*r,o[1]+d[1]*r)&&!es.some(e=>e.hp>0&&Math.hypot(e.x-o[0]-d[0]*r,e.y-o[2]-d[2]*r)<.2&&o[1]+d[1]*r>e.z&&o[1]+d[1]*r<e.z+1.05))r+=.05;
          r=Math.max(.1,r-.06);const at=o.map((c,i)=>c+d[i]*r),k=r*.026;
          gl.disable(gl.DEPTH_TEST);
          const C=mul(Tm(...at),mul(Ry(Math.atan2(-d[0],-d[2])),Rx(Math.asin(d[1]))));
          for(const[x,y,w,h]of[[-1.3,0,1,.28],[1.3,0,1,.28],[0,-1.3,.28,1],[0,1.3,.28,1],[0,0,.3,.3]])draw(CUBE,mul(C,mul(Tm(x*k,y*k,0),Sm(w*k,h*k,k*.05))),7,[1,.04,.04]);
          gl.enable(gl.DEPTH_TEST)}
        gl.uniform1f(U.uView,1);gl.uniform1f(U.uFlashI,flash>0?1:0);viewmodel(gunM,true);gl.uniform1f(U.uView,0);
        if(scoped&&scopeFB)panel(mul(vp,mul(gunM,mul(Tm(0,.14,.03),Sm(.055,.055,.055)))),1,scopeFB.t);
      }
      if(lp){const W=mul(toWorld(),Array.from(lp.transform.matrix));panel(mul(vp,mul(W,mul(Tm(0,.11,-.04),mul(Rx(-.7),Sm(.09,.0675,.09))))),0,hudPanel.t)}
      else panel(mul(P,mul(Tm(-.45,-.35,-1.2),Sm(.2,.15,.2))),0,hudPanel.t);
      if(hurt>0){gl.disable(gl.DEPTH_TEST);panel([3,0,0,0,0,3,0,0,0,0,1,0,0,0,0,1],2,hudPanel.t,[.85,.05,.05,hurt*.8]);gl.enable(gl.DEPTH_TEST)}
    }else{ // menu floating in front of you
      gl.disable(gl.DEPTH_TEST);
      const F=mul(mul(noTranslation(view.transform.inverse.matrix),Tm(-rel[0],-rel[1],-rel[2])),Ry(-headYaw));
      panel(mul(P,mul(F,mul(Tm(0,0,-2),Sm(.96,.54,1)))),0,menuPanel.t);
      gl.enable(gl.DEPTH_TEST)}
    note('extras');
  }
}
if(navigator.xr?.isSessionSupported){navigator.xr.isSessionSupported('immersive-vr').then(ok=>{$('vr').hidden=!ok}).catch(()=>{})}
$('vr').addEventListener('click',enterVR);
