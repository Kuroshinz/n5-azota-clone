'use client';
import Image from 'next/image';
import {useEffect,useRef} from 'react';

type Point={x:number;y:number};
const surfaceSelector='.zd-side,.zx-welcome-hero,.zd-week,.zx-class-shortcut,.zx-class-picker button,.zx-manager-content>section,.zx-exam-row,.zenox-filterbar,.zx-class-assignment-card,.zenox-admin-metrics>div,.zx-page-heading,.zx-release-card,.zx-settings-profile-card,main section';
const distance=(a:Point,b:Point)=>Math.hypot(b.x-a.x,b.y-a.y);
const translate=(p:Point)=>'translate3d('+p.x+'px,'+p.y+'px,0)';

export function ZenoxPet({path}:{path:string}){
 const world=useRef<HTMLDivElement>(null);
 const sprite=useRef<HTMLButtonElement>(null);
 const runAway=useRef<()=>void>(()=>{});
 useEffect(()=>{
  const layer=world.current, button=sprite.current;
  if(!layer||!button)return;
  const host:HTMLDivElement=layer, el:HTMLButtonElement=button;
  const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
  let animation:Animation|null=null, timer:number|undefined, disposed=false, lastDash=0;
  const bounds=()=>{
    const size=el.offsetWidth||72;
    const nav=document.querySelector('.zd-side')?.getBoundingClientRect();
    const bottom=nav&&nav.width>innerWidth*.7&&nav.top>innerHeight*.5?nav.top:innerHeight;
    return {size,maxX:Math.max(0,document.documentElement.clientWidth-size),maxY:Math.max(0,bottom-size)};
  };
  const clamp=(p:Point):Point=>{const {maxX,maxY}=bounds();return {x:Math.max(0,Math.min(maxX,p.x)),y:Math.max(0,Math.min(maxY,p.y))}};
  const visible=()=>document.visibilityState==='visible'&&host.getClientRects().length>0;
  const current=()=>{const r=el.getBoundingClientRect();return clamp({x:r.left,y:r.top})};
  const place=(p:Point)=>{el.style.transform=translate(p);el.dataset.position=Math.round(p.x)+','+Math.round(p.y)};
  function stop(){
    if(timer!==undefined)window.clearTimeout(timer);
    timer=undefined;
    if(animation){const at=current();animation.cancel();animation=null;place(at);}
    el.dataset.motion='idle';
  }
  function schedule(delay=700){
    if(disposed)return;
    if(timer!==undefined)window.clearTimeout(timer);
    timer=window.setTimeout(()=>{timer=undefined;if(visible()&&!preference.matches)walk();else schedule(1800);},delay);
  }
  function escapePath(start:Point){
    const {maxX,maxY}=bounds();
    const candidates=[{x:0,y:0},{x:maxX,y:0},{x:0,y:maxY},{x:maxX,y:maxY},{x:maxX*.5,y:maxY*.15},{x:maxX*.5,y:maxY*.85}].sort((a,b)=>distance(b,start)-distance(a,start));
    // A tap sends it toward a distant part of the viewport, not back into the banner.
    return [start,candidates[Math.floor(Math.random()*2)]];
  }
  function climbingPath(start:Point){
    const {size,maxY}=bounds();
    const surfaces:DOMRect[]=[];
    for(const node of document.querySelectorAll(surfaceSelector)){
      const r=node.getBoundingClientRect();
      if(r.width>100&&r.height>75&&r.right>40&&r.left<innerWidth-40&&r.top<maxY-40&&r.bottom>size&&r.bottom-r.top<innerHeight*2){
        const top=Math.max(0,r.top),bottom=Math.min(innerHeight,r.bottom);
        if(bottom-top>65)surfaces.push(r);
      }
      if(surfaces.length>=24)break;
    }
    if(!surfaces.length){const [,end]=escapePath(start);return [start,{x:start.x,y:maxY},{x:end.x,y:maxY},end];}
    const r=surfaces[Math.floor(Math.random()*surfaces.length)];
    const left=Math.random()<.5;
    const side=left?r.left-size*.68:r.right-size*.32;
    const far=left?r.right-size*.7:r.left-size*.3;
    const top=r.top-size*.8,bottom=r.bottom-size*.65;
    // Move to the foot of a real visible panel, climb its side, then cross its top.
    return [start,{x:start.x,y:bottom},{x:side,y:bottom},{x:side,y:top},{x:far,y:top}].map(clamp);
  }
  function animate(points:Point[],mode:'climb'|'dash'){
    const compact=points.map(clamp).filter((point,i,all)=>i===0||distance(point,all[i-1])>1);
    const final=compact[compact.length-1];
    el.dataset.motion=mode;
    el.dataset.position=Math.round(final.x)+','+Math.round(final.y);
    if(compact.length<2||preference.matches||typeof el.animate!=='function'){
      place(final);el.dataset.motion='idle';schedule(1100);return;
    }
    const lengths=compact.map((point,i)=>i?distance(point,compact[i-1]):0);
    const total=lengths.reduce((sum,n)=>sum+n,0);
    let travelled=0;
    const frames=compact.map((point,i)=>{travelled+=lengths[i];return {transform:translate(point),offset:travelled/total};});
    const duration=mode==='dash'?Math.min(1200,Math.max(420,total/1.5)):Math.min(13000,Math.max(1700,total/0.14));
    const active=el.animate(frames,{duration,easing:mode==='dash'?'cubic-bezier(.2,.75,.28,1)':'linear',fill:'forwards'});
    animation=active;
    active.onfinish=()=>{if(disposed||animation!==active)return;place(final);active.cancel();animation=null;el.dataset.motion='idle';schedule(650+Math.random()*750)};
  }
  function walk(){
    const start=current();stop();animate(climbingPath(start),'climb');
  }
  runAway.current=()=>{
    if(!visible()||Date.now()-lastDash<350)return;
    lastDash=Date.now();
    const start=current();stop();animate(escapePath(start),'dash');
  };
  function refresh(){
    const at=current();stop();place(at);
    if(visible()&&!preference.matches)schedule(550);else schedule(1800);
  }
  const initial=el.dataset.ready?current():{x:bounds().maxX*.78,y:bounds().maxY*.77};
  place(clamp(initial));el.dataset.ready='true';
  if(!preference.matches)schedule(650);
  window.addEventListener('resize',refresh);
  document.addEventListener('visibilitychange',refresh);
  preference.addEventListener('change',refresh);
  return()=>{disposed=true;stop();delete el.dataset.ready;runAway.current=()=>{};window.removeEventListener('resize',refresh);document.removeEventListener('visibilitychange',refresh);preference.removeEventListener('change',refresh)};
 },[path]);
 return <div ref={world} className="zx-pet-world">
   <button ref={sprite} type="button" className="zx-pet-button" aria-label="Chạm vào pet Zenox"
     onPointerEnter={event=>{if(event.pointerType==='mouse'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches)runAway.current()}}
     onClick={()=>runAway.current()}>
     <Image src="/mascots/zenox-pebble.png" width={128} height={123} alt="" draggable={false} sizes="128px"/>
   </button>
 </div>;
}
