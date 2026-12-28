import { Application, Assets, Container, Sprite, Graphics, Text, Texture, Rectangle, ColorMatrixFilter } from "pixi.js";
import { W, H, GROUND, CHARS, STAGES, ATK, ANIM_ALIAS, DIFFICULTY } from "./data.js?v=0.3.2";
import { chainNext, comboScale, isHeavy, hurtDuration, pushback, isPerfectParry } from "./combat.js?v=0.3.2";

const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const rnd = (a,b)=>a+Math.random()*(b-a);
const $ = id=>document.getElementById(id);

/* ---------------- Audio ---------------- */
let AC=null, master=null, muted=false;
function audioInit(){
  if(AC) { if(AC.state==="suspended") AC.resume(); return; }
  try{
    AC=new (window.AudioContext||window.webkitAudioContext)();
    master=AC.createGain(); master.gain.value=.5;
    const comp=AC.createDynamicsCompressor(); master.connect(comp); comp.connect(AC.destination);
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
let noiseBuf=null;
function noise(dur,vol=.2,freq=900){
  if(!AC||muted)return;
  if(!noiseBuf){
    noiseBuf=AC.createBuffer(1,AC.sampleRate,AC.sampleRate);
    const d=noiseBuf.getChannelData(0);
    for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1;
  }
  const src=AC.createBufferSource(); src.buffer=noiseBuf; src.loop=true;
  const f=AC.createBiquadFilter(); f.type="bandpass"; f.frequency.value=freq;
  const g=AC.createGain();
  g.gain.setValueAtTime(vol,AC.currentTime); g.gain.exponentialRampToValueAtTime(.001,AC.currentTime+dur);
  src.connect(f); f.connect(g); g.connect(master); src.start(); src.stop(AC.currentTime+dur);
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
const bgm=new Audio("assets/musica.mp3"); bgm.loop=true; bgm.volume=.18; bgm.preload="metadata";
let currentTrack="assets/musica.mp3";
function playTrack(src){
  if(currentTrack!==src){ currentTrack=src; bgm.src=src; }
  if(!muted&&bgm.paused) bgm.play().catch(()=>{});
}
const VOICES={};
["round1","round2","round3","fight","ko","tempo","versus","titolo","scegli-eroe","scegli-livello","arcade"].forEach(n=>{
  const a=new Audio(`assets/voci/${n}.mp3`); a.preload="metadata"; VOICES[n]=a;
});
function voice(n){ const a=VOICES[n]; if(!a||muted)return; try{a.currentTime=0;a.play().catch(()=>{});}catch(e){} }

/* ---------------- State ---------------- */
const S={
  screen:"title", mode:"cpu", difficulty:"normale",
  chosen:[0,2], stageIdx:0, fighters:[], projectiles:[],
  phase:"intro", phaseT:0, round:1, wins:[0,0], timer:60, winner:-1,
  time:0, hitstop:0, slow:0, shake:0, flash:0, paused:false,
  combo:[0,0], comboT:[0,0], arcade:null, showHitbox:false, lastMove:"—", cutin:null, introT:0, maidExcite:0, titleStage:0, titlePrev:-1, titleAt:0, stageFxFor:"",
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
window.addEventListener("blur",()=>{keys.clear();});
document.addEventListener("visibilitychange",()=>{
  if(document.hidden){keys.clear(); if(!bgm.paused)bgm.pause();}
});
const touchCount={};
document.querySelectorAll(".tbtn").forEach(b=>{
  const code=b.dataset.code;
  const on=e=>{e.preventDefault();audioInit();
    try{b.setPointerCapture(e.pointerId);}catch(err){}
    touchCount[code]=(touchCount[code]||0)+1;
    b.classList.add("held");setKey(code,true);};
  const off=e=>{e.preventDefault();
    touchCount[code]=Math.max(0,(touchCount[code]||1)-1);
    if(touchCount[code]===0){b.classList.remove("held");setKey(code,false);}};
  b.addEventListener("pointerdown",on); b.addEventListener("pointerup",off);
  b.addEventListener("pointercancel",off); b.addEventListener("pointerleave",off);
  b.addEventListener("contextmenu",e=>e.preventDefault());
});

/* ---------------- Pixi setup ---------------- */
const app=new Application();
const coarsePointer=window.matchMedia&&window.matchMedia("(pointer:coarse)").matches;
await app.init({ width:W, height:H, background:0x0d0d14,
  antialias:!coarsePointer, preference:"webgl",
  resolution:Math.min(window.devicePixelRatio||1,1.5), autoDensity:true });
$("stage").appendChild(app.canvas);

const world=new Container(), fxLayer=new Container(), uiLayer=new Container();
app.stage.addChild(world,fxLayer,uiLayer);
const stageSprite=new Sprite(); world.addChild(stageSprite);
const stagePrevSprite=new Sprite(); stagePrevSprite.alpha=0; world.addChild(stagePrevSprite);
const stageAnimLayer=new Container(); world.addChild(stageAnimLayer);
const npcLayer=new Container(); world.addChild(npcLayer);
const stageShade=new Graphics(); world.addChild(stageShade);
const rainLayer=new Container(); world.addChild(rainLayer);
const fighterLayer=new Container(); world.addChild(fighterLayer);
const projLayer=new Container(); world.addChild(projLayer);
const fgLayer=new Container(); world.addChild(fgLayer);
const hitboxG=new Graphics(); world.addChild(hitboxG);
const flashG=new Graphics(); uiLayer.addChild(flashG);
const vignette=new Graphics(); uiLayer.addChild(vignette);
vignette.rect(0,0,W,70).fill({color:0x000000,alpha:.28})
        .rect(0,H-70,W,70).fill({color:0x000000,alpha:.34});

const tex={};
async function loadAssets(){
  const files={
    sprites:"assets/sprites.webp", mirror:"assets/sprites-mirror.webp",
  };
  for(const st of STAGES) files["stage_"+st.id]=st.file;
  Object.assign(files,{
    intro:"assets/intro-aislop-v2.png", maids:"assets/maids-v2.png",
    torre:"assets/stages/den-den-town-torre.png",
    npc:"assets/stages/kabukicho-npc.png", kiryu:"assets/stages/kabukicho-kiryu.png",
    majima:"assets/stages/kabukicho-majima.png",
    odaibaCrowd:"assets/stages/odaiba-folla.png",
    akiba0:"assets/stages/akihabara-0.jpg", akiba1:"assets/stages/akihabara-1.jpg", akiba2:"assets/stages/akihabara-2.jpg",
  });
  for(const c of CHARS) files["eyes_"+c.id]=c.eyes;
  for(const id of ["zaku","emil","renault-ft","lettera","cart-0","cart-1","cart-2","cart-3","cart-4","cart-5"])
    files["spec_"+id]=`assets/specials/${id}.png`;
  const entries=Object.entries(files);
  let done=0;
  const bar=$("loadBar"), pct=$("loadPct");
  await Promise.all(entries.map(async([k,src])=>{
    tex[k]=await Assets.load(src);
    done++;
    const p=Math.round(done/(entries.length+2)*100);
    if(bar)bar.style.width=p+"%";
    if(pct)pct.textContent=p+"%";
  }));
  [tex.atlas,tex.atlasMirror]=await Promise.all([
    fetch("assets/atlas.json").then(r=>r.json()),
    fetch("assets/atlas-mirror.json").then(r=>r.json()),
  ]);
  if(bar)bar.style.width="100%";
  if(pct)pct.textContent="100%";
  // radial-gradient dot for particles/glows (no hard-edged discs)
  const cv=document.createElement("canvas"); cv.width=cv.height=128;
  const cx=cv.getContext("2d");
  const grad=cx.createRadialGradient(64,64,0,64,64,64);
  grad.addColorStop(0,"rgba(255,255,255,1)");
  grad.addColorStop(.4,"rgba(255,255,255,.55)");
  grad.addColorStop(1,"rgba(255,255,255,0)");
  cx.fillStyle=grad; cx.fillRect(0,0,128,128);
  tex.dot=Texture.from(cv);
}
const frameTexCache=new Map();
function frameTexture(charId,frame,mirror){
  const key=(mirror?"m|":"n|")+charId+"|"+frame;
  let hit=frameTexCache.get(key);
  if(hit)return hit;
  const atlas=mirror?tex.atlasMirror:tex.atlas;
  const base=mirror?tex.mirror:tex.sprites;
  const fr=atlas[`${charId}_${frame}`]||atlas[`${charId}_0`];
  const [x,y,w,h,ax]=fr;
  hit={ texture:new Texture({source:base.source,frame:new Rectangle(x,y,w,h)}), ax, w, h };
  frameTexCache.set(key,hit);
  return hit;
}

/* ---------------- Fighters ---------------- */
function makeFighter(charIdx,side){
  const c=CHARS[charIdx];
  const root=new Container();
  const shadow=new Graphics().ellipse(0,14,96,15).fill({color:0x000000,alpha:.52});
  const glow=new Sprite(); glow.alpha=0; glow.blendMode="add"; glow.visible=false;
  const sprite=new Sprite();
  const shield=new Graphics();
  root.addChild(shadow,glow,sprite,shield);
  fighterLayer.addChild(root);
  return {
    charIdx,c,side,root,sprite,glow,shadow,shield,
    x:side===0?340:940,y:GROUND,vx:0,vy:0,facing:side===0?1:-1,
    hp:c.maxHp,dhp:c.maxHp,energy:25,state:"idle",
    attack:null,attackT:0,hitDone:false,spawned:false,attackHit:false,attackBlocked:false,
    hurtT:0,blockT:0,blockStunT:0,blocking:false,blockPose:false,crouch:false,
    walkPhase:0,ko:false,winPose:false,tauntT:0,flash:0,
    chainHits:0,chainT:0,lastAttack:null,buffer:null,comboScale:1,
    dashT:0,dashCd:0,backTapAt:-9,parryUsed:false,confuseT:0,dizzyT:0,dmgWindow:0,
    aiT:0,aiPlan:"approach",aiChainDecided:false,aiChainTDecided:false,throwTechAt:-9,prevBusy:false,trailT:0,landT:0,prevVy:0,
  };
}
function clearFighters(){
  for(const f of S.fighters) f.root.destroy({children:true});
  S.fighters=[];
  for(const p of S.projectiles){p.s.destroy();p.glow.destroy();}
  S.projectiles=[];
  for(const p of particles)p.s.destroy();
  for(const a of afterimages)a.s.destroy();
  for(const r of rings)r.g.destroy();
  for(const f of floaters)f.t.destroy();
  particles.length=0; afterimages.length=0; rings.length=0; floaters.length=0;
  if(S.cutin){S.cutin.band.destroy({children:true});S.cutin=null;}
}
async function ensureStageAssets(){
  const st=STAGES[S.stageIdx];
  if(st.id==="odaiba"&&!tex.odaibaSheet){
    const load=$("loading"); load.classList.remove("hidden");
    $("loadTitle").textContent="CARICAMENTO STAGE…";
    try{ tex.odaibaSheet=await Assets.load("assets/stages/odaiba-sheet.jpg"); }
    catch(e){ /* si gioca con lo stage statico */ }
    load.classList.add("hidden");
  }
}
function startMatch(p1,p2,mode){
  S.mode=mode; S.chosen=[p1,p2]; S.wins=[0,0]; S.round=1; S.winner=-1;
  clearFighters();
  S.fighters=[makeFighter(p1,0),makeFighter(p2,1)];
  S.combo=[0,0]; S.comboT=[0,0]; S.lastMove="—";
  S.screen="versus"; S.phase="versus"; S.phaseT=0;
  playTrack(CHARS[Math.random()<.5?p1:p2].theme);
  voice("versus");
  showVersus();
}
function startRound(){
  const energy=S.fighters.map(f=>Math.max(25,f.energy));
  const chosen=S.chosen;
  clearFighters();
  S.fighters=[makeFighter(chosen[0],0),makeFighter(chosen[1],1)];
  S.fighters[0].energy=energy[0]; S.fighters[1].energy=energy[1];
  if(S.mode==="training"){ S.fighters.forEach(f=>f.energy=100); }
  S.combo=[0,0]; S.comboT=[0,0]; S.timer=60; S.fightAnnounced=false; S.lastMove="—";
  if(S.cutin){S.cutin.band.destroy({children:true});S.cutin=null;} S.phase="intro"; S.phaseT=0; S.screen="fight"; S.paused=false;
  hideOverlay(); $("hud").classList.remove("hidden");
  $("name0").textContent=CHARS[chosen[0]].name;
  $("name1").textContent=CHARS[chosen[1]].name;
  $("training").classList.toggle("hidden",S.mode!=="training");
  announce("ROUND "+S.round);
}
function announce(txt){
  const img=$("announceImg");
  const key=txt==="ROUND 1"?"round1":txt==="ROUND 2"?"round2":txt==="ROUND 3"?"round3":
            txt==="FIGHT!"?"fight":txt==="K.O.!"?"ko":txt==="TEMPO!"?"tempo":"";
  if(key&&img){img.src=`assets/annunci/${key}.png`;img.classList.remove("pop");void img.offsetWidth;img.classList.add("pop");
    $("announce").textContent="";}
  else{$("announce").textContent=txt;if(img)img.classList.remove("pop");}
  voice(txt==="ROUND 1"?"round1":txt==="ROUND 2"?"round2":txt==="ROUND 3"?"round3":
        txt==="FIGHT!"?"fight":txt==="K.O.!"?"ko":txt==="TEMPO!"?"tempo":"");
}

/* ---------------- Effects (GPU) ---------------- */
const particles=[], afterimages=[], rings=[], floaters=[];
function sparks(x,y,color,n=16,power=520){
  if(particles.length>240)return;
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
  for(const a of afterimages){ a.age+=dt; a.s.alpha*=Math.pow(.0005,dt); }
  for(let i=afterimages.length-1;i>=0;i--) if(afterimages[i].age>=afterimages[i].life){afterimages[i].s.destroy();afterimages.splice(i,1);}
  for(const r of rings){
    r.t+=dt; const k=r.t/r.life;
    r.g.clear().circle(0,0,14+k*r.maxR).stroke({width:7*(1-k)+1,color:r.color,alpha:.85*(1-k)});
  }
  for(let i=rings.length-1;i>=0;i--) if(rings[i].t>=rings[i].life){rings[i].g.destroy();rings.splice(i,1);}
  for(const f of floaters){ f.age+=dt; f.t.y-=52*dt; f.t.alpha=clamp(1-f.age/f.life,0,1); }
  for(let i=floaters.length-1;i>=0;i--) if(floaters[i].age>=floaters[i].life){floaters[i].t.destroy();floaters.splice(i,1);}
  // rain (persistent Graphics, redrawn in place)
  const st=STAGES[S.stageIdx];
  if(!updateFx.rainG){updateFx.rainG=new Graphics();rainLayer.addChild(updateFx.rainG);}
  const g=updateFx.rainG; g.clear();
  if(st && st.rain && S.screen==="fight"){
    const n=Math.floor(90*st.rain);
    for(let i=0;i<n;i++){
      const x=(i*173+S.time*420)%(W+80)-40, y=(i*97+S.time*980)%H;
      g.moveTo(x,y).lineTo(x-7,y+22).stroke({width:2,color:0xbfe0ff,alpha:.35});
    }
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
  const perSec=rate=>Math.random()<1-Math.exp(-rate*dt);
  const press=new Set();
  const toward=dir>0?"right":"left", away=dir>0?"left":"right";
  const out=()=>({left:held.left,right:held.right,jump:held.jump,crouch:held.crouch,
    leftP:false,rightP:false,jumpP:press.has("jump"),crouchP:false,
    punch:false,kick:false,special:false,super:false,throw:false,dash:false,taunt:false,tauntP:false,
    punchP:press.has("punch"),kickP:press.has("kick"),specialP:press.has("special"),
    superP:press.has("super"),throwP:press.has("throw"),dashP:press.has("dash")});
  if(!f.buffer&&f.attack&&f.attackHit&&f.chainHits>0&&f.chainHits<3&&!f.aiChainDecided){
    f.aiChainDecided=true;
    if(Math.random()>=diff.chain){/* niente chain stavolta */}
    else{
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
  }
  if(!f.buffer&&!f.attack&&f.chainT>0&&f.chainHits>0&&f.chainHits<3&&f.hurtT<=0&&!f.aiChainTDecided){
    f.aiChainTDecided=true;
    if(Math.random()<diff.chain){press.add(f.lastAttack==="punch2"?"kick":"punch"); return out();}
  }
  if(f.aiPlan==="approach"){ held[toward]=true;
    if(dist>235&&dist<370&&!f.attack&&f.hurtT<=0&&perSec(.35))press.add("kick");
    if(dist>430&&perSec(.25))press.add("dash"); }
  else if(f.aiPlan==="retreat")held[away]=true;
  else if(f.aiPlan==="block"){held[away]=true;if(Math.random()<.3)held.crouch=true;}
  else if(f.aiPlan==="jumpin"){held[toward]=true;
    if(f.y>=GROUND-1&&perSec(2.2))press.add("jump");
    if(f.y<GROUND-60&&dist<300&&perSec(3))press.add("kick");}
  else if(f.aiPlan==="attack"||f.aiPlan==="lowattack"||f.aiPlan==="throw"){
    if(dist>215)held[toward]=true;
    else if(!f.attack&&f.hurtT<=0){
      if(f.aiPlan==="throw"&&dist<150)press.add("throw");
      else if(f.aiPlan==="lowattack"){held.crouch=true;press.add(Math.random()<.5?"punch":"kick");}
      else press.add(dist>185?"kick":(Math.random()<.56?"punch":"kick"));
      f.aiPlan="approach"; f.aiT=rnd(.42,.78)/diff.aggression;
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
    sw("left","right"); sw("jump","crouch"); sw("jumpP","crouchP"); sw("punchP","kickP");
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
      [m.throw]:b(10),[m.dash]:b(6),[m.taunt]:b(4),
      Enter:b(1),Escape:b(0),KeyP:b(9)};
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
    if(!["special","super","lettera"].includes(kind)&&isPerfectParry(def,S.time)){
      def.parryUsed=true; def.blockT=.3; def.energy=clamp(def.energy+14,0,100);
      att.hurtT=Math.max(att.hurtT,.3); att.attack=null; att.buffer=null; att.chainHits=0;
      S.slow=Math.max(S.slow,.3); S.flash=Math.max(S.flash,.35);
      floater(def.x,def.y-380,"PARATA PERFETTA!","#7cfc98",34);
      ring(def.x+def.facing*70,def.y-220,0x7cfc98,150);
      sparks(hitX,hitY,0x7cfc98,26,620); sfx.parry();
      return false;
    }
    def.hp=Math.max(1,def.hp-Math.max(1,Math.round(dmg*.12))); // il chip non uccide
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
  if(!["special","super","lettera"].includes(kind)){att.attackHit=true;att.chainHits++;}
  def.chainHits=0; def.chainT=0; def.buffer=null; def.lastAttack=null;
  if(kind==="lettera"){def.confuseT=3;floater(def.x,def.y-360,"CONFUSO!","#d18cff",30);}
  def.hurtT=hurtDuration(kind);
  def.dmgWindow+=real;
  if(def.hp>0&&(real>=18||def.dmgWindow>=42)){
    def.dizzyT=1.3; def.dmgWindow=0;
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
  const projKind=["special","super","lettera"].includes(kind);
  att.energy=clamp(att.energy+(projKind?2:(att.chainHits>1?3:6)),0,100);
  def.energy=clamp(def.energy+(projKind?3:4),0,100);
  const ai=att.side;
  S.combo[ai]=S.comboT[ai]>0?S.combo[ai]+1:1; S.comboT[ai]=1.1;
  sparks(hitX,hitY,kind==="special"||kind==="super"?att.c.accent:0xffffff,isHeavy(kind)?22:14,isHeavy(kind)?680:520);
  if(isHeavy(kind)){ ring(hitX,hitY,att.c.accent,130); rgbSplit(def); }
  floater(def.x,def.y-340,"-"+real,"#ffffff",28);
  S.shake=Math.max(S.shake,isHeavy(kind)?10:6); if(isHeavy(kind))S.maidExcite=Math.max(S.maidExcite,.7);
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
  for(const p of S.projectiles){p.s.destroy();p.glow.destroy();}
  S.projectiles=[];
  if(S.cutin){S.cutin.band.destroy({children:true});S.cutin=null;}
  S.phase="roundEnd"; S.phaseT=0; S.slow=ko?.85:0; S.flash=ko?.6:0;
  announce(ko?"K.O.!":"TEMPO!"); S.maidExcite=2.2;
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
  f.aiChainDecided=false; f.aiChainTDecided=false;
  const a=ATK[kind];
  if(a?.advance)f.vx=f.facing*a.advance;
  else if(f.y>=GROUND-1)f.vx=0;
  else f.vx*=.35;
  S.lastMove=`${f.c.name}: ${kind} (startup ${Math.round(a.from*60)}f, attivo ${Math.round((a.to-a.from)*60)}f, totale ${Math.round(a.dur*60)}f, danno ${a.dmg})`;
  if(kind==="special"||kind==="super")showCutin(f,kind==="super");
  if(kind==="super"){sfx.super();S.flash=Math.max(S.flash,.5);S.slow=Math.max(S.slow,.35);
    floater(f.x+f.facing*160,f.y-400,f.c.super.toUpperCase()+"!",f.c.accentCss,38);}
  else if(kind==="special")sfx.special();
  else if(isHeavy(kind))sfx.swingHeavy();
  else sfx.swing();
  return true;
}
function queueBuffer(f,inp){
  const action=inp.punchP?"punch":inp.kickP?"kick":inp.specialP?"special":inp.superP?"super":
    inp.throwP?"throw":inp.jumpP?"jump":inp.dashP?"dash":null;
  if(!action)return;
  f.buffer={action,crouch:!!inp.crouch,forward:!!(f.facing>0?inp.right:inp.left),t:.28};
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
    const glow=new Sprite(tex.dot); glow.tint=f.c.accent; glow.alpha=.22; glow.blendMode="add";
    glow.anchor.set(.5); glow.position.set(x,y); glow.scale.set(size*mul/7);
    projLayer.addChild(glow,s);
    S.projectiles.push({kind,s,glow,x,y,vx,vy,owner:f.side,dmg:dmg*dmgMul,size:size*mul,
      scale:f.comboScale,spin:extra.spin||0,delay:extra.delay||0,shots:0,maxShots:extra.maxShots||1,shellDmg:extra.shellDmg||10,shotT:.35,t:0,dead:false});
  };
  if(f.c.id==="bass"){
    add("emil","emil",190,f.x+f.facing*130,f.y-205,f.facing*720,0,16,{spin:f.facing*7});
    floater(f.x+f.facing*200,f.y-360,"NON INDULGIAMO OLTRE","#ffffff",28);
  }else if(f.c.id==="momo"){
    add("tank","renault-ft",210,f.x-f.facing*240,GROUND-105,f.facing*430,0,2,{maxShots:isSuper?2:1,shellDmg:isSuper?12:10});
    floater(f.x+f.facing*200,f.y-390,"RENAULT FT!","#ffb020",30);
  }else if(f.c.id==="zechs"){
    add("zaku","zaku",300,f.x+f.facing*150,f.y-250,f.facing*620,26,15);
    floater(f.x+f.facing*210,f.y-390,"LA COMETA ROSSA","#ff5b6a",30);
  }else if(f.c.id==="enigmimmo"){
    add("lettera","lettera",170,f.x+f.facing*130,f.y-215,f.facing*760,0,isSuper?5:1,{spin:f.facing*4});
    floater(f.x+f.facing*200,f.y-380,"LETTERA MINATORIA","#d18cff",28);
  }else{
    const n=isSuper?8:6;
    for(let i=0;i<n;i++)
      add("cart","cart-"+(i%6),104,f.x+f.facing*120,f.y-215,f.facing*980,0,isSuper?2:3,{spin:f.facing*9,delay:i*.09});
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
  if(f.blocking&&!wasBlocking&&!f.prevBusy){f.backTapAt=S.time;f.parryUsed=false;}
  f.prevBusy=f.hurtT>0||f.blockStunT>0;
  if(inp.throwP)f.throwTechAt=S.time;
  if(f.dizzyT<=0)f.dmgWindow=Math.max(0,f.dmgWindow-6*dt);
  const incoming=(opp.attack&&Math.abs(opp.x-f.x)<360)||
    S.projectiles.some(p=>p.owner!==f.side&&p.vx!==0&&Math.sign(p.vx)===Math.sign(f.x-p.x)&&Math.abs(p.x-f.x)<380);
  f.blockPose=f.blocking&&(f.blockT>0||f.blockStunT>0||incoming);
  f.crouch=!!inp.crouch&&grounded&&!f.attack;
  if(S.phase==="fight")queueBuffer(f,inp);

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
        if(f.attack==="throw"&&dx>20&&dx<a.range&&S.time-opp.throwTechAt<.18&&opp.hurtT<=0){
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
              f.chainT=.38; f.aiChainTDecided=false;
              if(f.buffer&&!chainNext(f,f.buffer))f.buffer=null;
            }else{f.chainHits=0;f.lastAttack=null;f.chainT=0;f.buffer=null;}
          }
        }
      }
    }else{
      let mv=0;
      if(inp.left)mv-=1; if(inp.right)mv+=1;
      if(f.crouch||f.tauntT>0)mv=0;
      // dash / backdash (anche da buffer; senza direzione = in avanti)
      const dashReq=inp.dashP||(f.buffer&&f.buffer.action==="dash");
      if(dashReq&&grounded&&f.dashCd<=0){
        const dir=mv!==0?mv:f.facing;
        f.dashT=.18; f.dashCd=.42; f.vx=dir*(dir===f.facing?760:580);
        if(f.buffer&&f.buffer.action==="dash")f.buffer=null;
        afterimage(f,f.c.accent,.45); sfx.swing();
      }
      if(f.dashT>0){
        f.dashT-=dt; f.trailT-=dt;
        if(f.trailT<=0){f.trailT=.035;afterimage(f,f.c.accent,.32);}
      }else{
        const sp=330*f.c.speed*(grounded?1:.84);
        f.vx=mv*sp;
      }
      if(mv!==0&&grounded)f.walkPhase+=dt*9*mv*f.facing;
      const buf=f.buffer;
      if((inp.jumpP||(buf&&buf.action==="jump"))&&grounded&&!f.crouch){
        f.vy=-1120*f.c.jump;f.tauntT=0;sfx.jump();sparks(f.x,GROUND,0xd7dde8,6,150);
        if(buf&&buf.action==="jump")f.buffer=null;
      }
      if(inp.tauntP&&grounded)f.tauntT=.9;
      if(!(f.chainT>0&&f.buffer&&tryChain(f))){
        const act=inp.throwP?"throw":inp.superP?"super":inp.punchP?"punch":
          inp.kickP?"kick":inp.specialP?"special":
          (f.buffer&&["throw","super","punch","kick","special"].includes(f.buffer.action)?f.buffer.action:null);
        if(act==="throw"&&grounded)startAttack(f,"throw");
        else if(act==="super")startAttack(f,"super");
        else if(act==="punch")startAttack(f,!grounded?"airpunch":(f.crouch?"cpunch":"punch"));
        else if(act==="kick")startAttack(f,!grounded?"airkick":(f.crouch?"sweep":(f.dashT>0?"dashkick":"kick")));
        else if(act==="special")startAttack(f,"special");
      }
    }
  }
  if(f.hurtT>0||f.blockStunT>0||f.attack||S.phase!=="fight"){
    if(!f.attack&&(grounded||f.hurtT>0))f.vx*=Math.pow(.0001,dt);
    if(f.attack&&grounded)f.vx*=Math.pow(ATK[f.attack]?.advance?.02:.001,dt);
  }
  f.prevVy=f.vy;
  f.vy+=2500*dt;
  f.x+=f.vx*dt; f.y+=f.vy*dt;
  if(f.y>=GROUND){
    if(f.prevVy>520){f.landT=.16;sparks(f.x,GROUND,0xd7dde8,8,170);}
    f.y=GROUND;f.vy=0;
  }
  f.landT=Math.max(0,f.landT-dt);
  f.x=clamp(f.x,112,W-112);
  f.state=f.ko?"ko":f.hurtT>0?"hurt":f.attack?f.attack:
    f.tauntT>0?"taunt":f.y<GROUND-1?"jump":f.crouch?"crouch":
    Math.abs(f.vx)>25&&grounded?(f.vx*f.facing<0?"walkback":"walk"):"idle";
}
function separate(){
  const [a,b]=S.fighters; if(!a||!b||a.ko||b.ko)return;
  const d=b.x-a.x,min=112;
  if(Math.abs(d)<min&&Math.abs(a.y-b.y)<190){
    const push=(min-Math.abs(d))/2*(d>=0?1:-1);
    a.x=clamp(a.x-push,112,W-112); b.x=clamp(b.x+push,112,W-112);
  }
}
function updateProjectiles(dt){
  for(const p of S.projectiles){
    if(p.delay>0){p.delay-=dt;p.s.visible=false;p.glow.visible=false;
      if(p.delay<=0){const a0=S.fighters[p.owner];if(a0&&!a0.ko){p.x=a0.x+Math.sign(p.vx)*120;p.y=a0.y-215;}}
      continue;}
    p.s.visible=true;p.glow.visible=true;
    p.t+=dt; p.x+=p.vx*dt; p.y+=p.vy*dt;
    if(p.kind==="tank"&&p.shots<(p.maxShots||1)&&S.fighters[p.owner]&&S.fighters[p.owner].hurtT<=0&&!S.fighters[p.owner].ko){
      p.shotT-=dt;
      if(p.shotT<=0){
        p.shotT=.42;p.shots++;
        const att=S.fighters[p.owner];
        const s=new Sprite(tex.dot); s.tint=0xffb020; s.blendMode="add"; s.anchor.set(.5); s.scale.set(2.6);
        const glow=new Sprite(tex.dot); glow.tint=0xffb020; glow.alpha=.4; glow.blendMode="add"; glow.anchor.set(.5); glow.scale.set(7);
        projLayer.addChild(glow,s);
        S.projectiles.push({kind:"shell",s,glow,x:p.x+Math.sign(p.vx)*190,y:p.y-52,
          vx:Math.sign(p.vx)*980,vy:-40,owner:p.owner,dmg:(p.shellDmg||10)*(p.scale||1),size:64,scale:1,spin:0,delay:0,t:0,dead:false});
        sparks(p.x+Math.sign(p.vx)*200,p.y-52,0xffb020,14,420); sfx.kick();
      }
    }
    p.s.position.set(p.x,p.y); p.glow.position.set(p.x,p.y);
    if(p.spin)p.s.rotation+=p.spin*dt;
    if(Math.random()<dt*16)sparks(p.x,p.y,S.fighters[p.owner].c.accent,1,90);
    const def=S.fighters[1-p.owner],att=S.fighters[p.owner];
    if(!p.dead&&def&&!def.ko&&Math.abs(p.x-def.x)<p.size*.42){
      const top=def.y-(def.crouch?195:308);
      if(p.y>top&&p.y<def.y-10){
        p.dead=true;
        applyHit(att,def,p.dmg*(p.scale||1),p.kind==="lettera"?"lettera":"special",p.x,p.y);
      }
    }
  }
  const alive=S.projectiles.filter(p=>!p.dead&&!p.delay&&p.kind!=="tank");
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


/* ---------------- Stage animation & NPC (PixiJS) ---------------- */
const MAID_RECTS=[[7,0,139,232],[167,0,128,232],[331,0,111,232],[489,0,111,232],[645,0,120,232],[774,0,150,232],[932,0,145,232],[0,232,154,232],[154,232,154,232],[308,232,154,232],[462,232,154,232],[616,232,137,232],[799,232,102,232],[951,232,106,232],[7,464,139,232],[154,464,154,232],[308,464,146,232],[463,464,153,232],[616,464,154,232],[775,464,140,232],[933,464,143,232],[21,696,111,232],[163,696,133,232],[330,696,113,232],[490,696,104,232],[621,696,148,232],[770,696,149,232],[929,696,149,232]];
const FX={maids:[],npcs:[],lights:[],petals:[],lanterns:[],extra:{},akibaIdx:0,akibaNext:0};
const cropCache=new WeakMap();
function cropTex(base,x,y,w,h){
  let m=cropCache.get(base);
  if(!m){m=new Map();cropCache.set(base,m);}
  const key=x+","+y+","+w+","+h;
  let t=m.get(key);
  if(!t){t=new Texture({source:base.source,frame:new Rectangle(x,y,w,h)});m.set(key,t);}
  return t;
}
function glowDot(color,x,y,scale,alpha=.3){
  const s=new Sprite(tex.dot);s.tint=color;s.blendMode="add";s.anchor.set(.5);
  s.position.set(x,y);s.scale.set(scale*1.8);s.alpha=alpha*.55;
  return s;
}
function makeMaid(i,x,groundY,hgt,dir,depth=1){
  const r=MAID_RECTS[(i*7+3)%MAID_RECTS.length];
  const root=new Container();
  const shadow=new Graphics().ellipse(0,4,hgt*.22,6).fill({color:0x000000,alpha:.35});
  const spr=new Sprite(cropTex(tex.maids,r[0],r[1],r[2],r[3]));
  spr.anchor.set(.5,1); spr.height=hgt; spr.width=hgt*r[2]/r[3];
  root.addChild(shadow,spr); root.position.set(x,groundY);
  npcLayer.addChild(root);
  return {root,spr,x,groundY,hgt,dir,phase:i*1.37,depth,baseW:spr.width};
}
function buildStageFx(){
  const st=STAGES[S.stageIdx];
  const key=S.screen==="intro"?"intro":(S.screen==="fight"||S.screen==="versus")?st.id:"title:"+STAGES[S.titleStage].id;
  if(S.stageFxFor===key)return;
  S.stageFxFor=key;
  for(const layer of [stageAnimLayer,npcLayer,fgLayer])
    for(const ch of [...layer.children])ch.destroy({children:true});
  FX.maids=[];FX.npcs=[];FX.lights=[];FX.petals=[];FX.lanterns=[];FX.extra={};
  const id=key.startsWith("title:")?key.slice(6):key;
  if(id==="intro")return;
  // neon lights
  const lightCols={akihabara:[0x00e5ff,0xff0080,0xff3c3c,0xffc800],
    dotonbori:[0x00e5ff,0xffdc00,0xff0096,0x78ffb4],
    denden:[0x00e5ff,0xff0096,0xffc800,0x78ffb4],
    kabukicho:[0xff1e3c,0xff00aa,0x00c8ff,0xffb400]};
  if(lightCols[id]){
    for(let i=0;i<16;i++){
      const seed=i*137.5+id.length*31;
      const g=glowDot(lightCols[id][i%4],((seed*73)%1000)/1000*W,60+((seed*41)%430),5+(i%5)*2.4,.22);
      stageAnimLayer.addChild(g); FX.lights.push({g,seed,base:g.scale.x});
    }
  }
  if(id==="akihabara"){
    // TV screens + train crops, crossfaded in update
    FX.extra.tv=[0,1].map(()=>{const s=new Sprite();stageAnimLayer.addChild(s);return s;});
    FX.extra.train=[0,1].map(()=>{const s=new Sprite();stageAnimLayer.addChild(s);return s;});
    for(let i=0;i<6;i++){
      const left=i<3,slot=i%3;
      FX.maids.push(makeMaid(i,left?74+slot*92:W-74-slot*92,GROUND-58,128,left?1:-1));
    }
  }
  if(id==="denden"){
    const torre=new Sprite(tex.torre);
    torre.filters=[new ColorMatrixFilter()];
    stageAnimLayer.addChild(torre); FX.extra.torre=torre;
    FX.extra.torreGlows=[];
    for(let i=0;i<9;i++){const g=glowDot(0xffffff,0,0,4,.3);stageAnimLayer.addChild(g);FX.extra.torreGlows.push(g);}
    for(let side=0;side<2;side++)for(let i=0;i<5;i++){
      const d=i/4,edgeX=side===0?46:W-46,farX=side===0?512:W-512;
      FX.maids.push(makeMaid(6+side*5+i,edgeX+(farX-edgeX)*d,GROUND+34-d*158,238-d*178,side===0?1:-1,1-d*.6));
    }
  }
  if(id==="kabukicho"){
    const spots=[[320,575,260],[400,580,270],[475,585,280],[805,585,280],[880,580,270],[960,575,260]];
    spots.forEach((sp,i)=>{
      const spr=new Sprite();spr.anchor.set(.5,1);spr.position.set(sp[0],sp[1]);
      if(i>=3)spr.scale.x=-1;
      npcLayer.addChild(spr);
      FX.npcs.push({spr,i,h:sp[2],x:sp[0],y:sp[1]});
    });
    FX.extra.kiryu=new Sprite();FX.extra.kiryu.position.set(605,470);npcLayer.addChild(FX.extra.kiryu);
    FX.extra.majima=new Sprite();FX.extra.majima.position.set(642,470);npcLayer.addChild(FX.extra.majima);
  }
  if(id==="odaiba"){
    FX.extra.crowd=new Sprite(tex.odaibaCrowd);FX.extra.crowd.anchor.set(.5,1);FX.extra.crowd.alpha=0;
    stageAnimLayer.addChild(FX.extra.crowd);
    FX.extra.flashes=new Graphics();stageAnimLayer.addChild(FX.extra.flashes);
    FX.extra.fgCrowd=new Graphics();fgLayer.addChild(FX.extra.fgCrowd);
  }
  if(id==="sensoji"){
    for(let i=0;i<46;i++){
      const s=new Sprite(tex.dot);s.tint=i%3===0?0xffd7e6:i%3===1?0xffb7d1:0xfff0f5;
      s.anchor.set(.5);s.alpha=.75;
      fgLayer.addChild(s);
      FX.petals.push({s,seed:i*97.31,r:5+(i%4)*2.2});
    }
  }
  if(id==="mitaka"){
    const L=[[282,345,120],[755,314,130],[1027,412,95],[555,386,55],[470,372,42]];
    L.forEach((l,i)=>{
      const g=glowDot(0xffaa3c,l[0],l[1],l[2]/9,.4);
      const core=glowDot(0xffe6b4,l[0],l[1],1.6,.8);
      stageAnimLayer.addChild(g,core);
      FX.lanterns.push({g,core,i,base:l[2]/9});
    });
  }
}
function updateStageFx(dt){
  buildStageFx();
  S.maidExcite=Math.max(0,S.maidExcite-dt);
  const excite=S.maidExcite>0?Math.abs(Math.sin(S.time*11))*16:0;
  // maids: walk path, bob, tilt, breathing squash, cheer on big hits
  for(const m of FX.maids){
    const walk=Math.sin(S.time*.5+m.phase)*18*m.depth;
    const dir=Math.cos(S.time*.5+m.phase)>=0?1:-1;
    const bob=Math.abs(Math.sin(S.time*5+m.phase))*4+excite*(0.6+0.4*Math.sin(m.phase));
    m.root.position.set(m.x+walk,m.groundY-bob);
    m.root.rotation=Math.sin(S.time*2.4+m.phase)*.04;
    const breathe=1+Math.sin(S.time*2.2+m.phase)*.018;
    m.spr.height=m.hgt*breathe;
    m.spr.width=m.baseW*(2-breathe)*.5+m.baseW*.5;
    m.spr.scale.x=Math.abs(m.spr.scale.x)*(m.dir*dir);
  }
  // neon flicker
  for(const l of FX.lights){
    const flick=Math.sin(S.time*13+l.seed*9)>.93?.25:1;
    const pulse=(.55+.45*Math.sin(S.time*2+l.seed))*flick;
    l.g.alpha=.3*pulse; const sc=l.base*(0.9+0.25*pulse); l.g.scale.set(sc);
  }
  const id=S.stageFxFor.startsWith("title:")?S.stageFxFor.slice(6):S.stageFxFor;
  const bw=stageSprite.width,bh=stageSprite.height,bx=stageSprite.x,by=stageSprite.y;
  if(id==="akihabara"&&FX.extra.tv){
    if(S.time>FX.akibaNext){let n;do{n=Math.floor(Math.random()*3);}while(n===FX.akibaIdx);
      FX.akibaIdx=n;FX.akibaNext=S.time+3+Math.random()*3;}
    const fr=tex["akiba"+FX.akibaIdx],sx=bw/1493,sy=bh/640;
    FX.extra.tv.forEach((s,i)=>{
      const r=[[608,108,155,104],[608,228,155,104]][i];
      s.texture=cropTex(fr,r[0],r[1],r[2],r[3]);
      s.position.set(bx+r[0]*sx,by+r[1]*sy);s.width=r[2]*sx;s.height=r[3]*sy;
    });
    const ph=(S.time%6)/2,i0=Math.floor(ph)%3,i1=(i0+1)%3,a=ph-Math.floor(ph);
    [[i0,1],[i1,a]].forEach(([fi,al],k)=>{
      const s=FX.extra.train[k];
      s.texture=cropTex(tex["akiba"+fi],930,55,563,165);
      s.position.set(bx+930*sx,by+55*sy);s.width=563*sx;s.height=165*sy;s.alpha=al;
    });
  }
  if(id==="denden"&&FX.extra.torre){
    const [lx,ly,lw,lh]=[565,50,218,533],sx=bw/1344,sy=bh/756;
    const t=FX.extra.torre;
    t.position.set(bx+lx*sx,by+ly*sy);t.width=lw*sx;t.height=lh*sy;
    t.filters[0].hue((S.time*16)%360,false);
    FX.extra.torreGlows.forEach((g,i)=>{
      g.position.set(bx+(lx+lw/2)*sx+Math.sin(i*2.4)*lw*sx*.05,by+(ly+lh*(.06+i*.105))*sy);
      g.tint=[0xff3c6e,0x00e5ff,0xffc800,0x78ffb4][Math.floor(S.time*2+i)%4];
      g.alpha=.22+.18*Math.sin(S.time*3+i);
    });
  }
  if(id==="kabukicho"){
    const fr=Math.floor(S.time*6);
    if(FX.extra.kiryu){FX.extra.kiryu.texture=cropTex(tex.kiryu,(fr%17)*84,0,84,100);
      FX.extra.kiryu.width=34;FX.extra.kiryu.height=40;FX.extra.kiryu.y=470-Math.abs(Math.sin(S.time*6))*3;}
    if(FX.extra.majima){FX.extra.majima.texture=cropTex(tex.majima,((fr+8)%24)*84,0,84,100);
      FX.extra.majima.width=34;FX.extra.majima.height=40;FX.extra.majima.y=470-Math.abs(Math.cos(S.time*6))*3;}
    for(const n of FX.npcs){
      const pose=Math.floor(S.time*1.2+n.i)%3;
      n.spr.texture=cropTex(tex.npc,n.i*160,pose*280,160,280);
      const h=n.h; n.spr.height=h; n.spr.width=h*160/280*(n.i>=3?-1:1);
      n.spr.position.set(n.x,n.y-Math.abs(Math.sin(S.time*3+n.i*1.4))*(3+excite));
    }
  }
  if(id==="odaiba"&&FX.extra.crowd&&tex.odaibaSheet){
    const cyc=S.time%27;let idx=0,crowdA=0,flash=0;
    if(cyc<3)idx=0;
    else if(cyc<11){idx=Math.min(48,Math.floor((cyc-3)/8*49));crowdA=(cyc-3)/8;flash=1;}
    else if(cyc<19){idx=48;crowdA=1;flash=1;}
    else if(cyc<24){idx=Math.max(0,48-Math.floor((cyc-19)/5*49));crowdA=1-(cyc-19)/5;}
    const sheet=tex.odaibaSheet,fw=sheet.width/7,fh=sheet.height/7;
    stageSprite.texture=cropTex(sheet,(idx%7)*fw,Math.floor(idx/7)*fh,fw,fh);
    const cw=bw*.62;
    FX.extra.crowd.width=cw;FX.extra.crowd.height=cw*tex.odaibaCrowd.height/tex.odaibaCrowd.width;
    FX.extra.crowd.position.set(W/2,by+bh*.88);FX.extra.crowd.alpha=crowdA;
    const g=FX.extra.flashes;g.clear();
    if(flash)for(let i=0;i<16;i++){
      const seed=Math.floor(S.time*7)*31+i*97;
      if((seed*2654435761>>>0)%100<34){
        const x=W*.22+(seed*73)%(W*.56),y=by+bh*.88-15-((seed*41)%90),r=7+((seed*13)%12);
        g.moveTo(x-r*1.6,y).lineTo(x+r*1.6,y).stroke({width:2,color:0xffffff,alpha:.9});
        g.moveTo(x,y-r*1.6).lineTo(x,y+r*1.6).stroke({width:2,color:0xffffff,alpha:.9});
        g.circle(x,y,2.5).fill(0xffffff);
      }
    }
    const fg=FX.extra.fgCrowd;fg.clear();
    fg.rect(0,618,W,H-618).fill({color:0x4a3f33,alpha:.55});
    const jumping=(cyc>=6&&cyc<8.2)?Math.abs(Math.sin((cyc-6)*7)):0;
    for(let i=0;i<26;i++){
      const x=24+i*49+((i*37)%22),y=718+((i*29)%10),hop=jumping*(38+((i*13)%26));
      fg.circle(x,y-72-hop,13).fill([0x1c2438,0x3a1c24,0x1c3328,0x333333][i%4]);
      fg.rect(x-12,y-60-hop,24,62).fill([0x1c2438,0x3a1c24,0x1c3328,0x333333][i%4]);
      if(jumping>0){fg.rect(x-34,y-84-hop,22,8).fill(0x222222);fg.rect(x+12,y-84-hop,22,8).fill(0x222222);}
    }
  }
  for(const p of FX.petals){
    const fall=26+(p.seed%5)*9;
    p.s.y=((p.seed*13+S.time*fall)%(H+60))-30;
    p.s.x=((p.seed*71)%(W+80))-40+Math.sin(S.time*.9+p.seed)*30;
    p.s.rotation=S.time*(.7+(p.seed%3)*.35)+p.seed;
    p.s.scale.set(p.r/7,p.r/10);
    p.s.alpha=.45+.35*Math.sin(S.time*1.7+p.seed*3);
  }
  for(const l of FX.lanterns){
    const flick=.82+.18*Math.sin(S.time*7+l.i*2.7)*Math.sin(S.time*3.1+l.i);
    const pulse=(.72+.28*Math.sin(S.time*1.8+l.i*1.9))*flick;
    l.g.alpha=.45*pulse;l.g.scale.set(l.base*(0.9+0.3*pulse));
    l.core.alpha=.8*pulse;
  }
}

/* ---------------- Eyes cut-in (special / super) ---------------- */
const cutinLayer=new Container(); uiLayer.addChild(cutinLayer);
function showCutin(f,isSuper){
  if(S.cutin)S.cutin.band.destroy({children:true});
  const band=new Container();
  const bg=new Graphics().rect(-40,230,W+80,212).fill(0x0a0a10)
    .rect(-40,230,W+80,6).fill(0xe1061b).rect(-40,436,W+80,6).fill(0xe1061b);
  const eyes=new Sprite(tex["eyes_"+f.c.id]);
  const sc=Math.max(W*1.15/eyes.texture.width,196/eyes.texture.height);
  eyes.scale.set(sc); eyes.anchor.set(.5);
  eyes.position.set(W/2,336);
  const mask=new Graphics().rect(0,238,W,196).fill(0xffffff);
  eyes.mask=mask;
  const label=new Text({text:`${f.c.name.toUpperCase()} — ${(isSuper?f.c.super:f.c.special).toUpperCase()}`,
    style:{fontFamily:"Arial Black, sans-serif",fontSize:34,fontWeight:"900",fontStyle:"italic",fill:0xffffff,stroke:{color:0x8f0a18,width:6}}});
  label.anchor.set(.5); label.position.set(W/2,478);
  band.addChild(bg,eyes,mask,label);
  cutinLayer.addChild(band);
  S.cutin={band,t:0,life:isSuper?.85:.6,side:f.side};
}
function updateCutin(dt){
  if(!S.cutin)return;
  const c=S.cutin;c.t+=dt;
  const inP=clamp(c.t/.14,0,1),outP=clamp((c.life-c.t)/.18,0,1),p=Math.min(inP,outP);
  const dir=c.side===0?1:-1;
  c.band.x=(1-p)*dir*W*.55;
  c.band.alpha=clamp(p*1.4,0,1);
  if(c.t>=c.life){c.band.destroy({children:true});S.cutin=null;}
}

/* ---------------- Rendering ---------------- */
function frameFor(f){
  const A=f.c.anim;
  if(f.ko)return f.c.id==="sciascillo"?A.ko[0]:A.hurt[A.hurt.length-1];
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
  let st=STAGES[S.stageIdx];
  if(S.screen==="title"||S.screen==="select"||S.screen==="stage"){
    if(S.time-S.titleAt>4.5){S.titlePrev=S.titleStage;
      let n=S.titleStage;while(n===S.titleStage)n=Math.floor(Math.random()*STAGES.length);
      S.titleStage=n;S.titleAt=S.time;}
    st=STAGES[S.titleStage];
    const fade=clamp((S.time-S.titleAt)/1.1,0,1);
    if(S.titlePrev>=0&&fade<1){
      stagePrevSprite.texture=tex["stage_"+STAGES[S.titlePrev].id];
      stagePrevSprite.alpha=1;
      const pw=stagePrevSprite.texture.width,ph=stagePrevSprite.texture.height;
      const ps=Math.max((W+90)/pw,H/ph);stagePrevSprite.scale.set(ps);
      stagePrevSprite.position.set((W-pw*ps)/2+Math.sin(S.time*.12)*14,(H-ph*ps)/2);
    }else stagePrevSprite.alpha=0;
    stageSprite.alpha=S.titlePrev>=0?fade:1;
  }else{stageSprite.alpha=1;stagePrevSprite.alpha=0;}
  stageSprite.texture=tex["stage_"+st.id];
  stageSprite.tint=st.tint;
  let tw=stageSprite.texture.width, th=stageSprite.texture.height;
  if(st.id==="odaiba"&&(S.screen==="fight"||S.screen==="versus")&&tex.odaibaSheet){
    tw=tex.odaibaSheet.width/7; th=tex.odaibaSheet.height/7;
  }
  const mid=S.fighters.length===2?(S.fighters[0].x+S.fighters[1].x)/2:W/2;
  if(S.screen==="fight"||S.screen==="versus"){
    // stessa inquadratura del principale: scena intera, strada in basso
    const bw=W*1.04,bh=bw*th/tw,scale=bw/tw;
    stageSprite.scale.set(scale);
    const par=clamp((mid-W/2)*.06,-(bw-W)/2,(bw-W)/2);
    stageSprite.position.set((W-bw)/2-par,H-bh-58);
  }else{
    const scale=Math.max((W+90)/tw,H/th);
    stageSprite.scale.set(scale);
    stageSprite.position.set((W-tw*scale)/2+Math.sin(S.time*.12)*14,(H-th*scale)/2);
  }
  stageShade.clear()
    .rect(0,H-120,W,120).fill({color:0x05050c,alpha:.42})
    .rect(0,GROUND+8,W,3).fill({color:0xffffff,alpha:.14});
}
function drawFighter(f){
  const mirror=f.side===1&&S.fighters[0]&&S.fighters[0].charIdx===f.charIdx;
  const {texture,ax,w}=frameTexture(f.c.id,frameFor(f),mirror);
  // procedural re-animation: breathing, walk bob/lean, jump stretch, landing squash
  const grounded=f.y>=GROUND-1;
  let sx=1,sy=1,lean=0,bobY=0;
  if(f.ko){lean=f.c.id==="sciascillo"?f.facing*-.12:f.facing*-1.22;bobY=f.c.id==="sciascillo"?0:-6;}
  else if(f.hurtT>0){lean=f.facing*-.07;sx=1.05;sy=.96;}
  else if(f.attack){const a=ATK[f.attack],k=clamp(f.attackT/a.dur,0,1);
    lean=f.facing*Math.sin(k*Math.PI)*.06;sx=1+Math.sin(k*Math.PI)*.04;sy=1-Math.sin(k*Math.PI)*.03;}
  else if(!grounded){const st=clamp(Math.abs(f.vy)/1600,0,.14);sy=1+st;sx=1-st*.6;lean=f.facing*clamp(f.vx/5200,-.08,.08);}
  else if(f.state==="walk"||f.state==="walkback"){
    const ph=f.walkPhase;
    bobY=-Math.abs(Math.sin(ph*2))*5;
    lean=(f.state==="walk"?f.facing:-f.facing)*.055;
    sy=1+Math.sin(ph*4)*.016;sx=1-Math.sin(ph*4)*.012;
    if(Math.sin(ph*2)>0.96&&Math.random()<.5)sparks(f.x-f.facing*30,GROUND,0xcfd8e6,2,90);
  }
  else if(f.crouch){sy=.97;sx=1.02;}
  else{const br=Math.sin(S.time*2.4+f.side*2.1);sy=1+br*.018;sx=1-br*.011;bobY=br*1.6;}
  if(f.landT>0){const k=f.landT/.16;sy*=1-.13*k;sx*=1+.11*k;}
  if(f.dashT>0){lean=f.facing*.14;sx*=1.08;sy*=.94;}
  for(const spr of [f.sprite,f.glow]){
    spr.texture=texture;
    spr.anchor.set(ax/w,1);
    spr.position.set(0,bobY);
    spr.scale.set(f.facing*f.c.scale*sx,f.c.scale*sy);
    spr.rotation=lean;
  }
  f.sprite.tint=f.flash>0?0xffcccc:0xffffff;
  f.sprite.alpha=f.flash>0?.75:1;
  const charging=f.attack==="special"||f.attack==="super"||f.dashT>0;
  f.glow.tint=f.c.accent;
  f.glow.alpha+= ((charging?.4:0)-f.glow.alpha)*(1-Math.pow(.0001,1/60));
  f.glow.visible=f.glow.alpha>.02;
  f.root.position.set(f.x,f.y);
  f.shadow.alpha=clamp(.55-(GROUND-f.y)/900,.14,.55);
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
const hudCache={};
function hudText(id,txt){if(hudCache[id]!==txt){hudCache[id]=txt;$(id).textContent=txt;}}
function updateHud(){
  if(S.fighters.length!==2)return;
  S.fighters.forEach((f,i)=>{
    f.dhp+=(f.hp-f.dhp)*.08;
    if(Math.abs(f.hp-f.dhp)<.2)f.dhp=f.hp;
    $("hp"+i).style.transform=`scaleX(${clamp(f.hp/f.c.maxHp,0,1)})`;
    $("ghost"+i).style.transform=`scaleX(${clamp(f.dhp/f.c.maxHp,0,1)})`;
    $("en"+i).style.transform=`scaleX(${clamp(f.energy/100,0,1)})`;
    hudText("wins"+i,"●".repeat(S.wins[i]));
    hudText("combo"+i,S.combo[i]>=2?S.combo[i]+" COLPI!":"");
  });
  hudText("timer",S.mode==="training"?"∞":String(Math.max(0,Math.ceil(S.timer))));
  if(S.mode==="training"){
    const f=S.fighters[0];
    hudText("training",
      `ALLENAMENTO — B: hitbox ${S.showHitbox?"ON":"OFF"}\nUltima mossa: ${S.lastMove}\n`+
      `Combo: ${S.combo[0]} colpi • Energia infinita • Vita si rigenera`);
  }
}

/* ---------------- Menus (DOM overlay) ---------------- */
const overlay=$("overlay"), panel=$("panel");
function hideOverlay(){overlay.classList.add("hidden");}
function showOverlay(html){panel.innerHTML=html;overlay.classList.remove("hidden");}
const introBg=new Graphics().rect(0,0,W,H).fill(0x0d0630); introBg.visible=false; uiLayer.addChild(introBg);
const introSprite=new Sprite(); introSprite.visible=false; uiLayer.addChild(introSprite);
function showIntro(){
  S.screen="intro"; S.introT=0;
  $("hud").classList.add("hidden"); hideOverlay(); clearFighters();
  introSprite.texture=tex.intro; introSprite.visible=true; introBg.visible=true; introSprite.alpha=1;
  const sc=Math.min(W/introSprite.texture.width,H/introSprite.texture.height);
  introSprite.scale.set(sc); introSprite.anchor.set(.5);
  introSprite.position.set(W/2,H/2);
  S.stageFxFor="__none";
}
function showTitle(){
  S.screen="title"; S.phase="title"; introSprite.visible=false; introBg.visible=false;
  if(AC)voice("titolo");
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
    <div class="row"><button id="introBtn">▶ INTRO VIDEO</button></div>
    <div class="row" id="diffRow">
      ${Object.entries(DIFFICULTY).map(([k,v])=>`<button data-diff="${k}" class="${S.difficulty===k?"on":""}">${v.label}</button>`).join("")}
    </div>`);
  panel.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
    audioInit(); sfx.confirm();
    S.mode=b.dataset.mode; S.arcade=null; if(S.mode==="arcade")voice("arcade");
    showSelect(0);
  });
  $("introBtn").onclick=()=>{
    audioInit();
    const v=document.createElement("video");
    v.id="introVideo";v.src="assets/intro.mp4";v.autoplay=true;v.controls=true;v.playsInline=true;
    v.onended=()=>v.remove(); v.onclick=()=>{v.pause();v.remove();};
    $("wrap").appendChild(v);
  };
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
  S.screen="select"; voice("scegli-eroe");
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
  S.screen="stage"; voice("scegli-livello");
  showOverlay(`<h2>Scegli lo stage</h2><p>${CHARS[S.chosen[0]].name} VS ${CHARS[S.chosen[1]].name}</p>
    <div class="cards">${STAGES.map((st,i)=>`
      <button class="card stage" data-stage="${i}"><img src="${st.file}" alt="${st.name}">
      <b>${st.name}</b><span>${st.sub}<br>${st.desc}</span></button>`).join("")}</div>
    <div class="row"><button id="backBtn">← PERSONAGGI</button><button id="randStage">🎲 A CASO</button></div>`);
  panel.querySelectorAll("[data-stage]").forEach(b=>b.onclick=async()=>{
    audioInit(); sfx.confirm(); S.stageIdx=+b.dataset.stage;
    await ensureStageAssets();
    startMatch(S.chosen[0],S.chosen[1],S.mode);
  });
  $("backBtn").onclick=()=>showSelect(0);
  $("randStage").onclick=async()=>{S.stageIdx=Math.floor(Math.random()*STAGES.length);await ensureStageAssets();startMatch(S.chosen[0],S.chosen[1],S.mode);};
}
function showVersus(){
  const [a,b]=S.chosen, st=STAGES[S.stageIdx];
  showOverlay(`
    <h2>${st.name} <span style="color:#9fb0c3;font-size:.65em">${st.sub}</span></h2>
    <div class="cards" style="grid-template-columns:1fr auto 1fr;align-items:center">
      ${charCard(CHARS[a],a,true)}
      <img src="assets/annunci/vs.png" alt="VS" style="width:min(300px,40vw);filter:drop-shadow(0 8px 24px rgba(225,6,27,.65))">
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
    <img class="eyesBanner" src="${w.eyes}" alt="">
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
function menuNav(){
  if(overlay.classList.contains("hidden")||S.screen==="fight")return;
  const btns=[...panel.querySelectorAll("button")].filter(b=>b.offsetParent!==null);
  if(!btns.length)return;
  const cur=btns.indexOf(document.activeElement);
  const fwd=pressed.has("ArrowRight")||pressed.has("ArrowDown")||pressed.has("KeyD")||pressed.has("KeyS");
  const back=pressed.has("ArrowLeft")||pressed.has("ArrowUp")||pressed.has("KeyA")||pressed.has("KeyW");
  if(fwd||back){
    const next=cur<0?0:(cur+(fwd?1:-1)+btns.length)%btns.length;
    btns[next].focus();
  }else if((pressed.has("Enter")||pressed.has("Space"))&&cur>=0){
    btns[cur].click();
  }
}
function step(dtReal){
  dtReal=clamp(dtReal,0,.05);
  pollPads();
  menuNav();
  if(pressed.has("KeyM"))toggleMute();
  if(S.screen==="fight"&&pressed.has("KeyP")&&S.phase!=="matchEnd"){
    S.paused=!S.paused;
    $("announce").textContent=S.paused?"PAUSA":"";
    if(S.paused)bgm.pause(); else if(!muted)bgm.play().catch(()=>{});
  }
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

  if(S.screen==="intro"){
    S.introT+=dtReal;
    introSprite.alpha=clamp(S.introT/.4,0,1)*clamp((3.5-S.introT)/.4,0,1); introBg.alpha=introSprite.alpha;
    if(S.introT>3.5||pressed.has("Enter")||pressed.has("Space"))showTitle();
  }else if(S.screen==="versus"){
    S.phaseT+=dt;
    if(S.phaseT>2.6||pressed.has("Enter"))startRound();
  }else if(S.screen==="fight"){
    S.phaseT+=dt;
    if(S.phase==="intro"){
      if(S.phaseT>.8&&!S.fightAnnounced){S.fightAnnounced=true;announce("FIGHT!");}
      if(S.phaseT>1.05){S.phase="fight";S.phaseT=0;$("announce").textContent="";$("announceImg").classList.remove("pop");}
    }else if(S.phase==="fight"){
      if(S.mode!=="training"){
        S.timer-=dt;
        if(S.timer<=0){S.timer=0;endRound(S.fighters[0].hp>=S.fighters[1].hp?0:1,false);}
      }
    }else if(S.phase==="roundEnd"){
      if(S.phaseT>2.7){
        if(S.wins[S.winner]>=2){
          S.phase="matchEnd";S.phaseT=0;$("announce").textContent="";$("announceImg").classList.remove("pop");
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
      if(S.phase==="fight")updateProjectiles(dt);
    }
  }
  updateFx(dt);
  drawStage();
  updateStageFx(dt);
  updateCutin(dtReal);
  fighterLayer.visible=S.screen==="fight";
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
$("btnFull").onclick=async()=>{
  const w=$("wrap");
  try{
    if(w.requestFullscreen)await w.requestFullscreen();
    if(screen.orientation&&screen.orientation.lock)await screen.orientation.lock("landscape").catch(()=>{});
  }catch(e){}
};
$("btnMenu").onclick=()=>showTitle();
window.addEventListener("pointerdown",()=>{audioInit();if(!muted)bgm.play().catch(()=>{});},{once:true});

try{
  await loadAssets();
  $("loading").classList.add("hidden");
  showIntro();
  app.ticker.add(ticker=>step(ticker.deltaMS/1000));
}catch(e){
  $("loadTitle").textContent="ERRORE DI CARICAMENTO — RICARICA LA PAGINA";
  $("loadPct").textContent=String(e&&e.message||e);
}
window.AKIBA_ALPHA={S,CHARS,STAGES,ATK,startMatch,startRound,showTitle,FX};
