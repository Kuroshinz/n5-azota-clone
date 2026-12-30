import {getAuthUser} from '@/server/authService';
import {editorIdentityConflict} from '@/server/examEditorIdentity';
import {authErrorResponse} from '@/server/authErrors';
import { NextRequest, NextResponse } from 'next/server';
import { issue } from '@/server/examPin';

const limits = new Map<string, {until:number, count:number}>();
export async function POST(req:NextRequest) {
  const fail = (status:number) => NextResponse.json({success:false},{status});
  try {
    const actor=await getAuthUser(req,{rejectInvalid:true});
    if(!actor)return fail(401);
    if(req.headers.has('x-zenox-expected-user')){
      const conflict=editorIdentityConflict(req,actor?.userId??null,true);
      if(conflict)return conflict;
    }
    const {id,pin} = await req.json();
    if (typeof id !== 'string' || !id || id.length > 200 || typeof pin !== 'string' || !pin.trim() || pin.length > 1024) return fail(400);
    const now = Date.now();
    const ip = req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0] || 'unknown';
    const key = JSON.stringify([ip,id]);
    if (limits.size >= 5000) {
      limits.forEach((v,k) => { if (v.until <= now) limits.delete(k); });
      if (limits.size >= 5000 && !limits.has(key)) return fail(429);
    }
    let limit = limits.get(key);
    if (!limit || limit.until <= now) {
      limit = {until:now+60000,count:0};
      limits.set(key,limit);
    }
    if (++limit.count > 8) return fail(429);
    const ticket = await issue(id,pin);
    if (!ticket) return fail(403);
    limits.delete(key);
    return NextResponse.json({ticket},{headers:{'Cache-Control':'private, no-store'}});
  } catch(error) { return authErrorResponse(error)??fail(503); }
}
