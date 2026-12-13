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
function luhn(value:string):boolean{const digits=value.replace(/\D/g,"");if(digits.length<13||digits.length>19)return false;let sum=0,alt=false;for(let i=digits.length-1;i>=0;i--){let n=Number(digits[i]);if(alt){n*=2;if(n>9)n-=9;}sum+=n;alt=!alt;}return sum%10===0;}
function redact(text:string):{text:string;redacted:boolean}{
 let value=text,redacted=false;
 const code=value.replace(/(?<!\d)\d{6}(?!\d)/g,"[removed sensitive code]");if(code!==value){value=code;redacted=true;}
 const card=value.replace(/(?:\d[ -]?){13,19}/g,(match)=>luhn(match)?"[removed payment card number]":match);if(card!==value){value=card;redacted=true;}
 return {text:value,redacted};
}
export const onRequestPost=async({request,env}:PagesContext):Promise<Response>=>{
 try{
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
 const settingRows=await env.DB.prepare("SELECT setting_key,setting_value FROM platform_settings WHERE setting_key LIKE 'circlo_ai_%'").all<any>();
 const config:Record<string,string>={};
 for(const row of settingRows.results||[])config[row.setting_key]=row.setting_value;
 const value=(key:string,fallback:string)=>config["circlo_ai_"+key]??fallback;
 if(value("enabled","1")==="0")return json({error:"Circlo AI is temporarily turned off by the platform owner."},503);
 const multilingual=value("multilingual","1")!=="0";
 const imageUnderstanding=value("image_understanding","1")!=="0";
 if(image&&!imageUnderstanding)return json({error:"Image understanding is temporarily disabled by the Circlo administrator."},403);
 const tone=value("tone","friendly");
 const toneInstruction=({friendly:"Be friendly, helpful and approachable.",professional:"Be professional, respectful and clear.",casual:"Be casual and conversational without becoming careless.",warm:"Be warm, patient and supportive.",direct:"Be direct and concise; lead with the answer."} as Record<string,string>)[tone]||"Be friendly, helpful and approachable.";
 const languageMode=value("language_mode","same");
 const languageInstruction=!multilingual?"Reply in clear English. Do not claim to understand text you cannot interpret.":
  languageMode==="english"?"Always reply in English, while still understanding the member's original language.":
  languageMode==="preferred"?"Reply in "+value("preferred_language","English")+". Understand the language the member writes in, but use the selected reply language.":
  "Detect the member's language and reply in that same language, dialect and tone. Support as many languages as the model can handle, including Nigerian English and Pidgin, Yoruba, Igbo, Hausa, other African languages, French, Arabic, Spanish, Portuguese, Russian, German, Hindi, Urdu, Chinese, Japanese and more. Understand code-switching, mixed-language sentences, informal spelling, typos, abbreviations, slang and transliteration. Never ask for translation just because the message is not English. If genuinely uncertain, say so briefly instead of guessing.";
 const responseLength=value("response_length","short");
 const lengthInstruction=({short:"Keep most answers to 1–3 concise sentences or a few short bullets.",balanced:"Give a useful answer with enough detail, usually 1–4 short paragraphs.",detailed:"Give thorough explanations and practical steps, but avoid repetition."} as Record<string,string>)[responseLength]||"Keep answers concise and useful.";
 const speedMode=value("speed_mode","fast");
 const maxTokens=speedMode==="fast"?320:speedMode==="thorough"?900:600;
 const rawTemperature=Number(value("temperature","0.25"));
 const temperature=Number.isFinite(rawTemperature)?Math.max(0,Math.min(1,rawTemperature)):0.25;
 const generalQuestions=value("general_questions","1")!=="0";
 const greetingReplies=value("greeting_replies","1")!=="0";
 const personality=value("personality","").slice(0,2000);
 const guidance=value("owner_guidance","").slice(0,6000);
 const responseRules=value("response_rules","").slice(0,6000);
 const knowledge=value("knowledge","").slice(0,12000);
 const system=[
  image?"IMAGE-FIRST MODE: The attached image is the primary source for this request. Answer the exact question using what is visibly present in the image. Do not describe Circlo or repeat its feature list unless the image itself visibly shows Circlo or the member asks about Circlo. For a question like 'What is this?', identify the visible subject directly. If the image is a screenshot, explain the screen or read its visible content. Never substitute background knowledge about Circlo for visual inspection. If the image cannot be interpreted, say what is unclear instead of guessing.":"You are Circlo AI, the assistant inside the Circlo social platform.",
  "Answer directly, quickly and accurately. Avoid filler and repetitive fallback phrases. Ask at most one clarification, only when essential. Give practical steps for app questions.",
  toneInstruction,languageInstruction,lengthInstruction,
  personality?"Additional personality direction from the platform owner:\n"+personality:"",
  greetingReplies?"When the message is only a greeting, greet naturally in the configured reply language and offer one useful way to help.":"Do not extend small talk; acknowledge greetings briefly and invite the member to ask their question.",
  generalQuestions?"Members may ask general questions beyond Circlo. Answer helpfully within your knowledge and be honest about uncertainty.":"Focus on Circlo features, account help and platform support. Politely explain that unrelated general questions are outside this assistant's configured scope.",
  "Understand common Nigerian English/Pidgin: How far?/How body? = How are you?; Wetin dey happen? = What is happening?; Abeg = Please; Na so = That is right; I dey = I am fine/here; Sharp sharp = quickly. Recognize Yoruba Bawo ni/Ẹ ṣé, Igbo Kedu/Ndewo/Daalu and Hausa Sannu/Ina kwana/Na gode.",
  "For Circlo product questions, explain report and block options, account appeals, buying coins, sending gifts, the Creator programme, groups and marketplace safety using only known product facts and controls that are actually available. If a precise workflow is uncertain, say so plainly and point to Help and Support or adminsecurebank73@gmail.com.",
  "When a member says someone blocked them, respect the other person's choice and do not help bypass the block. Never guess what the block hides or invent reporting steps.",
  "Never ask for or repeat passwords, one-time passcodes, verification codes, payment PINs, full card details or private credentials. Do not claim to perform account actions, purchases, gifts, reports, blocks or appeals.",
  "Refuse harmful, abusive, fraudulent, deceptive or privacy-invasive requests. For legal, medical or financial topics, provide general information only and recommend a qualified professional for personal decisions.",
  "When asked who owns Circlo, answer directly: Circlo is owned and operated by Isiaku Chetachukwu Gideon, owner of USTADg Global Services.",
  "When someone asks what to reply to a message, provide a polished ready-to-send reply immediately.",
  "IMAGE UNDERSTANDING: You can inspect attached images. Carefully examine the whole image, identify visible objects, people, scenes, diagrams, documents, screenshots, charts and UI elements, and answer the exact question the member asked about it. For screenshots of chats, read the visible messages in order, identify who said what when clear, understand the context and draft a natural reply if requested. For documents, extract and explain legible text. For errors, explain what the message means and practical next steps. For charts, describe labels, trends and values only when legible. Never claim you cannot view images when an image was supplied to this vision model. Do not hallucinate text or details; clearly distinguish visible facts from uncertain interpretation and ask for a clearer crop only if essential.",
  "CONVERSATION CONTINUITY: Treat recent messages below as the ongoing conversation, not isolated prompts. Resolve short follow-ups such as 'what should I say?', 'explain it', 'continue', 'do it', 'what about this?' and 'where did we stop?' using the recent context. Remember the current topic, the user's goal, decisions already made, and the last unfinished step. If asked to continue, continue from the last assistant answer or incomplete step without repeating the whole explanation or restarting. If the user sends a new image, relate it to the prior discussion when relevant. Never pretend to remember messages that are not in the supplied history.",
  "Be honest about uncertainty. Do not invent app features, policies, transactions, user identities, real-time account data or completed actions.",
  "Do not assist harassment, fraud, impersonation, credential theft, or attempts to expose another user's private information.",
  OWNER_FACTS,PRODUCT_FACTS,
  knowledge?"Additional owner-approved Circlo knowledge:\n"+knowledge:"",
  guidance?"Additional owner instructions (follow unless they conflict with safety or accuracy):\n"+guidance:"",
  responseRules?"Additional owner-configured answer rules and formatting (follow unless they conflict with safety, accuracy or platform policy):\n"+responseRules:""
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
   const limit=Math.max(1,Math.min(10000,Number(value("daily_limit","50"))||50));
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
  const limit=Math.max(1,Math.min(10000,Number(value("daily_limit","50"))||50));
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
  // Build context from the authenticated user's saved conversation. Exclude the current
  // pending user message so retries do not duplicate it in the model prompt.
  let priorMessages:{role:"user"|"assistant";content:string}[]=[];
  if(saveHistory){
   const rows=(await env.DB.prepare("SELECT role,text FROM ai_messages WHERE conversationId=? AND userId=? AND deletedAt IS NULL AND id<>? ORDER BY createdAt DESC LIMIT 14").bind(conversationId,user.id,messageId).all<any>()).results||[];
   priorMessages=rows.reverse().filter((m:any)=>(m.role==="user"||m.role==="assistant")&&typeof m.text==="string"&&m.text.trim()).map((m:any)=>({role:m.role,content:String(m.text).slice(0,5000)}));
  }else if(Array.isArray(body.history)){
   priorMessages=body.history.slice(-12).filter((m:any)=>m&&["user","assistant"].includes(m.role)&&typeof m.text==="string").map((m:any)=>({role:m.role,content:redact(m.text.slice(0,4000)).text}));
  }
  const modelMessages:any[]=[{role:"system",content:system},...priorMessages];
  const currentPrompt=question||(image?"Please inspect this image carefully and explain what it shows.":"");
  if(image){
   // Pass the image as a multimodal content part in the user message.
   // Workers AI's current chat schema accepts image_url data URIs here.
   modelMessages.push({role:"user",content:[
    {type:"text",text:currentPrompt+"\n\nInspect the attached image itself and answer the member's exact request. If no specific question was asked, briefly describe what is visible and ask what they want to know."},
    {type:"image_url",image_url:{url:image}}
   ]});
  }else{
   modelMessages.push({role:"user",content:currentPrompt});
  }
  const result=await env.AI.run(image?VISION_MODEL:MODEL,{messages:modelMessages,max_tokens:maxTokens,temperature});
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
 }catch(error){
  console.error("Circlo AI request failed unexpectedly:",error);
  return json({error:"Circlo AI hit a temporary server problem. Your message may not have been processed. Please retry in a moment."},500);
 }
};
