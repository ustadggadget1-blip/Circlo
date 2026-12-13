import { getAuthUser, json, sameOrigin, sendAuthEmail, type PagesContext } from "../../_shared/auth";
const isAdmin=async(env:any,userId:string)=>!!(await env.DB.prepare("SELECT 1 AS ok FROM admin_roles WHERE user_id=? AND area IN('owner','support') LIMIT 1").bind(userId).first());
export const onRequestGet=async({request,env}:PagesContext):Promise<Response>=>{
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);if(!(await isAdmin(env,user.id)))return json({error:"You do not have permission to view support tickets."},403);
 const tickets=(await env.DB.prepare("SELECT id,reference_number,user_id,requester_name,requester_email,topic,message,attachment_key,status,created_at,updated_at FROM support_tickets ORDER BY CASE status WHEN 'New' THEN 0 WHEN 'In progress' THEN 1 ELSE 2 END,created_at DESC LIMIT 200").all()).results;
 const messages=(await env.DB.prepare("SELECT m.id,m.ticket_id,m.author_id,m.author_type,m.message,m.created_at,p.username,p.display_name FROM support_ticket_messages m LEFT JOIN profiles p ON p.user_id=m.author_id WHERE m.ticket_id IN (SELECT id FROM support_tickets ORDER BY created_at DESC LIMIT 200) ORDER BY m.created_at").all()).results;
 return json({tickets,messages});
};
export const onRequestPatch=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in required."},401);if(!(await isAdmin(env,user.id)))return json({error:"You do not have permission to update support tickets."},403);
 let body:any;try{body=await request.json();}catch{return json({error:"Invalid request."},400);}
 const id=String(body.id||""),status=String(body.status||"");if(!id||!["New","In progress","Resolved"].includes(status))return json({error:"Choose a valid ticket and status."},400);
 const ticket=await env.DB.prepare("SELECT id,reference_number,requester_email FROM support_tickets WHERE id=?").bind(id).first<{id:string;reference_number:number;requester_email:string}>();if(!ticket)return json({error:"Ticket not found."},404);
 const reply=typeof body.reply==="string"?body.reply.trim().slice(0,5000):"",note=typeof body.internalNote==="string"?body.internalNote.trim().slice(0,5000):"";
 const statements=[env.DB.prepare("UPDATE support_tickets SET status=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,id)];
 if(reply)statements.push(env.DB.prepare("INSERT INTO support_ticket_messages(id,ticket_id,author_id,author_type,message) VALUES(?,?,?,'admin',?)").bind(crypto.randomUUID(),id,user.id,reply));
 if(note)statements.push(env.DB.prepare("INSERT INTO support_ticket_messages(id,ticket_id,author_id,author_type,message) VALUES(?,?,?,'internal',?)").bind(crypto.randomUUID(),id,user.id,note));
 await env.DB.batch(statements);
 let replySent=false;if(reply){try{replySent=await sendAuthEmail(env,ticket.requester_email,"Reply to your Circlo support ticket #"+ticket.reference_number,reply,"<p>"+reply.replace(/[&<>]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;"}[c]!)).replace(/\n/g,"<br>")+"</p>");}catch{}}
 return json({ok:true,status,replySent});
};
