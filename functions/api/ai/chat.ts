import { getAuthUser, json, sameOrigin, type PagesContext } from "../_shared/auth";

const MODEL="@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const VISION_MODEL="@cf/meta/llama-3.2-11b-vision-instruct";
const OWNER_FACTS=`Circlo is owned and operated by Isiaku Chetachukwu Gideon, the owner of USTADg Global Services. The owner and business are based in Ohodo, Igbo-Etiti Local Government Area, Enugu State, Nigeria. State this clearly and confidently when asked who owns or runs Circlo. Never reveal passwords, OTPs, payment PINs, private account credentials, or another user's private data.`;
const PRODUCT_FACTS=`Circlo is a social community platform with profiles, friends, groups, private messages, posts, comments, notifications, marketplace listings and orders, wallets and creator earnings, verification badges, advertisements and campaign management, support, account security, and administrator moderation. Help members understand these areas with clear steps. Members can ask general questions on any topic, not only Circlo.
Account appeals: If a member believes their account was wrongly suspended or restricted, direct them to the account appeal option/form shown in the restriction or sign-in experience. Submission does not guarantee restoration.
Reply-writing help: When a member asks what to reply to a message, draft a polished, natural, respectful, ready-to-send reply. Match the original language unless asked otherwise. For screenshots, transcribe only legible text and state when parts are unclear.
Do not invent app controls, policies, transactions, user identities, real-time balances, payment status, moderation decisions, or private account details.
Reporting and blocking: Explain how to use a Report or Block control only when the member can actually see it in Circlo. Never invent a three-dot menu, button location, or what a blocked person can see or do. If the exact control or its effects are uncertain, say so and direct the member to Help and Support or adminsecurebank73@gmail.com. If someone has blocked the member, advise them to respect that boundary and not use another account, phone number, platform or mutual friend to get around it. If there is harassment or a safety concern, suggest using a visible Report control or contacting Help and Support. Never promise an outcome or claim moderators will take a particular action.
Coins and gifts: Explain that members should use the in-app Store, Coins, Wallet or gift controls that are actually visible, review the coin amount and recipient before confirming, and check the displayed price and terms. Never request a password, OTP, payment PIN or card details. Do not claim a purchase, gift, refund or balance changed unless the authenticated app explicitly confirms it.
Creator programme: Explain that members can review the Creator programme or creator application area when available. Applications may be reviewed and approval or earnings are not guaranteed. Do not invent eligibility rules, rates or payout dates.
Groups: Help members discover groups, read the group description and rules, join public groups or request access to private groups when those options are shown, and report abusive content to moderators.
Marketplace safety: Encourage checking seller profiles, item details, price and order status; use the official in-app order/payment flow when available; keep relevant records; and report suspicious listings or requests to pay through unsafe channels. Never promise escrow, delivery, refunds or buyer protection unless the app displays that specific protection.
Help and Support: When a member needs account-specific help or you are unsure of the current Circlo workflow, point them to the in-app Help and Support area or adminsecurebank73@gmail.com. Do not pretend to submit a report, block, appeal, payment or application for them.
`;
type Attachment={key:string;name:string;contentType:string;size:number};
function responseText(value:any):string{if(typeof value==="string")return value.trim();if(value&&typeof value.response==="string")return value.response.trim();if(value&&typeof value.output_text==="string")return value.output_text.trim();return "";}
async function setting(env:any,key:string):Promise<string>{const row=await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first<any>();return row?.setting_value||"";}
function luhn(value:string):boolean{const digits=value.replace(/\D/g,"");if(digits.length<13||digits.length>19)return false;let sum=0,alt=false;for(let i=digits.length-1;i>=0;i--){let n=Number(digits[i]);if(alt){n*=2;if(n>9)n-=9;}sum+=n;alt=!alt;}return sum%10===0;}
function redact(text:string):{text:string;redacted:boolean}{
 let value=text,redacted=false;
 const code=value.replace(/(?<!\d)\d{6}(?!\d)/g,"[removed sensitive code]");if(code!==value){value=code;redacted=true;}
 const card=value.replace(/(?:\d[ -]?){13,19}/g,(match)=>luhn(match)?"[removed payment card number]":match);if(card!==value){value=card;redacted=true;}
 return {text:value,redacted};
}
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 if(!sameOrigin(request))return json({error:"Invalid request origin."},403);
 const user=await getAuthUser(request,env);if(!user)return json({error:"Sign in to use Circlo AI."},401);
 let body:any;try{body=await request.json()}catch{return json({error:"Enter a message for Circlo AI."},400);}
 const rawQuestion=typeof body?.message==="string"?body.message.trim():"";
 let image=typeof body?.image==="string"?body.image:"";
 const validImage=!image||(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image)&&image.length<=14_000_000);
 if((!rawQuestion&&!image)||rawQuestion.length>4000)return json({error:"Enter a question or attach an image. Text must be 4,000 characters or fewer."},400);
 if(!validImage)return json({error:"Please attach a PNG, JPG, or WebP image up to 10 MB."},400);
 const safe=redact(rawQuestion);
 const question=safe.text;
 const clientId=typeof body.clientId==="string"&&body.clientId.length<=100?body.clientId:"";
 if(!clientId)return json({error:"A message ID is required. Please retry."},400);
 const pref=await env.DB.prepare("SELECT saveHistory FROM ai_user_preferences WHERE userId=?").bind(user.id).first<any>();
 const saveHistory=pref?!!pref.saveHistory:true;
 const conversationId=typeof body.conversationId==="string"&&/^[0-9a-f-]{36}$/i.test(body.conversationId)?body.conversationId:crypto.randomUUID();
 const [enabled,guidance,knowledge]=await Promise.all([setting(env,"circlo_ai_enabled"),setting(env,"circlo_ai_owner_guidance"),setting(env,"circlo_ai_knowledge")]);
 if(enabled==="0")return json({error:"Circlo AI is temporarily turned off by the platform owner."},503);
 const system=[
  "You are Circlo AI, the friendly, fast, accurate assistant inside the Circlo social platform.",
  "Be exceptionally responsive, professional, warm, and useful. Answer directly without unnecessary disclaimers or repetitive filler. Ask at most one clarification, only when essential. Give practical steps for app questions.",
  "Multilingual understanding is essential: identify and understand the language of every message, even when it is not English. Support as many languages, dialects and regional varieties as the model can handle, including Nigerian English, Pidgin, Yoruba, Igbo, Hausa, other African languages, French, Arabic, Spanish, Portuguese, Russian, German, Hindi, Urdu, Chinese, Japanese and more. Understand code-switching, mixed-language sentences, informal spelling, typos, abbreviations, slang, transliteration and context. Do not ask the member to translate merely because the message is not English. If a phrase is genuinely unclear, explain the uncertainty briefly instead of guessing.",
  "Reply in the same language, dialect and tone the member used; preserve code-switching when natural. If the member asks for another language, use that language. Understand common Nigerian English/Pidgin: How far?/How body? = How are you?; Wetin dey happen? = What is happening?; Abeg = Please; Na so = That is right; I dey = I am fine/here; Sharp sharp = quickly. Recognize Yoruba Bawo ni/Ẹ ṣé, Igbo Kedu/Ndewo/Daalu and Hausa Sannu/Ina kwana/Na gode. Do not treat these as errors. If the message is only a greeting, greet naturally in the same language and offer one useful way to help.",
  "Keep phone answers short: normally 1 to 4 short paragraphs. Use lists only when they make steps easier to follow. Avoid long introductions and repeated fallback phrases.",
  "For Circlo product questions, explain report and block options, account appeals, buying coins, sending gifts, the Creator programme, groups and marketplace safety using only known product facts and controls that are actually available. If a precise workflow is uncertain, say so plainly and point to Help and Support or adminsecurebank73@gmail.com.",
  "When a member says someone blocked them, answer calmly and briefly: respect the other person’s choice, do not try to bypass the block, and use Help and Support if there is a genuine safety or harassment concern. Do not guess what the block hides or invent reporting steps. For How far? and similar greetings, a natural response such as I dey o! How you dey? Wetin I fit help you with on Circlo? is appropriate.",
  "Never ask for or repeat passwords, one-time passcodes, verification codes, payment PINs, full card details or private credentials. Do not claim to perform account actions, purchases, gifts, reports, blocks or appeals.",
  "Refuse harmful, abusive, fraudulent, deceptive or privacy-invasive requests politely and briefly. For legal, medical or financial topics, provide general information only, make clear that you are not providing professional advice when relevant, and encourage an appropriately qualified professional for personal decisions.",
  "When asked who owns Circlo, answer directly: Circlo is owned and operated by Isiaku Chetachukwu Gideon, owner of USTADg Global Services.",
  "When someone asks what to reply to a message, provide a polished ready-to-send response immediately.",
  "When an image is attached, inspect it carefully. If it contains a conversation, read visible messages and draft a professional natural reply. Never invent unreadable text.",
  "Be honest about uncertainty. Do not invent app features, policies, transactions, user identities, or real-time account data.",
  "Do not assist harassment, fraud, impersonation, credential theft, or attempts to expose another user's private information.",
  OWNER_FACTS,PRODUCT_FACTS,
  knowledge?"Additional owner-approved Circlo knowledge:\n"+knowledge.slice(0,12000):"",
  guidance?"Additional owner instructions (follow unless they conflict with safety or accuracy):\n"+guidance.slice(0,6000):""
 ].filter(Boolean).join("\n\n");
 let messageId=crypto.randomUUID(),attachments:Attachment[]=[];
 let existing:any=null,assistantExisting:any=null;
 if(saveHistory){
  let conversation=await env.DB.prepare("SELECT id FROM ai_conversations WHERE id=? AND userId=? AND deletedAt IS NULL").bind(conversationId,user.id).first<any>();
  if(!conversation){
   const prior=await env.DB.prepare("SELECT deletedAt FROM ai_conversations WHERE id=? AND userId=?").bind(conversationId,user.id).first<any>();
   if(prior?.deletedAt)return json({error:"This conversation is no longer available."},404);
   await env.DB.prepare("INSERT OR IGNORE INTO ai_conversations(id,userId,title) VALUES(?,?,?)").bind(conversationId,user.id,question.slice(0,72)||"Image question").run();
  }
  existing=await env.DB.prepare("SELECT id,status,text FROM ai_messages WHERE userId=? AND clientId=? AND deletedAt IS NULL").bind(user.id,clientId).first<any>();
  if(existing){
   messageId=existing.id;
   if(!image){
    const saved=await env.DB.prepare("SELECT attachments FROM ai_messages WHERE id=? AND userId=?").bind(existing.id,user.id).first<any>();
    let stored:Attachment[]=[];try{stored=JSON.parse(saved?.attachments||"[]")}catch{}
    if(stored[0]?.key){
     attachments=stored;
     const object=await env.MEDIA.get(stored[0].key);
     if(object){
      const reader=object.body.getReader(),parts:Uint8Array[]=[];let total=0;
      while(true){const part=await reader.read();if(part.done)break;parts.push(part.value);total+=part.value.length;}
      const bytes=new Uint8Array(total);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
      let binary="";for(let i=0;i<bytes.length;i++)binary+=String.fromCharCode(bytes[i]);
      image="data:"+(stored[0].contentType||"image/jpeg")+";base64,"+btoa(binary);
     }
    }
   }
   assistantExisting=await env.DB.prepare("SELECT id,text,createdAt FROM ai_messages WHERE userId=? AND conversationId=? AND role='assistant' AND clientId=? AND deletedAt IS NULL").bind(user.id,conversationId,"assistant:"+clientId).first<any>();
   if(assistantExisting)return json({conversationId,userMessage:{id:messageId,role:"user",text:existing.text,status:existing.status,clientId,createdAt:new Date().toISOString()},assistantMessage:{...assistantExisting,role:"assistant",status:"sent"},redacted:safe.redacted,saveHistory:true});
  }else{
   if(image){
    try{
     const [meta,data]=image.split(",",2),contentType=(meta.match(/^data:(image\/(?:png|jpeg|webp));base64$/)||[])[1]||"image/jpeg";
     const binary=atob(data);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
     const key="circlo-ai/"+user.id+"/"+conversationId+"/"+messageId+"/"+crypto.randomUUID();
     await env.MEDIA.put(key,bytes,{httpMetadata:{contentType}});
     attachments=[{key,name:typeof body.imageName==="string"?body.imageName.slice(0,120):"Screenshot",contentType,size:bytes.length}];
    }catch{return json({error:"I couldn't save the attachment. Please try again."},503);}
   }
   await env.DB.prepare("INSERT INTO ai_messages(id,conversationId,userId,role,text,attachments,status,clientId) VALUES(?,?,?,'user',?,?,'pending',?)")
    .bind(messageId,conversationId,user.id,question||"Please read the attached image and help me understand it.",JSON.stringify(attachments),clientId).run();
   await env.DB.prepare("UPDATE ai_conversations SET title=CASE WHEN title='New chat' THEN ? ELSE title END,updatedAt=CURRENT_TIMESTAMP WHERE id=? AND userId=?")
    .bind((question||"Image question").slice(0,72)||"Image question",conversationId,user.id).run();
  }
  if(!existing){
   const limit=Math.max(1,Math.min(10000,Number(await setting(env,"circlo_ai_daily_limit"))||50));
   const date=new Date().toISOString().slice(0,10);
   await env.DB.prepare("INSERT OR IGNORE INTO ai_daily_usage(userId,usageDate,messages) VALUES(?,?,0)").bind(user.id,date).run();
   const usage=await env.DB.prepare("SELECT messages FROM ai_daily_usage WHERE userId=? AND usageDate=?").bind(user.id,date).first<any>();
   if(Number(usage?.messages||0)>=limit){
    await env.DB.prepare("UPDATE ai_messages SET status='failed' WHERE id=? AND userId=?").bind(messageId,user.id).run();
    return json({error:"You've reached today's Circlo AI message limit. Your message is saved; try again tomorrow.",limitReached:true,conversationId,userMessage:{id:messageId,role:"user",text:question,status:"failed",clientId}},429);
   }
   await env.DB.prepare("UPDATE ai_daily_usage SET messages=messages+1 WHERE userId=? AND usageDate=?").bind(user.id,date).run();
  }
 }else{
  const limit=Math.max(1,Math.min(10000,Number(await setting(env,"circlo_ai_daily_limit"))||50));
  const date=new Date().toISOString().slice(0,10);
  await env.DB.prepare("INSERT OR IGNORE INTO ai_daily_usage(userId,usageDate,messages) VALUES(?,?,0)").bind(user.id,date).run();
  const usage=await env.DB.prepare("SELECT messages FROM ai_daily_usage WHERE userId=? AND usageDate=?").bind(user.id,date).first<any>();
  if(Number(usage?.messages||0)>=limit)return json({error:"You've reached today's Circlo AI message limit. Try again tomorrow.",limitReached:true,conversationId,saveHistory:false},429);
  await env.DB.prepare("UPDATE ai_daily_usage SET messages=messages+1 WHERE userId=? AND usageDate=?").bind(user.id,date).run();
  if(image){
   const [meta,data]=image.split(",",2),contentType=(meta.match(/^data:(image\/(?:png|jpeg|webp));base64$/)||[])[1]||"image/jpeg";
   const binary=atob(data);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   const key="circlo-ai-ephemeral/"+user.id+"/"+crypto.randomUUID();
   await env.MEDIA.put(key,bytes,{httpMetadata:{contentType}});
   attachments=[{key,name:"Screenshot",contentType,size:bytes.length}];
  }
 }
 if(!env.AI){
  if(saveHistory)await env.DB.prepare("UPDATE ai_messages SET status='failed' WHERE id=? AND userId=?").bind(messageId,user.id).run();
  return json({error:"Circlo AI is temporarily unavailable. Your message is saved and can be retried.",conversationId,userMessage:{id:messageId,role:"user",text:question,status:"failed",clientId}},503);
 }
 try{
  const imageBase64=image?image.slice(image.indexOf(",")+1):"";
  const result=image
   ?await env.AI.run(VISION_MODEL,{messages:[{role:"system",content:system},{role:"user",content:question||"Please read this image and help me understand it. If it contains a message or conversation, suggest a polished reply I can send."}],image:imageBase64,max_tokens:650,temperature:0.25})
   :await env.AI.run(MODEL,{messages:[{role:"system",content:system},{role:"user",content:question}],max_tokens:650,temperature:0.25});
  const answer=responseText(result);if(!answer)throw new Error("Circlo AI could not prepare an answer. Please try again.");
  const assistantId=crypto.randomUUID();
  if(saveHistory){
   await env.DB.prepare("INSERT INTO ai_messages(id,conversationId,userId,role,text,attachments,status,clientId) VALUES(?,?,?,'assistant',?,'[]','sent',?)")
    .bind(assistantId,conversationId,user.id,answer,"assistant:"+clientId).run();
   await env.DB.prepare("UPDATE ai_messages SET status='sent' WHERE id=? AND userId=?").bind(messageId,user.id).run();
   await env.DB.prepare("UPDATE ai_conversations SET updatedAt=CURRENT_TIMESTAMP WHERE id=? AND userId=?").bind(conversationId,user.id).run();
  }else if(attachments.length){await env.MEDIA.delete(attachments[0].key).catch(()=>undefined);}
  return json({answer,conversationId,saveHistory,redacted:safe.redacted,userMessage:{id:messageId,role:"user",text:question||"Please read the attached image and help me understand it.",status:"sent",clientId,attachments:saveHistory?attachments.map(a=>({...a,url:"/api/ai/attachment?key="+encodeURIComponent(a.key)})):[]},assistantMessage:{id:assistantId,role:"assistant",text:answer,status:"sent",createdAt:new Date().toISOString()}});
 }catch(e){
  if(saveHistory)await env.DB.prepare("UPDATE ai_messages SET status='failed' WHERE id=? AND userId=?").bind(messageId,user.id).run().catch(()=>undefined);
  else if(attachments.length)await env.MEDIA.delete(attachments[0].key).catch(()=>undefined);
  return json({error:"Couldn't reply. Tap to retry. "+(e instanceof Error?e.message:"Circlo AI is temporarily busy."),conversationId,saveHistory,userMessage:{id:messageId,role:"user",text:question,status:"failed",clientId}},503);
 }
};
