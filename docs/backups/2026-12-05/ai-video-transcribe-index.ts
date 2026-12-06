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
  const profile = (await profileRes.json())?.[0];
  if (!profile || profile.is_active === false || !["reporter", "editor", "admin"].includes(profile.role)) {
    return reply(403, { error: "आपको वीडियो उपशीर्षक सेवा की अनुमति नहीं है।" });
  }

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "अनुरोध पढ़ा नहीं जा सका।" }); }
  const publicUrl = String(input.public_url || "");
  const prefix = `${supabaseUrl}/storage/v1/object/public/news-media/`;
  if (!publicUrl.startsWith(prefix)) return reply(400, { error: "केवल मानस न्यूज-24 मीडिया लाइब्रेरी की वीडियो फाइल स्वीकार है।" });
  const objectPath = decodeURIComponent(publicUrl.slice(prefix.length).split("?")[0]);
  if (!objectPath || objectPath.includes("..")) return reply(400, { error: "मीडिया पथ मान्य नहीं है।" });
  if (profile.role === "reporter" && !objectPath.startsWith(`${user.id}/`)) {
    return reply(403, { error: "संवाददाता केवल अपनी अपलोड की गई वीडियो का विश्लेषण कर सकता है।" });
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "स्वचालित उपशीर्षक सेवा की सुरक्षित API कुंजी उपलब्ध नहीं है।" });

  let googleFileName = "";
  try {
    const videoRes = await fetch(publicUrl);
    if (!videoRes.ok) return reply(400, { error: "अपलोड की गई वीडियो प्राप्त नहीं हो सकी।" });
    const mime = (videoRes.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!["video/mp4", "video/webm", "video/quicktime"].includes(mime)) return reply(415, { error: "स्वचालित उपशीर्षक के लिए MP4, WebM या MOV वीडियो चुनें।" });
    const bytes = new Uint8Array(await videoRes.arrayBuffer());
    if (!bytes.length || bytes.byteLength > 50 * 1024 * 1024) return reply(413, { error: "स्वचालित उपशीर्षक के लिए वीडियो 50 MB से छोटी होनी चाहिए।" });

    const init = await fetch("https://generativelanguage.googleapis.com/upload/v1beta/files", {
      method: "POST",
      headers: {
        "x-goog-api-key": apiKey,
        "X-Goog-Upload-Protocol": "resumable",
        "X-Goog-Upload-Command": "start",
        "X-Goog-Upload-Header-Content-Length": String(bytes.byteLength),
        "X-Goog-Upload-Header-Content-Type": mime,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ file: { display_name: `manas-news-video-${Date.now()}` } }),
    });
    if (!init.ok) throw new Error(init.status === 429 ? "वीडियो विश्लेषण की निःशुल्क उपयोग सीमा पूरी है।" : "वीडियो विश्लेषण अपलोड शुरू नहीं हो सका।");
    const uploadUrl = init.headers.get("x-goog-upload-url") || init.headers.get("X-Goog-Upload-URL");
    if (!uploadUrl) throw new Error("वीडियो विश्लेषण अपलोड लिंक नहीं मिला।");
    const uploaded = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Length": String(bytes.byteLength), "X-Goog-Upload-Offset": "0", "X-Goog-Upload-Command": "upload, finalize", "Content-Type": mime },
      body: bytes,
    });
    if (!uploaded.ok) throw new Error("वीडियो AI विश्लेषण सेवा पर अपलोड नहीं हो सकी।");
    const fileInfo = await uploaded.json();
    googleFileName = fileInfo?.file?.name || fileInfo?.name || "";
    const fileUri = fileInfo?.file?.uri || fileInfo?.uri || "";
    const fileMime = fileInfo?.file?.mimeType || fileInfo?.mimeType || mime;
    if (!googleFileName || !fileUri) throw new Error("वीडियो विश्लेषण फाइल का पता नहीं मिला।");

    let state = fileInfo?.file?.state?.name || fileInfo?.state?.name || "";
    for (let i = 0; state !== "ACTIVE" && state !== "FAILED" && i < 18; i++) {
      await new Promise(resolve => setTimeout(resolve, 2000));
      const statusRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/${googleFileName}`, { headers: { "x-goog-api-key": apiKey } });
      if (!statusRes.ok) break;
      const statusJson = await statusRes.json();
      state = statusJson?.state?.name || "";
    }
    if (state !== "ACTIVE") throw new Error("वीडियो विश्लेषण अभी तैयार नहीं हुआ। कुछ देर बाद पुनः प्रयास करें।");

    const prompt = `इस समाचार वीडियो की बोली गई आवाज को यथासंभव शब्दशः हिंदी में लिखें। केवल वास्तविक रूप से सुनाई देने वाले शब्द लिखें; कोई वाक्य, नाम, स्थान, पद, संख्या या बयान न गढ़ें। अस्पष्ट शब्दों को [अस्पष्ट] लिखें। वाक्यों को छोटे, पढ़ने योग्य उपशीर्षक खंडों में बांटें। हर खंड का start और end वीडियो के समय के सेकंड में दें, start 0 से शुरू हो, end start से बड़ा हो। अधिकतम 7 शब्द प्रति खंड रखें, लेकिन अर्थ न बदलें। दृश्य देखकर कथन न जोड़ें। यदि आवाज या भाषण नहीं है तो segments खाली दें। केवल JSON दें: {"segments":[{"start":0.0,"end":2.4,"text":"बोले गए वास्तविक शब्द"}]}`;
    let generated = "";
    for (const model of ["gemini-3.5-flash-lite", "gemini-2.5-flash"]) {
      const ai = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
        body: JSON.stringify({
          contents: [{ parts: [{ file_data: { file_uri: fileUri, mime_type: fileMime } }, { text: prompt }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.1, maxOutputTokens: 8192 },
        }),
      });
      if (ai.ok) {
        const payload = await ai.json();
        generated = payload?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
        break;
      }
      if (ai.status !== 404) throw new Error(ai.status === 429 ? "वीडियो उपशीर्षक की निःशुल्क AI सीमा पूरी है।" : "वीडियो से उपशीर्षक तैयार नहीं हो सके।");
    }
    const parsed = JSON.parse(generated);
    const segments = Array.isArray(parsed?.segments) ? parsed.segments : [];
    const safe = segments.filter((x: any) => Number.isFinite(Number(x.start)) && Number.isFinite(Number(x.end)) && Number(x.start) >= 0 && Number(x.end) > Number(x.start) && typeof x.text === "string" && x.text.trim()).slice(0, 800)
      .map((x: any) => ({ start: Number(x.start), end: Number(x.end), text: x.text.trim().slice(0, 180) }));
    if (segments.length && !safe.length) throw new Error("AI से समयबद्ध उपशीर्षक मान्य रूप में नहीं मिले।");
    return reply(200, { segments: safe, count: safe.length, notice: "स्वचालित उपशीर्षक तैयार हैं। प्रकाशन से पहले संपादकीय जाँच आवश्यक है।" });
  } catch (error) {
    console.error("Video transcription failed:", String(error).slice(0, 500));
    return reply(503, { error: error instanceof Error ? error.message : "स्वचालित उपशीर्षक अभी उपलब्ध नहीं हैं।" });
  } finally {
    if (googleFileName && apiKey) {
      fetch(`https://generativelanguage.googleapis.com/v1beta/${googleFileName}`, { method: "DELETE", headers: { "x-goog-api-key": apiKey } }).catch(() => {});
    }
  }
});