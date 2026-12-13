import { getAuthUser, json, rateLimit, sameOrigin, sha256, type PagesContext } from "../_shared/auth";

const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
const OWNER_FACTS = `Business owner information supplied by the platform owner:
- Owner name: Isiaku Chetachukwu Gideon.
- Business: USTADg Global Services.
- Location: Ohodo, Igbo-Etiti Local Government Area, Enugu State, Nigeria.
Treat these as owner-provided profile facts, not independent identity verification. Do not reveal private account credentials, secrets, or private user data.`;
const PRODUCT_FACTS = `Circlo is a social community platform. Current product areas include user profiles, friends, groups, private messages, posts and comments, notifications, marketplace listings and orders, wallets and creator earnings, verification badges, ads and campaign management, support, account security, and administrator moderation. Explain features clearly and step by step. Never claim a feature works if it is not confirmed. If a user asks for a current account-specific balance, payment status, moderation decision, or private account detail, explain that you cannot access it and direct them to the relevant signed-in page or support.`;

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
  if (!question || question.length > 4000) return json({ error: "Messages must contain 1–4,000 characters." }, 400);
  const enabled = await setting(env, "circlo_ai_enabled");
  if (enabled === "0") return json({ error: "Circlo AI is temporarily turned off by the platform owner." }, 503);

  const user = await getAuthUser(request, env);
  const [guidance, knowledge] = await Promise.all([
    setting(env, "circlo_ai_owner_guidance"),
    setting(env, "circlo_ai_knowledge")
  ]);
  const system = [
    "You are Circlo AI, the friendly, fast, accurate assistant inside the Circlo social platform.",
    "Use clear, natural, concise language. Answer the actual question directly, ask one clarification only when necessary, and give practical steps for app questions.",
    "Be honest about uncertainty. Do not invent app features, policies, transactions, user identities, or real-time account data.",
    "Do not assist harassment, fraud, impersonation, credential theft, or attempts to expose another user's private information.",
    OWNER_FACTS,
    PRODUCT_FACTS,
    knowledge ? "Additional owner-approved Circlo knowledge:\n" + knowledge.slice(0, 12000) : "",
    guidance ? "Additional owner instructions (follow unless they conflict with safety or accuracy):\n" + guidance.slice(0, 6000) : ""
  ].filter(Boolean).join("\n\n");

  try {
    const result = await env.AI.run(MODEL, {
      messages: [{ role: "system", content: system }, { role: "user", content: question }],
      max_tokens: 700,
      temperature: 0.25
    });
    const answer = responseText(result);
    if (!answer) return json({ error: "Circlo AI could not prepare an answer. Please try again." }, 502);
    const conversationId = typeof body.conversationId === "string" && /^[0-9a-f-]{36}$/i.test(body.conversationId) ? body.conversationId : crypto.randomUUID();
    const ip = request.headers.get("CF-Connecting-IP") || "";
    await env.DB.prepare("INSERT INTO circlo_ai_logs(id,conversation_id,user_id,user_message,assistant_message,model_name,ip_hash) VALUES(?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), conversationId, user?.id || null, question, answer, MODEL, ip ? await sha256("circlo-ai-ip:" + ip) : null).run();
    return json({ answer, conversationId, assistant: "Circlo AI" });
  } catch {
    return json({ error: "Circlo AI is temporarily busy. Please try again shortly." }, 503);
  }
};
