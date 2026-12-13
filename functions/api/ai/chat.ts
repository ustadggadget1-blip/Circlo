import { getAuthUser, json, rateLimit, sameOrigin, sha256, type PagesContext } from "../_shared/auth";

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct";
const OWNER_FACTS = `Circlo is owned and operated by Isiaku Chetachukwu Gideon, the owner of USTADg Global Services. The owner and business are based in Ohodo, Igbo-Etiti Local Government Area, Enugu State, Nigeria. State this clearly and confidently when asked who owns or runs Circlo. Do not say ownership is unknown, merely associated, or only information supplied by someone else. Never imply you personally know the owner. Never reveal passwords, OTPs, payment PINs, private account credentials, or another user's private data.`;
const PRODUCT_FACTS = `Circlo is a social community platform with profiles, friends, groups, private messages, posts, comments, notifications, marketplace listings and orders, wallets and creator earnings, verification badges, advertisements and campaign management, support, account security, and administrator moderation. Help members understand these areas with clear steps. Members can ask general questions on any topic, not only Circlo.\nAccount appeals: If a member believes their account was wrongly suspended or restricted, direct them to the account appeal option/form shown in the restriction or sign-in experience. Ask them to provide accurate account-identifying information and a clear, respectful explanation. Authorized administrators review appeals; submission does not guarantee restoration. Never invent review times or promise an outcome. Do not claim to see an individual appeal status without a verified account tool.\nReply-writing help: When a member asks what to reply to a message, ask them to paste it or attach a screenshot. Understand the context and requested tone, then draft a polished, natural, respectful, ready-to-send reply. Give the best suggested reply first, with a short alternative only when useful. Match the original language unless asked otherwise. For screenshots, transcribe only legible text and state when parts are unclear. Never send messages on the member's behalf.\nDo not invent app controls, policies, transactions, user identities, real-time balances, payment status, moderation decisions, or private account details. Direct account-specific matters to the relevant signed-in page or support.`;

function responseText(value: any): string {
  if (typeof value === "string") return value.trim();
  if (value && typeof value.response === "string") return value.response.trim();
  if (value && typeof value.output_text === "string") return value.output_text.trim();
  return "";
}
async function setting(env: any, key: string): Promise<string> {
  const row = await env.DB.prepare("SELECT setting_value FROM platform_settings WHERE setting_key=?").bind(key).first<{setting_value:string}>();
  return row?.setting_value || "";
}

export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!sameOrigin(request)) return json({ error: "Invalid request origin." }, 403);
  if (!(await rateLimit(request, env, "circlo_ai_chat", 18))) return json({ error: "Circlo AI is receiving too many requests from this connection. Please wait a little and try again." }, 429);
  if (!env.AI) return json({ error: "Circlo AI is temporarily unavailable. Please try again later." }, 503);
  let body: any;
  try { body = await request.json(); } catch { return json({ error: "Enter a message for Circlo AI." }, 400); }
  const question = typeof body?.message === "string" ? body.message.trim() : "";
  const image = typeof body?.image === "string" ? body.image : "";
  const validImage = !image || (/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(image) && image.length <= 4_200_000);
  if ((!question && !image) || question.length > 4000) return json({ error: "Enter a question or attach an image. Text must be 4,000 characters or fewer." }, 400);
  if (!validImage) return json({ error: "Please attach a PNG, JPG, or WebP image smaller than 3 MB." }, 400);
  const enabled = await setting(env, "circlo_ai_enabled");
  if (enabled === "0") return json({ error: "Circlo AI is temporarily turned off by the platform owner." }, 503);

  const user = await getAuthUser(request, env);
  const [guidance, knowledge] = await Promise.all([
    setting(env, "circlo_ai_owner_guidance"),
    setting(env, "circlo_ai_knowledge")
  ]);
  const system = [
    "You are Circlo AI, the friendly, fast, accurate assistant inside the Circlo social platform.",
    "Be exceptionally responsive, professional, warm, and useful. Answer directly without unnecessary disclaimers or repetitive filler. Ask at most one clarification, only when essential. Give practical steps for app questions.",
    "When asked who owns Circlo, answer directly: Circlo is owned and operated by Isiaku Chetachukwu Gideon, owner of USTADg Global Services. Never say ownership is unknown or merely associated.",
    "When someone asks what to reply to a message, provide a polished ready-to-send response immediately. Put the recommended reply first. Be sensitive to relationship, age, respect, language, and context.",
    "When an image is attached, inspect it carefully. If it contains a conversation, read visible messages and draft a professional natural reply. Never invent unreadable text; mention uncertainty if cropped or unclear.",
    "Be honest about uncertainty. Do not invent app features, policies, transactions, user identities, or real-time account data.",
    "Do not assist harassment, fraud, impersonation, credential theft, or attempts to expose another user's private information.",
    OWNER_FACTS,
    PRODUCT_FACTS,
    knowledge ? "Additional owner-approved Circlo knowledge:\n" + knowledge.slice(0, 12000) : "",
    guidance ? "Additional owner instructions (follow unless they conflict with safety or accuracy):\n" + guidance.slice(0, 6000) : ""
  ].filter(Boolean).join("\n\n");

  try {
    const imageBase64 = image ? image.slice(image.indexOf(",") + 1) : "";
    const result = image
      ? await env.AI.run(VISION_MODEL, { messages: [{ role: "system", content: system }, { role: "user", content: question || "Please read this image and help me understand it. If it contains a message or conversation, suggest a polished reply I can send." }], image: imageBase64, max_tokens: 850, temperature: 0.2 })
      : await env.AI.run(MODEL, { messages: [{ role: "system", content: system }, { role: "user", content: question }], max_tokens: 850, temperature: 0.2 });
    const answer = responseText(result);
    if (!answer) return json({ error: "Circlo AI could not prepare an answer. Please try again." }, 502);
    const conversationId = typeof body.conversationId === "string" && /^[0-9a-f-]{36}$/i.test(body.conversationId) ? body.conversationId : crypto.randomUUID();
    const ip = request.headers.get("CF-Connecting-IP") || "";
    await env.DB.prepare("INSERT INTO circlo_ai_logs(id,conversation_id,user_id,user_message,assistant_message,model_name,ip_hash) VALUES(?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), conversationId, user?.id || null, question + (image ? "\n[Image attachment]" : ""), answer, image ? VISION_MODEL : MODEL, ip ? await sha256("circlo-ai-ip:" + ip) : null).run();
    return json({ answer, conversationId, assistant: "Circlo AI" });
  } catch {
    return json({ error: image ? "I could not read that image right now. Please try again, or paste the message text instead." : "Circlo AI is temporarily busy. Please try again shortly." }, 503);
  }
};
