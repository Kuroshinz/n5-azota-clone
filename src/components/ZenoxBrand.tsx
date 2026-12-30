import React from 'react';

export function ZenoxMark({className='zx-brand-mark'}:{className?:string}) {
  return <img src="/icons/zenox-v2-192.png" width={192} height={192} className={className} alt="" aria-hidden="true"/>;
}

export function ZenoxBrand() {
  return <span className="zx-auth-brand"><ZenoxMark/><span><strong>Zenox<span>Exam</span></strong><small>Dev by Zenox Development</small></span></span>;
}
