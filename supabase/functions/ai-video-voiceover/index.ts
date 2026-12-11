import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "केवल POST अनुरोध स्वीकार है।" });
  const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  if (!token) return reply(401, { error: "लॉगिन आवश्यक है।" });
  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (!userRes.ok) return reply(401, { error: "लॉगिन की पुष्टि नहीं हो सकी।" });
  const user = await userRes.json();
  const profileRes = await fetch(`${supabaseUrl}/rest/v1/user_profiles?id=eq.${encodeURIComponent(user.id)}&select=role,is_active`, { headers: { apikey: anonKey, Authorization: `Bearer ${token}` } });
  if (!profileRes.ok) return reply(403, { error: "भूमिका की पुष्टि नहीं हो सकी।" });
  const profile = (await profileRes.json())?.[0];
  if (!profile || profile.is_active === false || !["reporter", "editor", "admin"].includes(profile.role)) return reply(403, { error: "आपको वाइस ओवर सेवा की अनुमति नहीं है।" });
  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "अनुरोध पढ़ा नहीं जा सका।" }); }
  const script = String(input.script || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  if (!script || script.length > 1800) return reply(400, { error: "वाइस ओवर का तथ्यात्मक पाठ खाली है या 1,800 अक्षरों से अधिक है।" });
  // Zero-cost safety lock: Gemini is blocked until free commercial-use terms and billing protections are verified.
  return reply(503, { error: "AI वॉयसओवर फिलहाल सुरक्षा कारणों से बंद है। कोई Gemini API कॉल या भुगतान नहीं किया गया। बिना भुगतान वाली सेवा की पुष्टि होने पर ही इसे फिर चालू किया जाएगा।" });
  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "वाइस ओवर की सुरक्षित AI कुंजी उपलब्ध नहीं है।" });
  try {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent", {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: script }] }],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            languageCode: "hi-IN",
            voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } }
          }
        }
      }),
      signal: AbortSignal.timeout(90000)
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.error("TTS provider response", response.status, detail.slice(0, 350));
      if (response.status === 429) return reply(429, { error: "वाइस ओवर की निःशुल्क AI उपयोग सीमा पूरी हो गई है। कोई भुगतान स्वतः नहीं किया गया।" });
      return reply(503, { error: "हिंदी वाइस ओवर अभी तैयार नहीं हो सका।" });
    }
    const data = await response.json();
    const part = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.inlineData?.data || p.inline_data?.data);
    const audio = part?.inlineData || part?.inline_data;
    if (!audio?.data || !String(audio.mimeType || audio.mime_type || "").startsWith("audio/")) return reply(502, { error: "AI से मान्य ऑडियो प्राप्त नहीं हुआ।" });
    return reply(200, { audio_base64: audio.data, mime_type: audio.mimeType || audio.mime_type || "audio/wav", notice: "वाइस ओवर तैयार है; प्रकाशन से पहले उच्चारण और तथ्य जांचें।" });
  } catch (error) {
    console.error("Video voiceover failed:", String(error).slice(0, 400));
    return reply(503, { error: error instanceof Error ? error.message : "वाइस ओवर सेवा अस्थायी रूप से उपलब्ध नहीं है।" });
  }
});