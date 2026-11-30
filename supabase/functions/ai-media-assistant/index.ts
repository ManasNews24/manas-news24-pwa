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

  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\\s+/i, "");
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  if (!token) return reply(401, { error: "लॉगिन आवश्यक है।" });

  const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
  });
  if (!userRes.ok) return reply(401, { error: "लॉगिन की पुष्टि नहीं हो सकी।" });
  const user = await userRes.json();
  const profileRes = await fetch(`${supabaseUrl}/rest/v1/user_profiles?id=eq.${encodeURIComponent(user.id)}&select=role,is_active`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` },
  });
  if (!profileRes.ok) return reply(403, { error: "उपयोगकर्ता की भूमिका की पुष्टि नहीं हो सकी।" });
  const profiles = await profileRes.json();
  const profile = profiles?.[0];
  if (!profile || profile.is_active === false || !["reporter", "editor", "admin"].includes(profile.role)) {
    return reply(403, { error: "आपको मीडिया एआई उपयोग करने की अनुमति नहीं है।" });
  }

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "अनुरोध पढ़ा नहीं जा सका।" }); }
  const publicUrl = String(input.public_url || "");
  const prefix = `${supabaseUrl}/storage/v1/object/public/news-media/`;
  if (!publicUrl.startsWith(prefix)) return reply(400, { error: "केवल मानस न्यूज-24 मीडिया लाइब्रेरी की फाइल स्वीकार है।" });
  const objectPath = decodeURIComponent(publicUrl.slice(prefix.length).split("?")[0]);
  if (!objectPath || objectPath.includes("..")) return reply(400, { error: "मीडिया पथ मान्य नहीं है।" });
  if (profile.role === "reporter" && !objectPath.startsWith(`${user.id}/`)) {
    return reply(403, { error: "आप केवल अपनी अपलोड की गई फोटो का एआई विवरण बना सकते हैं।" });
  }

  const fileRes = await fetch(publicUrl);
  if (!fileRes.ok) return reply(400, { error: "मीडिया फाइल प्राप्त नहीं हो सकी।" });
  const mime = (fileRes.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!["image/jpeg", "image/png", "image/webp"].includes(mime)) return reply(415, { error: "एआई फोटो विश्लेषण के लिए JPG, PNG या WebP फोटो चुनें।" });
  const bytes = new Uint8Array(await fileRes.arrayBuffer());
  if (bytes.byteLength > 8 * 1024 * 1024) return reply(413, { error: "एआई फोटो विश्लेषण के लिए फोटो 8 MB से छोटी होनी चाहिए।" });
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  const base64 = btoa(binary);

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "एआई सेवा की सुरक्षित API कुंजी कॉन्फ़िगर नहीं है।" });
  const context = [
    `पत्रकार का विषय: ${String(input.subject || "").slice(0, 300)}`,
    `दिया गया स्थान: ${String(input.location || "").slice(0, 150)}`,
    `दिया गया विवरण: ${String(input.notes || "").slice(0, 1200)}`,
    `मौजूदा कैप्शन: ${String(input.caption || "").slice(0, 500)}`,
  ].join("\\n");
  const prompt = `आप मानस न्यूज-24 के मीडिया डेस्क सहायक हैं। संलग्न फोटो को केवल दृश्य सामग्री के आधार पर सावधानी से देखें। हिंदी में छोटा, तथ्यपरक कैप्शन, वेबसाइट Alt Text, दृश्य का तटस्थ विवरण, संभावित समाचार श्रेणी और खोज टैग बनाएं। किसी व्यक्ति की पहचान/नाम, उम्र, जाति, धर्म, पद, घटना की तारीख या स्थान फोटो से अनुमान न लगाएं। फोटो में दिख रही गतिविधि को घटना का प्रमाण न बताएं। संदिग्ध बात को cautions में रखें। यदि दृश्य स्पष्ट नहीं है तो साफ बताएं। फोटो में लिखे पोस्टर/बैनर के पाठ को तभी शामिल करें जब स्पष्ट पढ़ा जा सके। फोटो को सनसनीखेज या प्रचारात्मक न बनाएं। पत्रकार द्वारा दिया गया संदर्भ केवल संकेत है, उसे फोटो से पुष्ट तथ्य न मानें। संदर्भ: ${context}
केवल वैध JSON लौटाएं: {"caption":string,"alt_text":string,"description":string,"category":string,"tags":string[],"cautions":string[]}`;
  let aiRes: Response | null = null;
  for (const model of ["gemini-3.5-flash-lite", "gemini-3.8-flash"]) {
    aiRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }] }],
        generationConfig: { responseMimeType: "application/json", temperature: 0.15 },
      }),
    });
    if (aiRes.ok || aiRes.status !== 404) break;
  }
  if (!aiRes?.ok) {
    const detail = await aiRes?.text().catch(() => "") || "";
    console.error("Media AI provider error", aiRes?.status, detail.slice(0, 300));
    return reply(503, { error: aiRes?.status === 429 ? "एआई उपयोग सीमा पूरी है। कुछ देर बाद प्रयास करें।" : "एआई फोटो विश्लेषण अभी उपलब्ध नहीं है।" });
  }
  const payload = await aiRes.json();
  const generated = payload?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  try {
    const result = JSON.parse(generated);
    if (!result.caption || !result.description) throw new Error("empty");
    return reply(200, { result });
  } catch {
    return reply(502, { error: "एआई से मान्य फोटो विवरण प्राप्त नहीं हुआ।" });
  }
});