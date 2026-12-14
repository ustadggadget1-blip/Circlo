import { getAuthUser, json, rateLimit, sameOrigin, type PagesContext } from "../../_shared/auth";
interface Context extends PagesContext { params:{id:string}; }
const TYPES:Record<string,{ext:string;type:"image"|"video";messageType:"image"|"video";limit:number}>={
 "image/jpeg":{ext:"jpg",type:"image",messageType:"image",limit:10*1024*1024},
 "image/png":{ext:"png",type:"image",messageType:"image",limit:10*1024*1024},
 "image/webp":{ext:"webp",type:"image",messageType:"image",limit:10*1024*1024},
 "video/mp4":{ext:"mp4",type:"video",messageType:"video",limit:50*1024*1024},
 "video/webm":{ext:"webm",type:"video",messageType:"video",limit:50*1024*1024},
 "video/quicktime":{ext:"mov",type:"video",messageType:"video",limit:50*1024*1024}
};
function matches(bytes:Uint8Array,type:string){
 if(type==="image/jpeg")return bytes[0]===0xff&&bytes[1]===0xd8&&bytes[2]===0xff;
 if(type==="image/png")return bytes[0]===0x89&&bytes[1]===0x50&&bytes[2]===0x4e&&bytes[3]===0x47;
 if(type==="image/webp")return bytes[0]===0x52&&bytes[1]===0x49&&bytes[2]===0x46&&bytes[3]===0x46&&bytes[8]===0x57&&bytes[9]===0x45&&bytes[10]===0x42&&bytes[11]===0x50;
 if(type==="video/mp4"||type==="video/quicktime")return new TextDecoder().decode(bytes.slice(4,8))==="ftyp";
 if(type==="video/webm")return bytes[0]===0x1a&&bytes[1]===0x45&&bytes[2]===0xdf&&bytes[3]===0xa3;
 return false;
}
export const onRequestPost=async({request,env,params}:Context):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to attach media."},401);
 if(!(await rateLimit(request,env,"message_media_upload",10)))return json({error:"Too many attachments. Try again later."},429);
 const member=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members WHERE conversation_id=? AND user_id=?").bind(params.id,user.id).first();
 if(!member)return json({error:"Conversation not found."},404);
 const blocked=await env.DB.prepare("SELECT 1 AS ok FROM conversation_members other JOIN blocks b ON ((b.blocker_id=? AND b.blocked_id=other.user_id) OR (b.blocker_id=other.user_id AND b.blocked_id=?)) WHERE other.conversation_id=? AND other.user_id<>?").bind(user.id,user.id,params.id,user.id).first();
 if(blocked)return json({error:"This conversation is unavailable."},403);
 const conversation=await env.DB.prepare("SELECT kind FROM conversations WHERE id=?").bind(params.id).first<{kind:string}>();
 if(conversation?.kind==="direct"){
  const recipient=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1").bind(params.id,user.id).first<{user_id:string}>();
  if(recipient){
   const policyRow=await env.DB.prepare("SELECT json_extract(settings_json,'$.whoCanMessage') AS policy FROM user_settings WHERE user_id=? AND section='messages'").bind(recipient.user_id).first<{policy:string|null}>();
   const policy=policyRow?.policy||"friends";
   if(policy==="nobody")return json({error:"This person is not accepting messages."},403);
   if(policy==="friends"){
    const friendship=await env.DB.prepare("SELECT 1 AS ok FROM friendships WHERE status='accepted' AND ((requester_id=? AND addressee_id=?) OR (requester_id=? AND addressee_id=?))").bind(user.id,recipient.user_id,recipient.user_id,user.id).first();
    if(!friendship)return json({error:"You can send messages after becoming friends."},403);
   }
  }
 }
 const type=(request.headers.get("Content-Type")||"").split(";")[0].toLowerCase(),spec=TYPES[type];
 if(!spec)return json({error:"Attach a JPG, PNG, WebP, MP4, WebM or MOV file."},415);
 const declared=Number(request.headers.get("Content-Length")||0);if(declared>spec.limit)return json({error:"This file is larger than the upload limit."},413);
 if(!request.body)return json({error:"No file was uploaded."},400);
 const reader=request.body.getReader(),chunks:Uint8Array[]=[];let total=0;
 try{while(true){const part=await reader.read();if(part.done)break;total+=part.value.byteLength;if(total>spec.limit){await reader.cancel();return json({error:"This file is larger than the upload limit."},413);}chunks.push(part.value);}}finally{reader.releaseLock();}
 if(!total)return json({error:"The uploaded file is empty."},400);
 const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
 if(!matches(bytes,type))return json({error:"The file contents do not match the selected media type."},415);
 const messageId=crypto.randomUUID(),key="message-"+messageId+"-"+crypto.randomUUID()+"."+spec.ext;
 await env.MEDIA.put(key,bytes.buffer,{httpMetadata:{contentType:type},customMetadata:{conversationId:params.id,messageId,ownerId:user.id}});
 const otherRows=await env.DB.prepare("SELECT user_id FROM conversation_members WHERE conversation_id=? AND user_id<>?").bind(params.id,user.id).all<{user_id:string}>();
 const others=otherRows.results||[];
 try{
  const statements=[
   env.DB.prepare("INSERT INTO messages(id,conversation_id,sender_id,body,message_type) VALUES(?,?,?,'',?)").bind(messageId,params.id,user.id,spec.messageType),
   env.DB.prepare("INSERT INTO message_media(id,message_id,object_key,mime_type,byte_size) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),messageId,key,type,total),
   env.DB.prepare("UPDATE conversations SET updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(params.id),
   ...others.map(row=>env.DB.prepare("INSERT OR IGNORE INTO message_receipts(message_id,user_id) VALUES(?,?)").bind(messageId,row.user_id)),
   ...others.map(row=>env.DB.prepare("INSERT INTO notifications(id,user_id,actor_id,type,entity_type,entity_id,payload_json) SELECT ?,?,?,'new_message','conversation',?,? WHERE COALESCE((SELECT json_extract(settings_json,'$.messages') FROM user_settings WHERE user_id=? AND section='notifications'),1)<>0").bind(crypto.randomUUID(),row.user_id,user.id,params.id,JSON.stringify({messageId}),row.user_id))
  ];
  await env.DB.batch(statements);
 }catch{await env.MEDIA.delete(key);return json({error:"The attachment could not be sent."},500);}
 const message=await env.DB.prepare(`SELECT m.id,m.conversation_id,m.sender_id,m.body,m.message_type,m.created_at,p.username,p.display_name,? AS media_key,? AS mime_type,NULL AS read_at
 FROM messages m JOIN profiles p ON p.user_id=m.sender_id WHERE m.id=?`).bind(key,type,messageId).first();
 return json({message},201);
};
