'use client';

import Image from 'next/image';
import {useCallback,useEffect,useRef,useState} from 'react';

// A bounded play area stays separate from the greeting and exam-entry controls.
const places=[{x:50,y:55},{x:9,y:15},{x:91,y:13},{x:10,y:87},{x:90,y:88},{x:49,y:5}] as const;
const intervalMs=5500;
const reduceMotion=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function ZenoxPet(){
  const field=useRef<HTMLDivElement>(null);
  const lastMove=useRef(0);
  const [position,setPosition]=useState(0);
  const move=useCallback((force=false)=>{
    const now=Date.now();
    if(!force&&now-lastMove.current<350)return;
    lastMove.current=now;
    // Select a different location even when repeated random values occur.
    const offset=1+Math.floor(Math.random()*(places.length-1));
    setPosition(current=>(current+offset)%places.length);
  },[]);
  useEffect(()=>{
    const timer=window.setInterval(()=>{
      const rect=field.current?.getBoundingClientRect();
      if(document.visibilityState!=='visible'||reduceMotion()||!rect||rect.bottom<0||rect.top>innerHeight)return;
      move();
    },intervalMs);
    return()=>window.clearInterval(timer);
  },[move]);
  const point=places[position];
  return <div className="zx-pet-field" ref={field}>
    <div className="zx-pet-decor" aria-hidden="true"><i/><i/><i/><i/></div>
    <div className="zx-pet-track">
      <button type="button" aria-label="Chạm vào pet Zenox" className="zx-pet-button" data-position={position}
        style={{left:point.x+'%',top:point.y+'%'}}
        onPointerEnter={event=>{if(event.pointerType==='mouse'&&!reduceMotion())move();}}
        onClick={()=>move(true)}>
        <Image src="/mascots/zenox-pebble.png" width={160} height={154} alt="" draggable={false} sizes="160px"/>
      </button>
    </div>
  </div>;
}
