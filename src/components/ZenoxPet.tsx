'use client';
import Image from 'next/image';
import {useEffect,useRef} from 'react';

type Point={x:number;y:number};
type Platform={left:number;right:number;y:number;bottom:number;floor?:boolean};
type Motion='walk'|'climb'|'hop'|'fall'|'dash';
type Step={mode:Motion;to:Point};
type ActiveMotion={animation?:Animation;finishTimer?:number};
const surfaceSelector='.zd-side,.zx-welcome-hero,.zd-week,.zx-class-shortcut,.zx-class-picker button,.zx-manager-content>section,.zx-exam-row,.zenox-filterbar,.zx-class-assignment-card,.zenox-admin-metrics>div,.zx-page-heading,.zx-release-card,.zx-settings-profile-card,main section';
const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.y-a.y);
const transform=(p:Point)=>'translate3d('+p.x+'px,'+p.y+'px,0)';
const limit=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));

export function ZenoxPet({path}:{path:string}){
 const world=useRef<HTMLDivElement>(null);
 const sprite=useRef<HTMLButtonElement>(null);
 const runAway=useRef<(pointerX?:number)=>void>(()=>{});
 useEffect(()=>{
  const layer=world.current,button=sprite.current;
  if(!layer||!button)return;
  const host:HTMLDivElement=layer,el:HTMLButtonElement=button;
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  let active:ActiveMotion|null=null,timer:number|undefined,disposed=false,lastDash=0,turn=0,facing=1,walksDone=0;
  let lastPosition:Point={x:0,y:0};
  const bounds=()=>{
    const size=el.offsetWidth||56;
    const nav=document.querySelector('.zd-side')?.getBoundingClientRect();
    const bottom=nav&&nav.width>innerWidth*.7&&nav.top>innerHeight*.5?nav.top:innerHeight;
    return {size,maxX:Math.max(0,document.documentElement.clientWidth-size),maxY:Math.max(0,bottom-size)};
  };
  const clamp=(p:Point):Point=>{const {maxX,maxY}=bounds();return {x:limit(p.x,0,maxX),y:limit(p.y,0,maxY)}};
  const visible=()=>document.visibilityState==='visible'&&host.getClientRects().length>0;
  const current=()=>{if(!host.getClientRects().length)return clamp(lastPosition);const r=el.getBoundingClientRect();return clamp({x:r.left,y:r.top})};
  const place=(p:Point)=>{lastPosition=p;el.style.transform=transform(p);el.dataset.position=Math.round(p.x)+','+Math.round(p.y)};
  const platforms=():Platform[]=>{
    const {maxX,maxY,size}=bounds();
    const list:Platform[]=[{left:0,right:maxX,y:maxY,bottom:maxY,floor:true}];
    for(const node of document.querySelectorAll(surfaceSelector)){
      const r=node.getBoundingClientRect();
      if(r.width<size*1.6||r.height<40||r.right<0||r.left>innerWidth||r.top>maxY||r.bottom<0||r.top<0)continue;
      const left=limit(r.left-size*.2,0,maxX),right=limit(r.right-size*.8,0,maxX);
      if(right-left<size*.4)continue;
      const y=limit(r.top-size,0,maxY),bottom=limit(r.bottom-size*.7,0,maxY);
      // Use the visible top of an actual panel as a ledge, and its side as a climbing surface.
      if(!list.some(p=>Math.abs(p.y-y)<3&&Math.abs(p.left-left)<5&&Math.abs(p.right-right)<5))list.push({left,right,y,bottom});
      if(list.length>=24)break;
    }
    return list;
  };
  const overlaps=(p:Platform,x:number)=>x>=p.left-3&&x<=p.right+3;
  const support=(at:Point,ledges:Platform[])=>ledges.find(p=>Math.abs(p.y-at.y)<4&&overlaps(p,at.x));
  const below=(at:Point,ledges:Platform[])=>ledges.filter(p=>p.y>=at.y-2&&overlaps(p,at.x)).sort((a,b)=>a.y-b.y)[0]??ledges[0];
  const edge=(p:Platform,x:number)=>Math.abs(p.left-x)<Math.abs(p.right-x)?p.left:p.right;
  function clearMotion(job:ActiveMotion){
    if(job.finishTimer!==undefined)window.clearTimeout(job.finishTimer);
    if(job.animation){job.animation.onfinish=null;job.animation.oncancel=null;job.animation.cancel();}
    el.style.transition='none';
  }
  function stop(){
    if(timer!==undefined)window.clearTimeout(timer);
    timer=undefined;
    if(active){
      const at=current(),job=active;active=null;clearMotion(job);place(at);
    }
    el.dataset.motion='idle';
  }
  function schedule(delay=180){
    if(disposed)return;
    if(timer!==undefined)window.clearTimeout(timer);
    if(document.visibilityState!=='visible'){timer=undefined;return;}
    timer=window.setTimeout(()=>{
      timer=undefined;
      if(disposed)return;
      if(visible())wander();else schedule(900);
    },delay);
  }
  function along(at:Point,base:Platform,fast=false,forced?:number):Step{
    let dir=forced??(Math.random()<.23?-facing:facing);
    const space=dir>0?base.right-at.x:at.x-base.left;
    if(space<36)dir=-dir;
    const span=fast?200+Math.random()*105:preference.matches?75+Math.random()*85:110+Math.random()*190;
    const x=limit(at.x+dir*span,base.left,base.right);
    return {mode:fast?'dash':'walk',to:{x,y:base.y}};
  }
  function route(at:Point):Step[]{
    const ledges=platforms(),base=support(at,ledges);
    if(!base)return [{mode:'fall',to:{x:at.x,y:below(at,ledges).y}}];
    if(preference.matches)return [along(at,base)];
    turn++;
    // Most movement is ordinary walking on a ledge or the floor, with occasional jumps/climbs.
    if(turn%3!==0)return [along(at,base)];
    const nearby=ledges.filter(p=>p!==base&&Math.abs(p.y-base.y)>24).sort((a,b)=>{
      const cost=(p:Platform)=>Math.abs(edge(p,at.x)-at.x)+Math.abs(p.y-base.y)*.55;
      return cost(a)-cost(b);
    });
    const candidate=nearby.find(p=>p.y<base.y&&base.y-p.bottom<120&&overlaps(base,edge(p,at.x)));
    if(candidate){
      const x=edge(candidate,at.x),inward=x===candidate.left?1:-1;
      const dest=limit(x+inward*(70+Math.random()*90),candidate.left,candidate.right);
      return [{mode:'walk',to:{x,y:base.y}},{mode:'climb',to:{x,y:candidate.y}},{mode:'walk',to:{x:dest,y:candidate.y}}];
    }
    const hop=nearby.find(p=>Math.abs(edge(p,at.x)-at.x)<260&&base.y-p.y<145);
    if(hop){
      const x=edge(hop,at.x),landing=limit(x+(x===hop.left?28:-28),hop.left,hop.right);
      return [{mode:'hop',to:{x:landing,y:hop.y}}];
    }
    // Step off a high ledge rather than floating in midair.
    if(!base.floor){
      const x1=edge(base,at.x),dir=x1===base.left?-1:1,x2=clamp({x:x1+dir*40,y:base.y}).x;
      const landing=below({x:x2,y:base.y+9},ledges);
      if(landing.y>base.y+8)return [{mode:'walk',to:{x:x1,y:base.y}},{mode:'hop',to:{x:x2,y:landing.y}}];
    }
    return [along(at,base)];
  }
  function run(steps:Step[]){
    if(disposed)return;
    if(!steps.length){el.dataset.motion='idle';schedule(140+Math.random()*300);return;}
    if(!visible()){el.dataset.motion='idle';schedule(900);return;}
    const [step,...rest]=steps;
    const from=current(),to=clamp(step.to),mode=step.mode,d=distance(from,to);
    if(d<2){run(rest);return;}
    if(Math.abs(to.x-from.x)>2)facing=to.x>from.x?1:-1;
    el.style.setProperty('--pet-facing',String(facing));
    el.dataset.motion=mode;
    const frames:Keyframe[]=mode==='hop'&&!preference.matches?
      Array.from({length:11},(_,i)=>{const t=i/10,arc=Math.min(88,25+Math.abs(to.x-from.x)*.2);return {transform:transform(clamp({x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t-4*arc*t*(1-t)})),offset:t};}):
      [{transform:transform(from)},{transform:transform(to)}];
    const duration=mode==='walk'?limit(Math.abs(to.x-from.x)/(preference.matches ? .075 : .115),280,2800):mode==='dash'?limit(d/.48,180,950):mode==='climb'?limit(d/.14,250,5000):mode==='fall'?limit(Math.sqrt(d)*42,220,1050):limit(420+d*1.6,440,1100);
    const easing=mode==='fall'?'cubic-bezier(.55,.02,.86,.4)':mode==='dash'?'cubic-bezier(.15,.72,.4,1)':'linear';
    // Both engines share the same lifecycle. A watchdog prevents a stalled or
    // missing animation-finish event from halting the autonomous movement.
    const job:ActiveMotion={};
    active=job;
    const finish=()=>{
      if(disposed||active!==job)return;
      active=null;clearMotion(job);place(to);
      if(mode==='walk'){walksDone++;el.dataset.walksDone=String(walksDone);}
      if(rest.length)run(rest);else{el.dataset.motion='idle';schedule(130+Math.random()*350);}
    };
    const recover=()=>{
      if(disposed||active!==job)return;
      const at=current();active=null;clearMotion(job);place(at);el.dataset.motion='idle';schedule(160);
    };
    if(typeof el.animate==='function'){
      try{
        const effect=el.animate(frames,{duration,easing,fill:'forwards'});
        job.animation=effect;el.dataset.engine='waapi';
        effect.onfinish=finish;effect.oncancel=recover;
      }catch{ /* Older browsers use the CSS transition engine below. */ }
    }
    if(!job.animation){
      el.dataset.engine='css';
      el.style.transition='none';place(from);
      // Commit the starting transform before transitioning to the destination.
      void el.offsetWidth;
      el.style.transition='transform '+duration+'ms '+easing;
      el.style.transform=transform(to);
    }
    job.finishTimer=window.setTimeout(finish,duration+100);
  }
  function wander(){const at=current();stop();run(route(at));}
  runAway.current=pointerX=>{
    if(!visible()||Date.now()-lastDash<300)return;
    lastDash=Date.now();
    const at=current();stop();
    const ledges=platforms(),base=support(at,ledges)??below(at,ledges);
    const dir=pointerX===undefined?undefined:pointerX<at.x+bounds().size/2?1:-1;
    const landed={x:limit(at.x,base.left,base.right),y:base.y};
    const dash=along(landed,base,!preference.matches,dir);
    if(distance(landed,dash.to)<8){
      const floor=ledges[0];dash.to={x:limit(at.x+(at.x>bounds().maxX/2?-220:220),floor.left,floor.right),y:floor.y};
      dash.mode='hop';
    }
    const gentle=preference.matches;
    if(gentle&&distance(at,landed)>4)place(landed);
    const steps:Step[]=!gentle&&distance(at,landed)>4?[{mode:'hop',to:dash.to}]:[dash];
    run(steps);
  };
  function refresh(){
    const at=current();stop();place(at);
    if(document.visibilityState==='visible')schedule(visible()?150:900);
  }
  // Start on the actual bottom edge, not in the middle of an empty floating box.
  const initial=el.dataset.ready?current():{x:bounds().maxX*.71,y:bounds().maxY};
  place(clamp(initial));el.dataset.ready='true';
  el.dataset.walksDone='0';
  schedule(180);
  window.addEventListener('resize',refresh);
  document.addEventListener('visibilitychange',refresh);
  if(typeof preference.addEventListener==='function')preference.addEventListener('change',refresh);else preference.addListener(refresh);
  return()=>{disposed=true;stop();delete el.dataset.ready;runAway.current=()=>{};window.removeEventListener('resize',refresh);document.removeEventListener('visibilitychange',refresh);if(typeof preference.removeEventListener==='function')preference.removeEventListener('change',refresh);else preference.removeListener(refresh)};
 },[path]);
 return <div ref={world} className="zx-pet-world">
   <button ref={sprite} type="button" className="zx-pet-button" aria-label="Chạm vào pet Zenox"
     onPointerEnter={event=>{if(event.pointerType==='mouse'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)runAway.current(event.clientX)}}
     onClick={event=>runAway.current(event.detail?event.clientX:undefined)}>
     <span className="zx-pet-figure" aria-hidden="true">
       <Image className="zx-pet-body" src="/mascots/zenox-pebble.png" width={108} height={104} alt="" draggable={false} sizes="108px"/>
       <Image className="zx-pet-foot zx-pet-foot-left" src="/mascots/zenox-pebble.png" width={108} height={104} alt="" draggable={false} sizes="108px"/>
       <Image className="zx-pet-foot zx-pet-foot-right" src="/mascots/zenox-pebble.png" width={108} height={104} alt="" draggable={false} sizes="108px"/>
     </span>
   </button>
 </div>;
}
