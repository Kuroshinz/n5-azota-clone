import {expect,it} from 'vitest';
import {platformIp} from '../src/server/examIp';
it('uses only verified Vercel forwarding and accepts both IP families',()=>{
  for(const ip of ['192.0.2.1','2001:db8::2']){
    const headers=new Headers({'x-vercel-forwarded-for':ip,'x-forwarded-for':'203.0.113.99'});
    expect(platformIp(headers,true)).toBe(ip);
    expect(platformIp(headers,false)).toBeNull();
  }
});
it('rejects invalid, ambiguous and absent source addresses',()=>{
  for(const ip of ['','1.2.3.4, 5.6.7.8','host','fe80::1%eth0','192.0.2.1:99']){
    expect(platformIp(new Headers({'x-vercel-forwarded-for':ip}),true)).toBeNull();
  }
  expect(platformIp(new Headers({'x-real-ip':'192.0.2.1'}),true)).toBeNull();
});