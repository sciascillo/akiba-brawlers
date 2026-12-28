import { Application, Assets, Container, Sprite, Graphics, Text, Texture, Rectangle, BlurFilter, ColorMatrixFilter } from "pixi.js";
import { W, H, GROUND, CHARS, STAGES, ATK, ANIM_ALIAS, DIFFICULTY } from "./data.js";
import { chainNext, comboScale, isHeavy, hurtDuration, pushback, isPerfectParry } from "./combat.js";

const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rnd = (a,b)=>a+Math.random()*(b-a);
const $ = id=>document.getElementById(id);

/* ---------------- Audio ---------------- */
let AC=null, master=null, muted=false;
function audioInit(){
  if(AC) { if(AC.state==="suspended") AC.resume(); return; }
  try{
    AC=new (window.AudioContext||window.webkitAudioContext)();
    master=AC.createGain(); master.gain.value=.5; master.connect(AC.destination);
  }catch(e){}
}
function tone(f,dur,type="sine",vol=.2,slide=0){
  if(!AC||muted)return;
  const o=AC.createOscillator(), g=AC.createGain(), t=AC.currentTime;
  o.type=type; o.frequency.setValueAtTime(f,t);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(30,f+slide),t+dur);
  g.gain.setValueAtTime(vol,t); g.gain.exponentialRampToValueAtTime(.001,t+dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t+dur);
}
function noise(dur,vol=.2,freq=900){
  if(!AC||muted)return;
  const n=Math.floor(AC.sampleRate*dur), buf=AC.createBuffer(1,n,AC.sampleRate), d=buf.getChannelData(0);
  for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/n,1.4);
  const src=AC.createBufferSource(); src.buffer=buf;
  const f=AC.createBiquadFilter(); f.type="bandpass"; f.frequency.value=freq;
  const g=AC.createGain(); g.gain.value=vol;
  src.connect(f); f.connect(g); g.connect(master); src.start();
}
const sfx={
  swing:()=>noise(.12,.12,1400), swingHeavy:()=>noise(.18,.16,800),
  hit:()=>{noise(.12,.3,1100);tone(140,.12,"triangle",.3,-70);},
  kick:()=>{noise(.17,.36,900);tone(105,.2,"triangle",.4,-58);},
  sweep:()=>{noise(.2,.3,650);tone(88,.24,"triangle",.34,-45);},
  block:()=>{tone(320,.08,"square",.12,-80);noise(.06,.12,2400);},
  parry:()=>{tone(880,.22,"sine",.25,660);tone(1320,.3,"sine",.15,440);},
  special:()=>{tone(520,.3,"sawtooth",.1,640);noise(.28,.1,2200);},
  super:()=>{tone(220,.6,"sawtooth",.16,880);noise(.5,.14,1600);},
  jump:()=>tone(300,.14,"sine",.08,240),
  ko:()=>{noise(.65,.42,700);tone(68,.75,"triangle",.42,-34);},
  select:()=>tone(880,.07,"square",.07,180),
  confirm:()=>{tone(660,.09,"square",.09);setTimeout(()=>tone(990,.15,"square",.1),80);},
};
const bgm=new Audio("assets/musica.mp3"); bgm.loop=true; bgm.volume=.18; bgm.preload="auto";
let currentTrack="assets/musica.mp3";
function playTrack(src){
  if(currentTrack===src && !bgm.paused) return;
  currentTrack=src; bgm.src=src;
  if(!muted) bgm.play().catch(()=>{});
}
const VOICES={};
["round1","round2","round3","fight","ko","tempo","versus"].forEach(n=>{
  const a=new Audio(`assets/voci/${n}.mp3`); a.preload="auto"; VOICES[n]=a;
});
function voice(n){ const a=VOICES[n]; if(!a||muted)return; try{a.currentTime=0;a.play().catch(()=>{});}catch(e){} }

/* ---------------- State ---------------- */
const S={
  screen:"title", mode:"cpu", difficulty:"normale",
  chosen:[0,2], stageIdx:0, fighters:[], projectiles:[],
  phase:"intro", phaseT:0, round:1, wins:[0,0], timer:60, winner:-1,
  time:0, hitstop:0, slow:0, shake:0, flash:0, paused:false,
  combo:[0,0], comboT:[0,0], arcade:null, showHitbox:false, lastMove:"—",
};
const keys=new Set(), pressed=new Set();
function setKey(code,down){
  if(down){ if(!keys.has(code)) pressed.add(code); keys.add(code); }
  else keys.delete(code);
}
window.addEventListener("keydown",e=>{
  if(["ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Space","Slash","Quote"].includes(e.code)) e.preventDefault();
  audioInit(); setKey(e.code,true);
});
window.addEventListener("keyup",e=>setKey(e.code,false));
document.querySelectorAll(".tbtn").forEach(b=>{
  const code=b.dataset.code;
  const on=e=>{e.preventDefault();audioInit();b.classList.add("held");setKey(code,true);};
  const off=e=>{e.preventDefault();b.classList.remove("held");setKey(code,false);};
  b.addEventListener("pointerdown",on); b.addEventListener("pointerup",off);
  b.addEventListener("pointercancel",off); b.addEventListener("contextmenu",e=>e.preventDefault());
});

/* ---------------- Pixi setup ---------------- */
const app=new Application();
await app.init({ width:W, height:H, background:0x0d0d14, antialias:true, preference:"webgl" });
$("stage").appendChild(app.canvas);

const world=new Container(), fxLayer=new Container(), uiLayer=new Container();
app.stage.addChild(world,fxLayer,uiLayer);
const stageSprite=new Sprite(); world.addChild(stageSprite);
const stageShade=new Graphics(); world.addChild(stageShade);
const rainLayer=new Container(); world.addChild(rainLayer);
const fighterLayer=new Container(); world.addChild(fighterLayer);
const projLayer=new Container(); world.addChild(projLayer);
const hitboxG=new Graphics(); world.addChild(hitboxG);
const flashG=new Graphics(); uiLayer.addChild(flashG);
const vignette=new Graphics(); uiLayer.addChild(vignette);
vignette.rect(0,0,W,70).fill({color:0x000000,alpha:.28})
        .rect(0,H-70,W,70).fill({color:0x000000,alpha:.34});

const tex={};
async function loadAssets(){
  const files={
    sprites:"assets/sprites.png", mirror:"assets/sprites-mirror.png", logo:"assets/logo.webp",
  };
  for(const st of STAGES) files["stage_"+st.id]=st.file;
  for(const id of ["zaku","emil","renault-ft","lettera","cart-0","cart-1","cart-2","cart-3","cart-4","cart-5"])
    files["spec_"+id]=`assets/specials/${id}.png`;
  for(const [k,src] of Object.entries(files)) tex[k]=await Assets.load(src);
  tex.atlas=await (await fetch("assets/atlas.json")).json();
  tex.atlasMirror=await (await fetch("assets/atlas-mirror.json")).json();
  // white dot texture for particles
  const g=new Graphics().circle(8,8,8).fill(0xffffff);
  tex.dot=app.renderer.generateTexture(g);
}
function frameTexture(charId,frame,mirror){
  const atlas=mirror?tex.atlasMirror:tex.atlas;
  const base=mirror?tex.mirror:tex.sprites;
  const fr=atlas[`${charId}_${frame}`]||atlas[`${charId}_0`];
  const [x,y,w,h,ax]=fr;
  return { texture:new Texture({source:base.source,frame:new Rectangle(x,y,w,h)}), ax, w, h };
}

/* ---------------- Fighters ---------------- */
function makeFighter(charIdx,side){
  const c=CHARS[charIdx];
  const root=new Container();
  const shadow=new Graphics().ellipse(0,14,86,14).fill({color:0x000000,alpha:.38});
  const glow=new Sprite(); glow.alpha=0; glow.blendMode="add";
  glow.filters=[new BlurFilter({strength:14,quality:2})];
  const sprite=new Sprite();
  const shield=new Graphics();
  root.addChild(shadow,glow,sprite,shield);
  fighterLayer.addChild(root);
  return {
    charIdx,c,side,root,sprite,glow,shadow,shield,
    x:side===0?340:940,y:GROUND,vx:0,vy:0,facing:side===0?1:-1,
    hp:c.maxHp,dhp:c.maxHp,energy:45,state:"idle",
    attack:null,attackT:0,hitDone:false,spawned:false,attackHit:false,attackBlocked:false,
    hurtT:0,blockT:0,blockStunT:0,blocking:false,blockPose:false,crouch:false,
    walkPhase:0,ko:false,winPose:false,tauntT:0,flash:0,
    chainHits:0,chainT:0,lastAttack:null,buffer:null,comboScale:1,
    dashT:0,dashCd:0,backTapAt:-9,parryUsed:false,confuseT:0,dizzyT:0,dmgWindow:0,
    aiT:0,aiPlan:"approach",trailT:0,
  };
}
function clearFighters(){
  for(const f of S.fighters) f.root.destroy({children:true});
  S.fighters=[]; projLayer.removeChildren(); S.projectiles=[];
  fxLayer.removeChildren(); particles.length=0; afterimages.length=0; rings.length=0; floaters.length=0;
}
function startMatch(p1,p2,mode){
  S.mode=mode; S.chosen=[p1,p2]; S.wins=[0,0]; S.round=1; S.winner=-1;
  clearFighters();
  S.fighters=[makeFighter(p1,0),makeFighter(p2,1)];
  S.combo=[0,0]; S.comboT=[0,0];
  S.screen="versus"; S.phase="versus"; S.phaseT=0;
  playTrack(CHARS[Math.random()<.5?p1:p2].theme);
  voice("versus");
  showVersus();
}
function startRound(){
  const energy=S.fighters.map(f=>Math.max(35,f.energy));
  const chosen=S.chosen;
  clearFighters();
  S.fighters=[makeFighter(chosen[0],0),makeFighter(chosen[1],1)];
  S.fighters[0].energy=energy[0]; S.fighters[1].energy=energy[1];
  if(S.mode==="training"){ S.fighters.forEach(f=>f.energy=100); }
  S.combo=[0,0]; S.comboT=[0,0]; S.timer=60; S.phase="intro"; S.phaseT=0; S.screen="fight"; S.paused=false;
  hideOverlay(); $("hud").classList.remove("hidden");
  $("name0").textContent=CHARS[chosen[0]].name;
  $("name1").textContent=CHARS[chosen[1]].name;
  $("training").classList.toggle("hidden",S.mode!=="training");
  announce("ROUND "+S.round);
}
function announce(txt){
  $("announce").textContent=txt;
  voice(txt==="ROUND 1"?"round1":txt==="ROUND 2"?"round2":txt==="ROUND 3"?"round3":
        txt==="FIGHT!"?"fight":txt==="K.O.!"?"ko":txt==="TEMPO!"?"tempo":"");
}

/* ---------------- Effects (GPU) ---------------- */
const particles=[], afterimages=[], rings=[], floaters=[];
function sparks(x,y,color,n=16,power=520){
  for(let i=0;i<n;i++){
    const s=new Sprite(tex.dot);
    const a=rnd(0,Math.PI*2), sp=rnd(90,power);
    s.tint=color; s.blendMode="add"; s.anchor.set(.5);
    s.position.set(x,y); s.scale.set(rnd(.25,.8));
    fxLayer.addChild(s);
    particles.push({s,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-80,life:rnd(.18,.5),t:0});
  }
}
function ring(x,y,color,maxR=120){
  const g=new Graphics(); g.position.set(x,y); g.blendMode="add";
  fxLayer.addChild(g); rings.push({g,t:0,life:.38,color,maxR});
}
function floater(x,y,text,color="#ffffff",size=30){
  const t=new Text({text,style:{fontFamily:"Arial Black, sans-serif",fontSize:size,fontWeight:"900",fontStyle:"italic",fill:color,stroke:{color:0x000000,width:5}}});
  t.anchor.set(.5); t.position.set(x,y); fxLayer.addChild(t);
  floaters.push({t,life:1.05,age:0});
}
function afterimage(f,tint,alpha=.4,dx=0){
  const s=new Sprite(f.sprite.texture);
  s.anchor.copyFrom(f.sprite.anchor); s.position.set(f.x+dx,f.y);
  s.scale.copyFrom(f.sprite.scale); s.tint=tint; s.alpha=alpha; s.blendMode="add";
  fxLayer.addChild(s); afterimages.push({s,life:.32,age:0});
}
function rgbSplit(f){
  afterimage(f,0xff2233,.5,-9); afterimage(f,0x33ddff,.5,9);
}
function updateFx(dt){
  for(const p of particles){
    p.t+=dt; p.s.x+=p.vx*dt; p.s.y+=p.vy*dt; p.vy+=620*dt;
    p.s.alpha=clamp(1-p.t/p.life,0,1);
  }
  for(let i=particles.length-1;i>=0;i--) if(particles[i].t>=particles[i].life){particles[i].s.destroy();particles.splice(i,1);}
  for(const a of afterimages){ a.age+=dt; a.s.alpha*=.86; }
  for(let i=afterimages.length-1;i>=0;i--) if(afterimages[i].age>=afterimages[i].life){afterimages[i].s.destroy();afterimages.splice(i,1);}
  for(const r of rings){
    r.t+=dt; const k=r.t/r.life;
    r.g.clear().circle(0,0,14+k*r.maxR).stroke({width:7*(1-k)+1,color:r.color,alpha:.85*(1-k)});
  }
  for(let i=rings.length-1;i>=0;i--) if(rings[i].t>=rings[i].life){rings[i].g.destroy();rings.splice(i,1);}
  for(const f of floaters){ f.age+=dt; f.t.y-=52*dt; f.t.alpha=clamp(1-f.age/f.life,0,1); }
  for(let i=floaters.length-1;i>=0;i--) if(floaters[i].age>=floaters[i].life){floaters[i].t.destroy();floaters.splice(i,1);}
  // rain
  rainLayer.removeChildren();
  const st=STAGES[S.stageIdx];
  if(st && st.rain && S.screen==="fight"){
    const g=new Graphics();
    const n=Math.floor(90*st.rain);
    for(let i=0;i<n;i++){
      const x=(i*173+S.time*420)%(W+80)-40, y=(i*97+S.time*980)%H;
      g.moveTo(x,y).lineTo(x-7,y+22).stroke({width:2,color:0xbfe0ff,alpha:.35});
    }
    rainLayer.addChild(g);
  }
}

/* ---------------- Input ---------------- */
const P1={left:"KeyA",right:"KeyD",jump:"KeyW",crouch:"KeyS",punch:"KeyF",kick:"KeyG",special:"KeyH",super:"KeyU",throw:"KeyJ",dash:"ShiftLeft",taunt:"KeyT"};
const P2={left:"ArrowLeft",right:"ArrowRight",jump:"ArrowUp",crouch:"ArrowDown",punch:"Comma",kick:"Period",special:"Slash",super:"Quote",throw:"KeyK",dash:"ShiftRight",taunt:"KeyL"};
function humanInput(map){
  const o={};
  for(const k in map){ o[k]=keys.has(map[k]); o[k+"P"]=pressed.has(map[k]); }
  return o;
}
function aiInput(f,opp,dt){
  const diff=DIFFICULTY[S.difficulty];
  f.aiT-=dt;
  const dist=Math.abs(opp.x-f.x), dir=opp.x>f.x?1:-1;
  if(f.aiT<=0){
    f.aiT=rnd(.16,.38)/diff.aggression;
    const r=Math.random();
    if(dist>620) f.aiPlan=r<.72?"approach":(r<.88?"special":"jumpin");
    else if(dist>330) f.aiPlan=r<.6?"approach":(r<.78?"special":(r<.9?"jumpin":"retreat"));
    else if(dist>215) f.aiPlan=r<.72?"approach":(r<.86?"retreat":"jumpin");
    else f.aiPlan=r<.55?"attack":(r<.7?"block":(r<.82?"retreat":(r<.92?"lowattack":"throw")));
    if(opp.attack&&dist<280&&Math.random()<diff.react) f.aiPlan="block";
    if(S.projectiles.some(p=>p.owner!==f.side&&Math.abs(p.x-f.x)<320)&&Math.random()<.55)
      f.aiPlan=Math.random()<.6?"block":"jumpin";
    if(f.energy>=50&&dist>300&&Math.random()<.3) f.aiPlan="super";
  }
  const held={left:false,right:false,jump:false,crouch:false};
  const press=new Set();
  const toward=dir>0?"right":"left", away=dir>0?"left":"right";
  const out=()=>({left:held.left,right:held.right,jump:held.jump,crouch:held.crouch,
    leftP:false,rightP:false,jumpP:press.has("jump"),crouchP:false,
    punch:false,kick:false,special:false,super:false,throw:false,dash:false,taunt:false,tauntP:false,
    punchP:press.has("punch"),kickP:press.has("kick"),specialP:press.has("special"),
    superP:press.has("super"),throwP:press.has("throw"),dashP:press.has("dash")});
  if(!f.buffer&&f.attack&&f.attackHit&&f.chainHits>0&&f.chainHits<3&&Math.random()<diff.chain+.15){
    const cur=f.attack; let opts=[];
    if(cur==="punch")opts=["punch","punch","kick","special"];
    else if(cur==="punch2")opts=["kick","kick","punch","special","super"];
    else if(cur==="cpunch")opts=["cpunch","punch"];
    else if(cur==="cpunch2")opts=["lowkick"];
    else if(["kick","dashkick","kick2"].includes(cur))opts=["punch","special"];
    else if(cur==="airkick"||cur==="airpunch")opts=["kick","punch"];
    if(f.energy<25)opts=opts.filter(o=>o!=="special");
    if(f.energy<50)opts=opts.filter(o=>o!=="super");
    if(opts.length){
      const pick=opts[Math.floor(Math.random()*opts.length)];
      if(pick==="lowkick"){held.crouch=true;press.add("kick");}
      else if(cur==="cpunch"&&pick==="cpunch"){held.crouch=true;press.add("punch");}
      else press.add(pick);
      return out();
    }
  }
  if(!f.buffer&&!f.attack&&f.chainT>0&&f.chainHits>0&&f.chainHits<3&&f.hurtT<=0&&Math.random()<.88){
    press.add(f.lastAttack==="punch2"?"kick":"punch"); return out();
  }
  if(f.aiPlan==="approach"){ held[toward]=true;
    if(dist>235&&dist<370&&!f.attack&&f.hurtT<=0&&Math.random()<.014)press.add("kick");
    if(dist>430&&Math.random()<.01)press.add("dash"); }
  else if(f.aiPlan==="retreat")held[away]=true;
  else if(f.aiPlan==="block"){held[away]=true;if(Math.random()<.3)held.crouch=true;}
  else if(f.aiPlan==="jumpin"){held[toward]=true;
    if(f.y>=GROUND-1&&Math.random()<.5)press.add("jump");
    if(f.y<GROUND-60&&dist<300&&Math.random()<.4)press.add("kick");}
  else if(f.aiPlan==="attack"||f.aiPlan==="lowattack"||f.aiPlan==="throw"){
    if(dist>205)held[toward]=true;
    else if(!f.attack&&f.hurtT<=0){
      if(f.aiPlan==="throw"&&dist<165)press.add("throw");
      else if(f.aiPlan==="lowattack"){held.crouch=true;press.add(Math.random()<.5?"punch":"kick");}
      else press.add(Math.random()<.56?"punch":"kick");
      f.aiPlan="approach"; f.aiT=rnd(.32,.64)/diff.aggression;
    }
  }
  else if(f.aiPlan==="special"||f.aiPlan==="super"){
    const need=f.aiPlan==="super"?50:25;
    if(f.energy>=need&&!f.attack&&f.hurtT<=0){press.add(f.aiPlan);f.aiPlan="approach";f.aiT=rnd(.5,.9);}
    else held[toward]=true;
  }
  return out();
}
function getInput(i,dt){
  let inp;
  if(S.mode==="cpucpu") inp=aiInput(S.fighters[i],S.fighters[1-i],dt);
  else if(S.mode==="training"&&i===1) inp={left:false,right:false,jump:false,crouch:false,leftP:false,rightP:false,jumpP:false,crouchP:false,punchP:false,kickP:false,specialP:false,superP:false,throwP:false,dashP:false,tauntP:false};
  else if(i===0) inp=humanInput(P1);
  else if(S.mode==="2p") inp=humanInput(P2);
  else inp=aiInput(S.fighters[1],S.fighters[0],dt);
  const f=S.fighters[i];
  if(f&&f.confuseT>0){
    const sw=(a,b)=>{const v=inp[a];inp[a]=inp[b];inp[b]=v;};
    sw("left","right"); sw("jump","crouch"); sw("punchP","kickP");
  }
  return inp;
}
function pollPads(){
  if(!navigator.getGamepads)return;
  const maps=[P1,P2], prev=pollPads.prev||(pollPads.prev=[{},{}]);
  const pads=navigator.getGamepads();
  for(let i=0;i<2;i++){
    const p=pads[i]; if(!p||!p.connected)continue;
    const b=n=>!!(p.buttons[n]&&p.buttons[n].pressed);
    const ax=p.axes[0]||0, ay=p.axes[1]||0, m=maps[i];
    const state={
      [m.left]:b(14)||ax<-.45,[m.right]:b(15)||ax>.45,
      [m.jump]:b(12)||ay<-.55||b(1),[m.crouch]:b(13)||ay>.55,
      [m.punch]:b(2),[m.kick]:b(3),[m.special]:b(5),[m.super]:b(7),
      [m.throw]:b(6),[m.dash]:b(4),[m.taunt]:b(10),
      Enter:b(1),Escape:b(0),KeyP:b(9),KeyQ:b(8)};
    for(const code in state){
      if(state[code]&&!prev[i][code]){audioInit();setKey(code,true);}
      else if(!state[code]&&prev[i][code])setKey(code,false);
      prev[i][code]=state[code];
    }
  }
}

/* ---------------- Combat core ---------------- */
function applyHit(att,def,dmg,kind,hitX,hitY){
  const away=def.x>=att.x?1:-1;
  const canBlock=def.y>=GROUND-1&&!def.attack&&def.hurtT<=0&&!def.ko&&kind!=="throw";
  if(canBlock&&def.blocking){
    if(isPerfectParry(def,S.time)){
      def.parryUsed=true; def.blockT=.3; def.energy=clamp(def.energy+14,0,100);
      att.hurtT=Math.max(att.hurtT,.38); att.attack=null; att.buffer=null; att.chainHits=0;
      S.slow=Math.max(S.slow,.45); S.flash=Math.max(S.flash,.35);
      floater(def.x,def.y-380,"PARATA PERFETTA!","#7cfc98",34);
      ring(def.x+def.facing*70,def.y-220,0x7cfc98,150);
      sparks(hitX,hitY,0x7cfc98,26,620); sfx.parry();
      return false;
    }
    def.hp=Math.max(S.mode==="training"?1:1,def.hp-Math.max(1,Math.round(dmg*.12)));
    def.blockT=.2; def.blockStunT=isHeavy(kind)?.28:.2;
    att.attackBlocked=true;
    def.vx=away*(isHeavy(kind)?330:230);
    def.energy=clamp(def.energy+5,0,100);
    sparks(hitX,hitY,0xd7dde8,10,300);
    floater(def.x,def.y-330,"PARATA","#d7dde8",24);
    sfx.block(); S.shake=Math.max(S.shake,3);
    return false;
  }
  const scale=(kind==="special"||kind==="super"||kind==="lettera")?1:comboScale(att.chainHits);
  let real=Math.max(1,Math.round(dmg*att.c.power*scale));
  if(def.side===1&&S.mode!=="2p") real=Math.max(1,Math.round(real*DIFFICULTY[S.difficulty].dmgTaken));
  def.hp=S.mode==="training"?Math.max(1,def.hp-real):Math.max(0,def.hp-real);
  att.attackHit=true;
  if(!["special","super","lettera"].includes(kind)) att.chainHits++;
  def.chainHits=0; def.chainT=0; def.buffer=null; def.lastAttack=null;
  if(kind==="lettera"){def.confuseT=3;floater(def.x,def.y-360,"CONFUSO!","#d18cff",30);}
  def.hurtT=hurtDuration(kind);
  def.dmgWindow+=real;
  if(def.hp>0&&(real>=16||def.dmgWindow>=36)){
    def.dizzyT=1.6; def.dmgWindow=0;
    floater(def.x,def.y-390,"STORDITO!","#ffd21f",32);
  }
  def.attack=null; def.tauntT=0; def.flash=.13; def.dashT=0;
  def.vx=away*pushback(kind);
  if(["kick","kick2","dashkick"].includes(kind)&&def.y>=GROUND-1)def.vy=-300;
  if(kind==="finisher"||kind==="throw")def.vy=def.y>=GROUND-1?-370:-270;
  if(["sweep","lowfinisher"].includes(kind)&&def.y>=GROUND-1)def.vy=-190;
  // wall bounce: finisher/throw into the corner rebounds for a juggle
  if((kind==="finisher"||kind==="throw")&&(def.x<175||def.x>W-175)&&def.hp>0){
    def.vx=-away*430; def.vy=-330; def.hurtT=Math.max(def.hurtT,.55);
    floater(def.x,def.y-360,"WALL BOUNCE!","#ffb020",30);
    ring(def.x,def.y-200,0xffb020,170);
  }
  att.energy=clamp(att.energy+(att.chainHits>1?5:9),0,100);
  def.energy=clamp(def.energy+7,0,100);
  const ai=att.side;
  S.combo[ai]=S.comboT[ai]>0?S.combo[ai]+1:1; S.comboT[ai]=1.1;
  sparks(hitX,hitY,kind==="special"||kind==="super"?att.c.accent:0xffffff,isHeavy(kind)?30:18,isHeavy(kind)?680:520);
  if(isHeavy(kind)){ ring(hitX,hitY,att.c.accent,130); rgbSplit(def); }
  floater(def.x,def.y-340,"-"+real,"#ffffff",28);
  S.shake=Math.max(S.shake,isHeavy(kind)?10:6);
  S.hitstop=Math.max(S.hitstop,isHeavy(kind)?.06:.035);
  if(["kick","kick2","dashkick","finisher","airkick"].includes(kind))sfx.kick();
  else if(kind==="sweep"||kind==="lowfinisher")sfx.sweep();
  else sfx.hit();
  if(def.hp<=0&&S.mode!=="training")endRound(att.side,true);
  return true;
}
function endRound(winnerSide,ko){
  if(S.phase!=="fight")return;
  S.winner=winnerSide; S.wins[winnerSide]++;
  const loser=S.fighters[1-winnerSide],winner=S.fighters[winnerSide];
  loser.ko=ko; loser.attack=null; winner.attack=null; winner.winPose=true;
  S.phase="roundEnd"; S.phaseT=0; S.slow=ko?.85:0; S.flash=ko?.6:0;
  announce(ko?"K.O.!":"TEMPO!");
  if(ko){sfx.ko();ring(loser.x,loser.y-200,0xff2233,260);sparks(loser.x,loser.y-190,0xffffff,44,760);}
}
function startAttack(f,kind,opts={}){
  if(f.hurtT>0||f.ko)return false;
  if(f.attack&&!opts.cancel)return false;
  if(kind==="special"||kind==="super"){
    const need=kind==="super"?50:25;
    if(f.energy<need){floater(f.x,f.y-350,"ENERGIA!","#d7dde8",26);return false;}
    if(f.y<GROUND-1)return false;
    f.energy-=need;
  }
  f.chainHits=opts.keepChain?(opts.chainHits??f.chainHits):0;
  f.comboScale=comboScale(f.chainHits);
  f.attack=kind; f.attackT=0; f.hitDone=false; f.spawned=false; f.tauntT=0;
  f.attackHit=false; f.attackBlocked=false; f.buffer=null; f.chainT=0; f.lastAttack=kind; f.dashT=0;
  const a=ATK[kind];
  if(a?.advance)f.vx=f.facing*a.advance;
  S.lastMove=`${f.c.name}: ${kind} (startup ${Math.round(a.from*60)}f, attivo ${Math.round((a.to-a.from)*60)}f, totale ${Math.round(a.dur*60)}f, danno ${a.dmg})`;
  if(kind==="super"){sfx.super();S.flash=Math.max(S.flash,.5);S.slow=Math.max(S.slow,.35);
    floater(f.x+f.facing*160,f.y-400,f.c.super.toUpperCase()+"!",f.c.accentCss,38);}
  else if(kind==="special")sfx.special();
  else if(isHeavy(kind))sfx.swingHeavy();
  else sfx.swing();
  return true;
}
function queueBuffer(f,inp){
  const action=inp.punchP?"punch":inp.kickP?"kick":inp.specialP?"special":inp.superP?"super":null;
  if(!action)return;
  f.buffer={action,crouch:!!inp.crouch,forward:!!(f.facing>0?inp.right:inp.left),t:.24};
}
function tryChain(f){
  if(!f.buffer)return false;
  const blockedKick=f.attackBlocked&&["kick","dashkick"].includes(f.attack)&&f.buffer.action==="punch";
  const next=blockedKick?"retreatpunch":chainNext(f,f.buffer);
  if(!next)return false;
  const need=next==="super"?50:next==="special"?25:0;
  if(f.energy<need){f.buffer=null;floater(f.x,f.y-350,"ENERGIA!","#d7dde8",26);return false;}
  return startAttack(f,next,{cancel:!!f.attack,keepChain:true,
    chainHits:blockedKick?Math.max(1,f.chainHits):f.chainHits});
}
function spawnSpecial(f,isSuper){
  const mul=isSuper?1.7:1, dmgMul=isSuper?1.65:1;
  const add=(kind,img,size,x,y,vx,vy,dmg,extra={})=>{
    const s=new Sprite(tex["spec_"+img]);
    s.anchor.set(.5); s.position.set(x,y);
    const ratio=s.texture.width/s.texture.height;
    s.height=size*mul; s.width=size*mul*ratio;
    if(vx<0)s.scale.x*=-1;
    s.blendMode="add";
    const glow=new Sprite(tex.dot); glow.tint=f.c.accent; glow.alpha=.35; glow.blendMode="add";
    glow.anchor.set(.5); glow.position.set(x,y); glow.scale.set(size*mul/9);
    glow.filters=[new BlurFilter({strength:16,quality:2})];
    projLayer.addChild(glow,s);
    S.projectiles.push({kind,s,glow,x,y,vx,vy,owner:f.side,dmg:dmg*dmgMul,size:size*mul,
      scale:f.comboScale,spin:extra.spin||0,delay:extra.delay||0,shots:0,shotT:.35,t:0,dead:false});
  };
  if(f.c.id==="bass"){
    add("emil","emil",190,f.x+f.facing*130,f.y-205,f.facing*720,0,16,{spin:f.facing*7});
    floater(f.x+f.facing*200,f.y-360,"NON INDULGIAMO OLTRE","#ffffff",28);
  }else if(f.c.id==="momo"){
    add("tank","renault-ft",210,f.x-f.facing*240,GROUND-105,f.facing*430,0,2);
    floater(f.x+f.facing*200,f.y-390,"RENAULT FT!","#ffb020",30);
  }else if(f.c.id==="zechs"){
    add("zaku","zaku",300,f.x+f.facing*150,f.y-250,f.facing*620,26,15);
    floater(f.x+f.facing*210,f.y-390,"LA COMETA ROSSA","#ff5b6a",30);
  }else if(f.c.id==="enigmimmo"){
    add("lettera","lettera",170,f.x+f.facing*130,f.y-215,f.facing*760,0,1,{spin:f.facing*4});
    floater(f.x+f.facing*200,f.y-380,"LETTERA MINATORIA","#d18cff",28);
  }else{
    const n=isSuper?10:6;
    for(let i=0;i<n;i++)
      add("cart","cart-"+(i%6),104,f.x+f.facing*120,f.y-215,f.facing*980,0,3,{spin:f.facing*9,delay:i*.09});
    floater(f.x+f.facing*190,f.y-380,"RESTAURO DEL RETROGAME","#ffd21f",28);
  }
  if(isSuper)ring(f.x+f.facing*140,f.y-220,f.c.accent,240);
}
function updateFighter(f,opp,inp,dt){
  f.flash=Math.max(0,f.flash-dt);
  f.blockT=Math.max(0,f.blockT-dt);
  f.blockStunT=Math.max(0,f.blockStunT-dt);
  f.tauntT=Math.max(0,f.tauntT-dt);
  f.dashCd=Math.max(0,f.dashCd-dt);
  if(f.buffer){f.buffer.t-=dt;if(f.buffer.t<=0)f.buffer=null;}
  const grounded=f.y>=GROUND-1;
  if(!f.attack&&f.chainT>0&&grounded){
    f.chainT-=dt;
    if(f.chainT<=0){f.chainHits=0;f.lastAttack=null;}
  }
  if(!f.attack&&f.hurtT<=0&&!f.ko&&S.phase==="fight")f.facing=opp.x>=f.x?1:-1;
  const awayHeld=f.facing>0?inp.left:inp.right;
  const forwardHeld=f.facing>0?inp.right:inp.left;
  const wasBlocking=f.blocking;
  f.blocking=!!awayHeld&&grounded&&!f.attack&&f.hurtT<=0;
  if(f.blocking&&!wasBlocking){f.backTapAt=S.time;f.parryUsed=false;}
  const incoming=(opp.attack&&Math.abs(opp.x-f.x)<360)||
    S.projectiles.some(p=>p.owner!==f.side&&p.vx!==0&&Math.sign(p.vx)===Math.sign(f.x-p.x)&&Math.abs(p.x-f.x)<380);
  f.blockPose=f.blocking&&(f.blockT>0||f.blockStunT>0||incoming);
  f.crouch=!!inp.crouch&&grounded&&!f.attack;
  if(S.phase==="fight"&&(f.attack||f.chainT>0))queueBuffer(f,inp);

  if(S.phase==="fight"&&!f.ko){
    if(f.confuseT>0)f.confuseT-=dt;
    if(f.dizzyT>0){f.dizzyT-=dt;f.hurtT=Math.max(f.hurtT,.1);}
    if(S.mode==="training"){f.hp=Math.min(f.c.maxHp,f.hp+dt*14);f.energy=100;}
    if(f.hurtT>0){f.hurtT-=dt;}
    else if(f.blockStunT>0){/* blockstun */}
    else if(f.attack){
      f.attackT+=dt; const a=ATK[f.attack];
      if((f.attack==="special"||f.attack==="super")&&!f.spawned&&f.attackT>=(f.attack==="super"?.42:.32)){
        f.spawned=true; spawnSpecial(f,f.attack==="super");
      }
      if(!["special","super"].includes(f.attack)&&!f.hitDone&&f.attackT>=a.from&&f.attackT<=a.to){
        const dx=(opp.x-f.x)*f.facing;
        const vertOk=["sweep","lowfinisher"].includes(f.attack)?Math.abs(opp.y-f.y)<120:Math.abs(opp.y-f.y)<205;
        // throw tech: defender presses throw during startup
        if(f.attack==="throw"&&dx>20&&dx<a.range&&opp.throwTech){
          f.hitDone=true; f.attack=null; f.hurtT=.3; opp.hurtT=0;
          floater((f.x+opp.x)/2,f.y-360,"PRESA SPEZZATA!","#ffffff",28); sfx.block();
        }else if(dx>20&&dx<a.range&&vertOk&&!opp.ko){
          f.hitDone=true;
          applyHit(f,opp,a.dmg,f.attack,f.x+f.facing*(a.range-24),f.y-a.hitY);
        }
      }
      if(f.attack){
        const cancelAt=Math.min(a.dur-.03,a.from+.07);
        if(!(f.buffer&&f.attackT>=cancelAt&&(f.attackHit||f.attackBlocked)&&tryChain(f))){
          if(f.attackT>=a.dur){
            const wasHit=f.attackHit;
            f.attack=null;
            if(wasHit&&f.chainHits>0&&f.chainHits<3){
              f.chainT=.38;
              if(f.buffer&&!chainNext(f,f.buffer))f.buffer=null;
            }else{f.chainHits=0;f.lastAttack=null;f.chainT=0;f.buffer=null;}
          }
        }
      }
    }else{
      let mv=0;
      if(inp.left)mv-=1; if(inp.right)mv+=1;
      if(f.crouch||f.tauntT>0)mv=0;
      // dash / backdash
      if(inp.dashP&&grounded&&f.dashCd<=0&&mv!==0){
        f.dashT=.18; f.dashCd=.42; f.vx=mv*(mv===f.facing?760:580);
        afterimage(f,f.c.accent,.45); sfx.swing();
      }
      if(f.dashT>0){
        f.dashT-=dt; f.trailT-=dt;
        if(f.trailT<=0){f.trailT=.035;afterimage(f,f.c.accent,.32);}
      }else{
        const sp=330*f.c.speed*(grounded?1:.84);
        f.vx=mv*sp;
      }
      if(mv!==0&&grounded)f.walkPhase+=dt*7.5*mv*f.facing;
      if(inp.jumpP&&grounded&&!f.crouch){f.vy=-1120*f.c.jump;f.tauntT=0;sfx.jump();sparks(f.x,GROUND,0xd7dde8,6,150);}
      if(inp.tauntP&&grounded)f.tauntT=.9;
      f.throwTech=!!inp.throwP;
      if(!(f.chainT>0&&f.buffer&&tryChain(f))){
        if(inp.throwP&&grounded)startAttack(f,"throw");
        else if(inp.superP)startAttack(f,"super");
        else if(inp.punchP)startAttack(f,!grounded?"airpunch":(f.crouch?"cpunch":"punch"));
        else if(inp.kickP)startAttack(f,!grounded?"airkick":(f.crouch?"sweep":(forwardHeld?"dashkick":"kick")));
        else if(inp.specialP)startAttack(f,"special");
      }
    }
  }
  if(f.hurtT>0||f.blockStunT>0||f.attack||S.phase!=="fight"){
    if(!f.attack&&(grounded||f.hurtT>0))f.vx*=Math.pow(.0001,dt);
    if(f.attack&&grounded)f.vx*=Math.pow(ATK[f.attack]?.advance?.02:.001,dt);
  }
  f.vy+=2500*dt;
  f.x+=f.vx*dt; f.y+=f.vy*dt;
  if(f.y>=GROUND){f.y=GROUND;f.vy=0;}
  f.x=clamp(f.x,96,W-96);
  f.state=f.ko?"ko":f.hurtT>0?"hurt":f.attack?f.attack:
    f.tauntT>0?"taunt":f.y<GROUND-1?"jump":f.crouch?"crouch":
    Math.abs(f.vx)>25&&grounded?(f.vx*f.facing<0?"walkback":"walk"):"idle";
}
function separate(){
  const [a,b]=S.fighters; if(!a||!b||a.ko||b.ko)return;
  const d=b.x-a.x,min=112;
  if(Math.abs(d)<min&&Math.abs(a.y-b.y)<190){
    const push=(min-Math.abs(d))/2*(d>=0?1:-1);
    a.x=clamp(a.x-push,96,W-96); b.x=clamp(b.x+push,96,W-96);
  }
}
function updateProjectiles(dt){
  for(const p of S.projectiles){
    if(p.delay>0){p.delay-=dt;p.s.visible=false;p.glow.visible=false;continue;}
    p.s.visible=true;p.glow.visible=true;
    p.t+=dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
    if(p.kind==="tank"&&p.shots<2){
      p.shotT-=dt;
      if(p.shotT<=0){
        p.shotT=.42;p.shots++;
        const att=S.fighters[p.owner];
        const s=new Sprite(tex.dot); s.tint=0xffb020; s.blendMode="add"; s.anchor.set(.5); s.scale.set(2.6);
        const glow=new Sprite(tex.dot); glow.tint=0xffb020; glow.alpha=.4; glow.blendMode="add"; glow.anchor.set(.5); glow.scale.set(7);
        projLayer.addChild(glow,s);
        S.projectiles.push({kind:"shell",s,glow,x:p.x+Math.sign(p.vx)*190,y:p.y-52,
          vx:Math.sign(p.vx)*980,vy:-40,owner:p.owner,dmg:10*(p.scale||1),size:64,scale:1,spin:0,delay:0,t:0,dead:false});
        sparks(p.x+Math.sign(p.vx)*200,p.y-52,0xffb020,14,420); sfx.kick();
      }
    }
    p.s.position.set(p.x,p.y); p.glow.position.set(p.x,p.y);
    if(p.spin)p.s.rotation+=p.spin*dt;
    if(Math.random()<.85)sparks(p.x,p.y,S.fighters[p.owner].c.accent,1,90);
    const def=S.fighters[1-p.owner],att=S.fighters[p.owner];
    if(!p.dead&&def&&!def.ko&&Math.abs(p.x-def.x)<p.size*.42){
      const top=def.y-(def.crouch?195:308);
      if(p.y>top&&p.y<def.y-10){
        p.dead=true;
        applyHit(att,def,p.dmg*(p.scale||1),p.kind==="lettera"?"lettera":"special",p.x,p.y);
      }
    }
  }
  const alive=S.projectiles.filter(p=>!p.dead&&!p.delay);
  for(let i=0;i<alive.length;i++)for(let j=i+1;j<alive.length;j++){
    const a=alive[i],b=alive[j];
    if(a.owner!==b.owner&&Math.abs(a.x-b.x)<54&&Math.abs(a.y-b.y)<60){
      a.dead=b.dead=true;
      sparks((a.x+b.x)/2,a.y,0xffffff,26,540); ring((a.x+b.x)/2,a.y,0xffffff,110); sfx.block();
    }
  }
  for(const p of S.projectiles) if(p.dead||p.x<-320||p.x>W+320||p.y>H+200){p.s.destroy();p.glow.destroy();}
  S.projectiles=S.projectiles.filter(p=>!p.dead&&p.x>=-320&&p.x<=W+320&&p.y<=H+200);
}

/* ---------------- Rendering ---------------- */
function frameFor(f){
  const A=f.c.anim;
  if(f.ko)return A.ko[0];
  if(f.winPose)return A.win[0];
  if(f.hurtT>0)return A.hurt[Math.floor(S.time*9)%A.hurt.length];
  if(f.attack){
    const frames=A[ANIM_ALIAS[f.attack]||f.attack]||A.punch;
    const a=ATK[f.attack];
    let idx=clamp(Math.floor(f.attackT/a.dur*frames.length),0,frames.length-1);
    if(["punch2","cpunch2","retreatpunch"].includes(f.attack))idx=frames.length-1-idx;
    return frames[idx];
  }
  if(f.crouch&&f.y>=GROUND-1)return A.crouch[0];
  if(f.blockPose||f.blockT>0)return A.block[0];
  if(f.tauntT>0)return A.taunt[0];
  if(f.y<GROUND-1)return A.jump.length===1?A.jump[0]:(f.vy<0?A.jump[0]:A.jump[A.jump.length-1]);
  if(f.state==="walk"||f.state==="walkback"){
    const n=A.walk.length;
    return A.walk[((Math.floor(f.walkPhase)%n)+n)%n];
  }
  return A.idle[Math.floor(S.time*5+f.side*2)%A.idle.length];
}
function drawStage(){
  const st=STAGES[S.stageIdx];
  stageSprite.texture=tex["stage_"+st.id];
  stageSprite.tint=st.tint;
  const tw=stageSprite.texture.width, th=stageSprite.texture.height;
  const scale=Math.max((W+90)/tw,H/th);
  stageSprite.scale.set(scale);
  const mid=S.fighters.length===2?(S.fighters[0].x+S.fighters[1].x)/2:W/2;
  const par=clamp((mid-W/2)*-.045,-42,42);
  stageSprite.position.set((W-tw*scale)/2+par,(H-th*scale)/2);
  stageShade.clear()
    .rect(0,H-120,W,120).fill({color:0x05050c,alpha:.42})
    .rect(0,GROUND+8,W,3).fill({color:0xffffff,alpha:.14});
}
function drawFighter(f){
  const mirror=f.side===1&&S.fighters[0]&&S.fighters[0].charIdx===f.charIdx;
  const {texture,ax,w}=frameTexture(f.c.id,frameFor(f),mirror);
  for(const spr of [f.sprite,f.glow]){
    spr.texture=texture;
    spr.anchor.set(ax/w,1);
    spr.position.set(0,0);
    spr.scale.set(f.facing*f.c.scale,f.c.scale);
  }
  f.sprite.tint=f.flash>0?0xffffff:0xffffff;
  f.sprite.alpha=f.flash>0?.75:1;
  const charging=f.attack==="special"||f.attack==="super"||f.dashT>0;
  f.glow.tint=f.c.accent;
  f.glow.alpha+= ((charging?.55:0)-f.glow.alpha)*.25;
  f.root.position.set(f.x,f.y);
  f.shadow.alpha=clamp(.42-(GROUND-f.y)/900,.1,.42);
  f.shadow.scale.set(clamp(1-(GROUND-f.y)/1100,.45,1),1);
  f.shield.clear();
  if((f.blockPose||f.blockT>0)&&!f.ko){
    const col=f.blockT>0?0x7cfc98:0x54d8ff;
    f.shield.arc(f.facing*30,-190,104,f.facing>0?-.95:Math.PI-.95,f.facing>0?.95:Math.PI+.95)
      .stroke({width:6,color:col,alpha:.9});
  }
  if(f.dizzyT>0&&!f.ko){
    for(let i=0;i<3;i++){
      const a=S.time*4+i*2.1;
      f.shield.star(Math.cos(a)*52,-352+Math.sin(a)*10,5,13,6).fill(0xffd21f);
    }
  }
}
function drawHitboxes(){
  hitboxG.clear();
  if(!S.showHitbox||S.mode!=="training")return;
  for(const f of S.fighters){
    hitboxG.rect(f.x-56,f.y-(f.crouch?195:308),112,f.crouch?195:308)
      .stroke({width:2,color:0x33ddff,alpha:.9});
    if(f.attack&&ATK[f.attack].range){
      const a=ATK[f.attack];
      const active=f.attackT>=a.from&&f.attackT<=a.to;
      const x=f.facing>0?f.x+20:f.x-a.range;
      hitboxG.rect(x,f.y-a.hitY-55,a.range-20,110)
        .fill({color:active?0xff2233:0xffb020,alpha:active?.28:.12})
        .stroke({width:2,color:active?0xff2233:0xffb020,alpha:.95});
    }
  }
}
function updateHud(){
  if(S.fighters.length!==2)return;
  S.fighters.forEach((f,i)=>{
    f.dhp+=(f.hp-f.dhp)*.08;
    if(Math.abs(f.hp-f.dhp)<.2)f.dhp=f.hp;
    $("hp"+i).style.width=clamp(f.hp/f.c.maxHp*100,0,100)+"%";
    $("ghost"+i).style.width=clamp(f.dhp/f.c.maxHp*100,0,100)+"%";
    $("en"+i).style.width=clamp(f.energy,0,100)+"%";
    $("wins"+i).textContent="●".repeat(S.wins[i]);
    $("combo"+i).textContent=S.combo[i]>=2?S.combo[i]+" COLPI!":"";
  });
  $("timer").textContent=S.mode==="training"?"∞":Math.max(0,Math.ceil(S.timer));
  if(S.mode==="training"){
    const f=S.fighters[0];
    $("training").textContent=
      `ALLENAMENTO — B: hitbox ${S.showHitbox?"ON":"OFF"}\nUltima mossa: ${S.lastMove}\n`+
      `Combo: ${S.combo[0]} colpi • Energia infinita • Vita si rigenera`;
  }
}

/* ---------------- Menus (DOM overlay) ---------------- */
const overlay=$("overlay"), panel=$("panel");
function hideOverlay(){overlay.classList.add("hidden");}
function showOverlay(html){panel.innerHTML=html;overlay.classList.remove("hidden");}
function showTitle(){
  S.screen="title"; S.phase="title";
  $("hud").classList.add("hidden");
  clearFighters(); S.stageIdx=0; drawStage();
  playTrack("assets/musica.mp3");
  showOverlay(`
    <h1>AKIBA BRAWLERS <span style="color:#ffb020">ALPHA</span></h1>
    <p>Il laboratorio sperimentale: motore PixiJS/WebGL, combo universali, dash, presa,
       parata perfetta, super ed effetti GPU. L'originale resta dov'è: qui si sperimenta.</p>
    <div class="menu">
      <button data-mode="arcade">ARCADE<small>Scala 5 avversari, finale mirror</small></button>
      <button data-mode="cpu">VS CPU<small>Una sfida singola contro il computer</small></button>
      <button data-mode="2p">2 GIOCATORI<small>Due lottatori sulla stessa tastiera</small></button>
      <button data-mode="training">ALLENAMENTO<small>Vita ed energia infinite, hitbox e frame data</small></button>
      <button data-mode="cpucpu">CPU VS CPU<small>Guarda le CPU picchiarsi da sole</small></button>
    </div>
    <div class="row" id="diffRow">
      ${Object.entries(DIFFICULTY).map(([k,v])=>`<button data-diff="${k}" class="${S.difficulty===k?"on":""}">${v.label}</button>`).join("")}
    </div>`);
  panel.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
    audioInit(); sfx.confirm();
    S.mode=b.dataset.mode; S.arcade=null;
    showSelect(0);
  });
  panel.querySelectorAll("[data-diff]").forEach(b=>b.onclick=()=>{
    S.difficulty=b.dataset.diff; sfx.select(); showTitle();
  });
}
function charCard(c,i,sel){
  const pow=Math.round(c.power*100), spd=Math.round(c.speed*100);
  return `<button class="card ${sel?"sel":""}" data-char="${i}" style="border-top:5px solid ${c.accentCss}">
    <img src="${c.portrait}" alt="${c.name}"><b>${c.name}</b><span>${c.title}</span>
    <span>Speciale: ${c.special}<br>Super: ${c.super}</span>
    <span class="stats">VITA ${c.maxHp} • POTENZA ${pow} • VELOCITÀ ${spd}</span></button>`;
}
function showSelect(step){
  S.screen="select";
  playTrack("assets/musica-selezione.mp3");
  const who=S.mode==="arcade"||step===0?"Scegli il tuo lottatore":(S.mode==="2p"?"Giocatore 2: scegli il lottatore":"Scegli l'avversario");
  showOverlay(`<h2>${who}</h2><p>${step===0?"":CHARS[S.chosen[0]].name+" è pronto. "}Ogni lottatore ha speciale e super proprie.</p>
    <div class="cards">${CHARS.map((c,i)=>charCard(c,i,false)).join("")}</div>
    <div class="row"><button id="backBtn">← MENU</button>${step===1&&S.mode!=="2p"?'<button id="randBtn">🎲 AVVERSARIO A CASO</button>':""}</div>`);
  panel.querySelectorAll("[data-char]").forEach(b=>b.onclick=()=>{
    audioInit(); sfx.confirm();
    const i=+b.dataset.char;
    if(S.mode==="arcade"){
      S.chosen[0]=i;
      const others=CHARS.map((c,j)=>j).filter(j=>j!==i).sort(()=>Math.random()-.5);
      S.arcade={step:0,order:[...others,i]};
      S.chosen[1]=S.arcade.order[0];
      showStageSelect();
    }else if(step===0){ S.chosen[0]=i; showSelect(1); }
    else { S.chosen[1]=i; showStageSelect(); }
  });
  $("backBtn").onclick=()=>showTitle();
  const rb=$("randBtn");
  if(rb)rb.onclick=()=>{S.chosen[1]=Math.floor(Math.random()*CHARS.length);showStageSelect();};
}
function showStageSelect(){
  S.screen="stage";
  showOverlay(`<h2>Scegli lo stage</h2><p>${CHARS[S.chosen[0]].name} VS ${CHARS[S.chosen[1]].name}</p>
    <div class="cards">${STAGES.map((st,i)=>`
      <button class="card stage" data-stage="${i}"><img src="${st.file}" alt="${st.name}">
      <b>${st.name}</b><span>${st.sub}<br>${st.desc}</span></button>`).join("")}</div>
    <div class="row"><button id="backBtn">← PERSONAGGI</button><button id="randStage">🎲 A CASO</button></div>`);
  panel.querySelectorAll("[data-stage]").forEach(b=>b.onclick=()=>{
    audioInit(); sfx.confirm(); S.stageIdx=+b.dataset.stage;
    startMatch(S.chosen[0],S.chosen[1],S.mode);
  });
  $("backBtn").onclick=()=>showSelect(0);
  $("randStage").onclick=()=>{S.stageIdx=Math.floor(Math.random()*STAGES.length);startMatch(S.chosen[0],S.chosen[1],S.mode);};
}
function showVersus(){
  const [a,b]=S.chosen, st=STAGES[S.stageIdx];
  showOverlay(`
    <h2>${st.name} <span style="color:#9fb0c3;font-size:.65em">${st.sub}</span></h2>
    <div class="cards" style="grid-template-columns:1fr auto 1fr;align-items:center">
      ${charCard(CHARS[a],a,true)}
      <div style="font-size:54px;font-weight:900;font-style:italic;color:#ff2233">VS</div>
      ${charCard(CHARS[b],b,true)}
    </div>
    <p>“${CHARS[a].quote}” — “${CHARS[b].quote}”</p>
    <div class="row"><button id="fightBtn">COMBATTI!</button></div>`);
  $("fightBtn").onclick=()=>{audioInit();startRound();};
}
function showMatchEnd(){
  const w=CHARS[S.chosen[S.winner]];
  const arcadeNext=S.mode==="arcade"&&S.winner===0&&S.arcade&&S.arcade.step<S.arcade.order.length-1;
  showOverlay(`
    <h1>${w.name} VINCE!</h1>
    <p>“${w.quote}”</p>
    <div class="menu">
      ${arcadeNext?'<button id="nextBtn">PROSSIMA TAPPA ARCADE →</button>':""}
      <button id="rematchBtn">RIVINCITA</button>
      <button id="selectBtn">CAMBIA LOTTATORI</button>
      <button id="menuBtn">MENU PRINCIPALE</button>
    </div>`);
  if(arcadeNext)$("nextBtn").onclick=()=>{
    S.arcade.step++; S.chosen[1]=S.arcade.order[S.arcade.step];
    S.stageIdx=Math.floor(Math.random()*STAGES.length);
    startMatch(S.chosen[0],S.chosen[1],"arcade");
  };
  $("rematchBtn").onclick=()=>startMatch(S.chosen[0],S.chosen[1],S.mode);
  $("selectBtn").onclick=()=>showSelect(0);
  $("menuBtn").onclick=()=>showTitle();
}

/* ---------------- Main loop ---------------- */
function step(dtReal){
  dtReal=clamp(dtReal,0,.05);
  pollPads();
  if(pressed.has("KeyM"))toggleMute();
  if(S.screen==="fight"&&pressed.has("KeyP")&&S.phase!=="matchEnd")S.paused=!S.paused;
  if(pressed.has("KeyQ")&&(S.screen==="fight"||S.screen==="versus")){showTitle();pressed.clear();return;}
  if(S.mode==="training"&&pressed.has("KeyB"))S.showHitbox=!S.showHitbox;
  if(S.paused){pressed.clear();return;}

  let dt=dtReal;
  if(S.hitstop>0){S.hitstop-=dtReal;dt*=.07;}
  if(S.slow>0){S.slow-=dtReal;dt*=.38;}
  S.time+=dt;
  S.shake=Math.max(0,S.shake-dtReal*34);
  S.flash=Math.max(0,S.flash-dtReal*1.6);
  for(let i=0;i<2;i++){S.comboT[i]-=dt;if(S.comboT[i]<=0)S.combo[i]=0;}

  if(S.screen==="versus"){
    S.phaseT+=dt;
    if(S.phaseT>2.6||pressed.has("Enter"))startRound();
  }else if(S.screen==="fight"){
    S.phaseT+=dt;
    if(S.phase==="intro"){
      if(S.phaseT>1.02&&$("announce").textContent!=="FIGHT!")announce("FIGHT!");
      if(S.phaseT>1.55){S.phase="fight";S.phaseT=0;$("announce").textContent="";}
    }else if(S.phase==="fight"){
      if(S.mode!=="training"){
        S.timer-=dt;
        if(S.timer<=0){S.timer=0;endRound(S.fighters[0].hp>=S.fighters[1].hp?0:1,false);}
      }
    }else if(S.phase==="roundEnd"){
      if(S.phaseT>2.7){
        if(S.wins[S.winner]>=2){
          S.phase="matchEnd";S.phaseT=0;$("announce").textContent="";
          const loser=S.fighters[1-S.winner],winner=S.fighters[S.winner];
          loser.y=GROUND;loser.vx=loser.vy=0;winner.vx=winner.vy=0;
          showMatchEnd();
        }else{S.round++;startRound();}
      }
    }
    if(S.fighters.length===2){
      const empty={left:false,right:false,jump:false,crouch:false,leftP:false,rightP:false,jumpP:false,crouchP:false,punchP:false,kickP:false,specialP:false,superP:false,throwP:false,dashP:false,tauntP:false};
      const inp0=S.phase==="fight"?getInput(0,dt):empty;
      const inp1=S.phase==="fight"?getInput(1,dt):empty;
      updateFighter(S.fighters[0],S.fighters[1],inp0,dt);
      if(S.phase==="fight"||S.phase==="roundEnd")updateFighter(S.fighters[1],S.fighters[0],inp1,dt);
      separate();
      updateProjectiles(dt);
    }
  }
  updateFx(dt);
  drawStage();
  for(const f of S.fighters)drawFighter(f);
  drawHitboxes();
  updateHud();
  // camera shake + impact flash (GPU layers)
  world.position.set(rnd(-S.shake,S.shake),rnd(-S.shake,S.shake)*.6);
  flashG.clear();
  if(S.flash>0)flashG.rect(0,0,W,H).fill({color:0xffffff,alpha:S.flash*.55});
  pressed.clear();
}
function toggleMute(){
  muted=!muted;
  $("btnSound").textContent="AUDIO: "+(muted?"OFF":"ON");
  bgm.muted=muted;
  if(master)master.gain.value=muted?0:.5;
  if(!muted)bgm.play().catch(()=>{});
}
$("btnSound").onclick=()=>{audioInit();toggleMute();};
$("btnPause").onclick=()=>{audioInit();setKey("KeyP",true);setTimeout(()=>setKey("KeyP",false),60);};
$("btnFull").onclick=()=>{const w=$("wrap");if(w.requestFullscreen)w.requestFullscreen();};
$("btnMenu").onclick=()=>showTitle();
window.addEventListener("pointerdown",()=>{audioInit();if(!muted)bgm.play().catch(()=>{});},{once:true});

await loadAssets();
showTitle();
app.ticker.add(ticker=>step(ticker.deltaMS/1000));
window.AKIBA_ALPHA={S,CHARS,STAGES,ATK,startMatch,startRound,showTitle};
