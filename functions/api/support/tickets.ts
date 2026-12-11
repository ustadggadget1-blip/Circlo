import { getAuthUser, json, sha256, sendAuthEmail, type PagesContext } from "../_shared/auth";
const topics=["Account","Payments and coins","Report a problem","Ads","Creator programme","Legal request","Other"];
const escapeHtml=(value:string)=>value.replace(/[&<>"]/g,c=>c==="&"?"&amp;":c==="<"?"&lt;":c===">"?"&gt;":"&quot;");
const decodeBase64=(value:string):Uint8Array=>{const raw=atob(value);const out=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);return out;};
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request body."},400);}
 const name=String(body.name||"").trim().slice(0,100),email=String(body.email||"").trim().toLowerCase().slice(0,254),topic=String(body.topic||""),message=String(body.message||"").trim();
 if(name.length<2||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||!topics.includes(topic)||message.length<10||message.length>5000)return json({error:"Check your name, email, topic and message."},400);
 const ip=request.headers.get("CF-Connecting-IP")||"unknown";
 const rateKeys=user?["user:"+user.id,"ip:"+ip]:["ip:"+ip];
 let overLimit=false;
 for(const rateKey of rateKeys){
  const keyHash=await sha256("support-ticket:"+rateKey);
  await env.DB.prepare("INSERT INTO auth_rate_limits(key_hash,action,window_started_at,attempts) VALUES(?,'support_ticket',CURRENT_TIMESTAMP,1) ON CONFLICT(key_hash,action) DO UPDATE SET attempts=CASE WHEN auth_rate_limits.window_started_at<=datetime('now','-1 hour') THEN 1 ELSE auth_rate_limits.attempts+1 END,window_started_at=CASE WHEN auth_rate_limits.window_started_at<=datetime('now','-1 hour') THEN CURRENT_TIMESTAMP ELSE auth_rate_limits.window_started_at END,blocked_until=NULL").bind(keyHash).run();
  const rate=await env.DB.prepare("SELECT attempts FROM auth_rate_limits WHERE key_hash=? AND action='support_ticket'").bind(keyHash).first<{attempts:number}>();
  if((rate?.attempts||0)>5)overLimit=true;
 }
 if(overLimit)return json({error:"You have reached the limit of 5 support messages per hour. Please try again later."},429);
 let attachmentKey:string|null=null;
 if(body.attachment){
  const a=body.attachment;
  if(typeof a.data!=="string"||typeof a.type!=="string"||!["image/png","image/jpeg","image/webp"].includes(a.type))return json({error:"Screenshot must be a JPG, PNG or WebP image."},400);
  if(a.data.length>7_000_000)return json({error:"Screenshot must be 5 MB or smaller."},413);
  const bytes=decodeBase64(a.data);if(bytes.byteLength>5*1024*1024)return json({error:"Screenshot must be 5 MB or smaller."},413);
  attachmentKey="support/"+crypto.randomUUID();
  await env.MEDIA.put(attachmentKey,bytes,{httpMetadata:{contentType:a.type}});
 }
 const ticketId=crypto.randomUUID();let referenceNumber=0,inserted=false;
 for(let attempt=0;attempt<5;attempt++){referenceNumber=100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000;try{await env.DB.prepare("INSERT INTO support_tickets(id,reference_number,user_id,requester_name,requester_email,topic,message,attachment_key) VALUES(?,?,?,?,?,?,?,?)").bind(ticketId,referenceNumber,user?.id||null,name,email,topic,message,attachmentKey).run();inserted=true;break;}catch(e){if(attempt===4){if(attachmentKey)await env.MEDIA.delete(attachmentKey);return json({error:"Could not create your support ticket. Please try again."},500);}}}
 if(!inserted)return json({error:"Could not create your support ticket."},500);
 const setting=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key='support_email'").first<{setting_value:string}>();
 const supportEmail=setting?.setting_value||"";
 let supportEmailSent=false,confirmationSent=false;
 const escaped=escapeHtml(message).replace(/\n/g,"<br>");
 try{if(supportEmail)supportEmailSent=await sendAuthEmail(env,supportEmail,"Circlo support ticket #"+referenceNumber,"A new support request was received.\nReference: #"+referenceNumber+"\nFrom: "+name+" <"+email+">\nTopic: "+topic+"\n\n"+message,"<h2>New Circlo support request</h2><p><b>Reference:</b> #"+referenceNumber+"</p><p><b>From:</b> "+escapeHtml(name)+" &lt;"+escapeHtml(email)+"&gt;</p><p><b>Topic:</b> "+topic+"</p><p>"+escaped+"</p>");}catch{}
 try{confirmationSent=await sendAuthEmail(env,email,"We received your Circlo support request #"+referenceNumber,"We received your message. Your reference number is #"+referenceNumber+". Our team will review it.","<p>We received your message.</p><p>Your reference number is <b>#"+referenceNumber+"</b>.</p><p>Our team will review it.</p>");}catch{}
 return json({ok:true,referenceNumber,emailDelivery:{support:supportEmailSent,confirmation:confirmationSent}},201);
};
