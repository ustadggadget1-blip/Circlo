import type { Env } from "./auth";
import { sha256 } from "./auth";
const toB64=(bytes:Uint8Array)=>{let s="";for(const b of bytes)s+=String.fromCharCode(b);return btoa(s).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"");};
const fromB64=(s:string)=>{const v=s.replace(/-/g,"+").replace(/_/g,"/");const raw=atob(v+"=".repeat((4-v.length%4)%4));return Uint8Array.from(raw,c=>c.charCodeAt(0));};
async function ipKey(env:Env):Promise<CryptoKey>{const root=env.ADMIN_MFA_ENCRYPTION_KEY;if(!root||root.length<32)throw new Error("Security IP encryption key is not configured.");const material=await crypto.subtle.digest("SHA-256",new TextEncoder().encode("circlo-security-ip-encryption-v1:"+root));return crypto.subtle.importKey("raw",material,{name:"AES-GCM"},false,["encrypt","decrypt"]);}
export async function encryptSecurityIp(env:Env,ip:string):Promise<string|null>{try{const iv=crypto.getRandomValues(new Uint8Array(12));const encrypted=await crypto.subtle.encrypt({name:"AES-GCM",iv},await ipKey(env),new TextEncoder().encode(ip));const combined=new Uint8Array(iv.length+encrypted.byteLength);combined.set(iv);combined.set(new Uint8Array(encrypted),iv.length);return toB64(combined);}catch{return null;}}
export async function decryptSecurityIp(env:Env,encoded:string|null|undefined):Promise<string|null>{if(!encoded)return null;try{const combined=fromB64(encoded);if(combined.length<29)return null;const clear=await crypto.subtle.decrypt({name:"AES-GCM",iv:combined.slice(0,12)},await ipKey(env),combined.slice(12));return new TextDecoder().decode(clear);}catch{return null;}}
export function normalizeIpAddress(ip:string):string{if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip))return ip.split(".").map(part=>String(Number(part))).join(".");try{return new URL("http://["+ip+"]/").hostname.replace(/^\[|\]$/g,"").toLowerCase();}catch{return ip.toLowerCase();}}
export const hashSecurityIp=(ip:string)=>sha256("circlo-ip-block-v1:"+normalizeIpAddress(ip));
export function isValidIpAddress(ip:string):boolean{if(ip.length>45)return false;if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip))return ip.split(".").every(part=>Number(part)>=0&&Number(part)<=255);if(!ip.includes(":")||!/^[0-9a-fA-F:]+$/.test(ip))return false;try{const parsed=new URL("http://["+ip+"]/");return parsed.hostname.startsWith("[")&&parsed.hostname.endsWith("]");}catch{return false;}}

/** Record an authentication event with short-lived encrypted client IP evidence. */
export async function recordSecurityEventWithIp(request:Request,env:Env,userId:string|null,eventType:string):Promise<void>{
 const ip=request.headers.get("CF-Connecting-IP")||"";
 const agent=request.headers.get("User-Agent")||"";
 const encrypted=ip?await encryptSecurityIp(env,ip):null;
 const expiresAt=encrypted?new Date(Date.now()+90*86400000).toISOString():null;
 await env.DB.prepare("INSERT INTO security_events(id,user_id,event_type,ip_hash,ip_encrypted,ip_encrypted_expires_at,user_agent_hash) VALUES(?,?,?,?,?,?,?)")
  .bind(crypto.randomUUID(),userId,eventType,ip?await sha256(ip):null,encrypted,expiresAt,agent?await sha256(agent):null).run();
}
