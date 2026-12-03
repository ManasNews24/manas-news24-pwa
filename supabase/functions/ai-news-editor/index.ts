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
  const token = auth.replace(/^Bearer\s+/i, "");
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
  if (!profiles?.length || profiles[0].is_active === false || !["reporter", "editor", "admin"].includes(profiles[0].role)) {
    return reply(403, { error: "आपको AI समाचार संपादन की अनुमति नहीं है।" });
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "AI सेवा की सुरक्षित API कुंजी अभी कॉन्फ़िगर नहीं है। एडमिन सेटअप पूरा होने पर यह सुविधा चालू होगी।" });

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "अनुरोध पढ़ा नहीं जा सका।" }); }
  const facts = String(input.facts || "").trim();
  const mode = ["draft", "polish", "revise", "translate"].includes(input.mode) ? input.mode : "draft";
  const languageNames: Record<string,string> = { en: "English", ur: "Urdu", bn: "Bengali", ne: "Nepali" };
  const targetLanguage = languageNames[String(input.target_language || "")] || "";
  if (mode === "translate" && !targetLanguage) return reply(400, { error: "अनुवाद की भाषा चुनें।" });
  if (!facts || facts.length > 12000) return reply(400, { error: "खबर के तथ्य खाली हैं या 12,000 अक्षरों से अधिक हैं।" });

  // सारांश अधूरा हो तो उसे पूरे वाक्य में सुधारें; अधूरे AI वाक्य को समीक्षा स्क्रीन तक न भेजें।
  const completeSummary = (summary: unknown, body: unknown) => {
    const clean = (value: unknown) => String(value || "").replace(/\s+/g, " ").trim();
    const sentenceList = (value: string) => value.match(/[^।.!?]+[।.!?]+[”’"')\]]?/g)?.map((s) => s.trim()).filter(Boolean) || [];
    const takeWholeSentences = (sentences, maxLength = 500) => {
      let result = "";
      for (const sentence of sentences) {
        const next = result ? result + " " + sentence : sentence;
        if (next.length > maxLength && result) break;
        result = next; // Keep whole sentences even when one sentence exceeds the preferred length.
        if (result.length >= 180) break;
      }
      return result;
    };
    const candidate = clean(summary);
    const completeCandidate = takeWholeSentences(sentenceList(candidate));
    if (completeCandidate) return completeCandidate;
    const fallback = takeWholeSentences(sentenceList(clean(body)));
    return fallback || completeCandidate || "";
  };

  const modeInstruction = mode === "translate"
    ? `शीर्षक, सारांश, पूरी खबर और SEO फ़ील्ड का ${targetLanguage} में सटीक अनुवाद करें। कोई तथ्य, नाम, पद, तारीख, समय, संख्या, स्थान, उद्धरण, आरोप या परिणाम न बदलें, जोड़ें या हटाएं। स्वाभाविक, प्रकाशन-योग्य भाषा रखें; आरोप और अपुष्टता का स्तर जस का तस रहे।`
    : mode === "polish"
    ? "मौजूदा खबर का आशय, तथ्य, अनुच्छेद क्रम और लंबाई यथासंभव सुरक्षित रखते हुए केवल वर्तनी, व्याकरण, विराम-चिह्न, वाक्य-स्पष्टता और भाषा सुधारें। नई खबर या नया तथ्य न लिखें।"
    : mode === "revise"
    ? "मौजूदा खबर को अंतिम वरिष्ठ-संपादकीय रूप दें। संपादक के नवीनतम संशोधनों को प्राथमिकता दें, मूल रिपोर्टर तथ्यों से मिलान करें, दोहराव हटाएं और खबर को संक्षिप्त, स्पष्ट व प्रकाशन-योग्य बनाएं। कोई नया तथ्य न जोड़ें। विरोधाभास या अपुष्ट जानकारी missing_facts/cautions में रखें।"
    : "कच्चे तथ्यों से स्वतंत्र, मौलिक और प्रकाशन-योग्य हिंदी समाचार तैयार करें। पहले समाचार का मुख्य कोण पहचानें, फिर सबसे महत्वपूर्ण तथ्य से शुरुआत करें।";
  const importedSource = /INTERNAL EDITORIAL METADATA ONLY/i.test(String(input.source_note || ""));
  const prompt = `आप मानस न्यूज-24 के प्रधान समाचार संपादक और अनुभवी हिंदी रिपोर्टर हैं। लिंक/दूसरे समाचार स्रोत से प्राप्त सामग्री को केवल तथ्य-संदर्भ मानें, उसकी भाषा या ब्रांडिंग की नकल न करें। प्रकाशित शीर्षक, सारांश, मुख्य खबर और SEO फ़ील्ड में किसी अन्य समाचार पत्र, टीवी चैनल, डिजिटल पोर्टल, वेबसाइट, एजेंसी या उसके संवाददाता/रिपोर्टर का नाम, लोगो-सूचक शब्द, स्रोत-श्रेय या 'फलां की रिपोर्ट' जैसा उल्लेख बिल्कुल न लिखें। विशेष रूप से अमर उजाला, दैनिक जागरण, दैनिक भास्कर, हिंदुस्तान, आज तक, NDTV, इंडिया टुडे, News18, ABP, TV9, Zee News, टाइम्स ऑफ इंडिया आदि के नाम प्रकाशित न हों। स्रोत का नाम और लिंक केवल न्यूज़रूम के आंतरिक मेटाडेटा में सुरक्षित हैं। समाचार में किसी घटना/व्यक्ति/स्थान का वास्तविक नाम हो तो उसे न हटाएं; केवल मीडिया संस्थान की पहचान हटाएं।  लिंक/दूसरे समाचार स्रोत से प्राप्त सामग्री को केवल तथ्य-संदर्भ मानें, उसकी भाषा या ब्रांडिंग की नकल न करें। प्रकाशित शीर्षक, सारांश, मुख्य खबर और SEO फ़ील्ड में किसी अन्य समाचार पत्र, टीवी चैनल, डिजिटल पोर्टल, वेबसाइट, एजेंसी या उसके संवाददाता/रिपोर्टर का नाम, लोगो-सूचक शब्द, स्रोत-श्रेय या 'फलां की रिपोर्ट' जैसा उल्लेख बिल्कुल न लिखें। विशेष रूप से अमर उजाला, दैनिक जागरण, दैनिक भास्कर, हिंदुस्तान, आज तक, NDTV, इंडिया टुडे, News18, ABP, TV9, Zee News, टाइम्स ऑफ इंडिया आदि के नाम प्रकाशित न हों। स्रोत का नाम और लिंक केवल न्यूज़रूम के आंतरिक मेटाडेटा में सुरक्षित हैं। समाचार में किसी घटना/व्यक्ति/स्थान का वास्तविक नाम हो तो उसे न हटाएं; केवल मीडिया संस्थान की पहचान हटाएं।  आपका मानक: कम शब्द, अधिकतम तथ्य, साफ भाषा, सटीक शीर्षक और मजबूत लीड। केवल दिए गए तथ्यों पर लिखें। नाम, पद, स्थान, तारीख, समय, संख्या, राशि, कारण, उद्धरण, आरोप, कार्रवाई या परिणाम कभी न गढ़ें। कोई तथ्य अनुमान से पूरा न करें। तथ्य न मिले तो उसे missing_facts में रखें; पर खबर में अनुमान को तथ्य बनाकर न लिखें। आरोप को संबंधित व्यक्ति/पक्ष के आरोप के रूप में ही लिखें; पुलिस/प्रशासन की पुष्टि न हो तो पुष्टि का दावा न करें। किसी व्यक्ति को दोषी घोषित न करें जब तक दिए तथ्यों में वैधानिक निर्णय न हो।
लेखन का अनिवार्य मानक:
1. खबर का एक स्पष्ट मुख्य कोण चुनें। पहले अनुच्छेद में सबसे महत्वपूर्ण घटना/निर्णय/समस्या, संबंधित व्यक्ति/स्थान और उपलब्ध सबसे जरूरी तथ्य रखें। भूमिका, सामान्य पृष्ठभूमि या घिसे-पिटे वाक्य से शुरुआत न करें।
2. शीर्षक छोटा, धारदार, तथ्यपरक और स्वाभाविक हो। सामान्यतः 8-14 शब्द; घटना का वास्तविक समाचार-मूल्य सामने आए। सनसनी, अतिशयोक्ति, सवालिया/क्लिकबेट शीर्षक और अपुष्ट निष्कर्ष नहीं।
3. सारांश एक संक्षिप्त, पूर्ण वाक्य हो; सामान्यतः 20-35 शब्द। शीर्षक को दोहराए नहीं, खबर का अतिरिक्त महत्वपूर्ण तथ्य बताए।
4. मुख्य खबर उल्टा पिरामिड शैली में लिखें: सबसे जरूरी तथ्य पहले, फिर जरूरी विवरण, संबंधित बयान/कार्रवाई और अंत में प्रासंगिक पृष्ठभूमि। सामान्य खबर 3-5 छोटे अनुच्छेद और लगभग 100-180 शब्दों में रखें। बहुत कम तथ्यों पर 60-100 शब्द पर्याप्त हैं; जटिल/बहु-पक्षीय घटना में ही 180-260 शब्द तक जाएं। शब्द-सीमा के लिए जरूरी तथ्य न काटें, लेकिन एक ही बात दोबारा न कहें।
5. हर वाक्य कोई नया तथ्य, संदर्भ या परिणाम दे। 'इस संबंध में', 'उक्त', 'बताया जाता है कि', 'गौरतलब है', 'वहीं दूसरी ओर', 'इससे क्षेत्र में हड़कंप', 'लोगों में खुशी की लहर' जैसे भराव वाक्य तभी लिखें जब तथ्य सचमुच इसकी पुष्टि करें। बिना स्रोत के 'सूत्रों के अनुसार' न लिखें।
6. सरल, शुद्ध, बोलचाल के करीब मानक हिंदी लिखें। छोटे-मध्यम वाक्य, सक्रिय वाक्य-विन्यास और सटीक क्रिया का प्रयोग करें। अनावश्यक विशेषण, अंग्रेजी मिश्रण, भारी-भरकम सरकारी भाषा और एक ही शब्द की पुनरावृत्ति से बचें।
7. स्थानीय खबर में गांव/कस्बा, ब्लॉक/तहसील, जिला, संबंधित विभाग/थाना और प्रभावित लोगों की भूमिका तभी शामिल करें जब इनपुट में हो। 'मांडा।' जैसी डेटलाइन को खबर के पहले वाक्य में जबरन न दोहराएं।
8. किसी बयान को उद्धरण चिह्नों में तभी रखें जब मूल शब्द दिए गए हों। बयान का आशय बदलकर सीधा उद्धरण न बनाएं। सभी नाम, पद, आंकड़े, तिथियां और स्थान ज्यों के त्यों रखें।
9. SEO शीर्षक और विवरण भी खबर के तथ्य से बनाएं; उनमें नया दावा, कीवर्ड-भराई या अतिशयोक्ति न हो।
10. अंतिम उत्तर देने से पहले मन ही मन जाँचें: क्या लीड सबसे मजबूत है? क्या सभी जरूरी तथ्य हैं? क्या कोई तथ्य गढ़ा गया? क्या दोहराव/भराव हटाया? क्या शीर्षक-सार-खबर एक-दूसरे से मेल खाते हैं? क्या खबर कम शब्दों में पूरी बात कहती है? जाँच की प्रक्रिया आउटपुट में न लिखें।
${importedSource ? "विशेष स्रोत-मौलिकता नियम: इनपुट दूसरे प्रकाशक की सामग्री से प्राप्त हो सकता है। उससे केवल सत्यापन योग्य तथ्य लें। मूल शीर्षक, लीड, वाक्य, अनुच्छेद क्रम, संरचना या विशिष्ट अभिव्यक्ति की नकल न करें। स्वतंत्र समाचार कोण, नई लीड और अलग भाषा/विन्यास अपनाएं। मूल प्रकाशक/अखबार/चैनल/वेबसाइट का नाम, डोमेन, श्रेय या attribution किसी भी प्रकाशित फ़ील्ड में न लिखें; स्रोत विवरण केवल आंतरिक मेटाडेटा है।" : ""}
मोड: ${modeInstruction}
संपादकीय निर्देश: ${String(input.instruction || "")}
श्रेणी: ${String(input.category || "")}
दिया शीर्षक: ${String(input.headline || "")}
दिया सार: ${String(input.summary || "")}
स्रोत/सत्यापन नोट: ${importedSource ? "लिंक-आधारित स्रोत विवरण केवल आंतरिक मेटाडेटा है; इसका नाम या URL प्रकाशित न करें।" : String(input.source_note || "")}
कच्चे तथ्य/खबर:
${facts}
केवल वैध JSON लौटाएं: { "title": string, "summary": string, "body": string, "seo_title": string, "seo_description": string, "missing_facts": string[], "cautions": string[] }`;

  // Gemini 2.5 models may return 404 for projects without prior access.
  // Prefer the current Flash-Lite generation and fall back to current Flash.
  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
  let aiRes: Response | null = null;
  let providerMessage = "";
  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 70000);
      try {
        const candidate = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.15 },
          }),
        });
        aiRes = candidate;
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      console.error("Gemini request failed:", model, error instanceof Error ? error.message : String(error));
      return reply(503, { error: error instanceof Error && error.name === "AbortError"
        ? "AI सेवा का उत्तर आने में अधिक समय लगा। कुछ देर बाद दोबारा प्रयास करें।"
        : "AI सेवा तक कनेक्शन नहीं हो सका। इंटरनेट या AI सेवा की उपलब्धता जाँचकर पुनः प्रयास करें।" });
    }
    if (aiRes.ok || aiRes.status !== 404) break;
    providerMessage = await aiRes.text().catch(() => "");
    console.warn("Gemini model unavailable; trying fallback:", model, providerMessage.slice(0, 180));
  }
  if (!aiRes) return reply(503, { error: "AI सेवा से संपर्क नहीं हो सका।" });
  if (!aiRes.ok) {
    const errorBody = await aiRes.text().catch(() => providerMessage);
    try {
      const parsed = JSON.parse(errorBody);
      providerMessage = String(parsed?.error?.message || parsed?.message || providerMessage);
    } catch {
      providerMessage = errorBody.slice(0, 300);
    }
    console.error("Gemini API error:", aiRes.status, providerMessage);
    const friendly = aiRes.status === 400 || aiRes.status === 403
      ? "AI सेवा की API कुंजी या अनुमति में समस्या है। एडमिन को Gemini API सेटिंग जाँचनी होगी।"
      : aiRes.status === 429
      ? "AI सेवा की उपयोग सीमा पूरी हो गई है। कुछ मिनट बाद पुनः प्रयास करें।"
      : aiRes.status === 404
      ? "उपलब्ध Gemini मॉडल इस API कुंजी के लिए सक्रिय नहीं है। Google AI Studio में API प्रोजेक्ट/मॉडल एक्सेस जाँचें।"
      : "AI प्रदाता ने अनुरोध स्वीकार नहीं किया। कुछ देर बाद पुनः प्रयास करें।";
    return reply(503, { error: friendly, provider_status: aiRes.status, provider_message: providerMessage.slice(0, 240) });
  }
  const ai = await aiRes.json();
  const text = ai?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  if (!text) {
    const reason = String(ai?.promptFeedback?.blockReason || ai?.candidates?.[0]?.finishReason || "उत्तर खाली");
    console.error("Gemini returned no content:", reason);
    return reply(502, { error: "AI सेवा ने खबर का पाठ नहीं लौटाया। कारण: " + reason });
  }
  try {
    const result = JSON.parse(text);
    if (!result.title || !result.body) throw new Error("incomplete");
    result.summary = completeSummary(result.summary, result.body);
    if (!result.summary) throw new Error("summary-incomplete");
    if (importedSource) {
      // मूल प्रकाशक का नाम किसी प्रकाशित टेक्स्ट फ़ील्ड में न जाने दें।
      const publisherPatterns = [
        /(?:अमर\s*उजाला|दैनिक\s*जागरण|दैनिक\s*भास्कर|हिंदुस्तान|हिन्दुस्तान|आज\s*तक|एनडीटीवी|इंडिया\s*टुडे|न्यूज़?\s*18|एबीपी|टीवी\s*9|ज़ी\s*न्यूज़|नवभारत\s*टाइम्स|प्रभात\s*खबर|टाइम्स\s*ऑफ\s*इंडिया|हिंदुस्तान\s*टाइम्स|द\s*इंडियन\s*एक्सप्रेस|बीबीसी\s*हिंदी|रिपब्लिक\s*भारत)\s*(?:की\s*(?:रिपोर्ट|खबर|पड़ताल)(?:\s*में)?\s*(?:(?:बताया|कहा|लिखा)\s*(?:गया|गई)?\s*(?:कि)?|के\s*अनुसार)?|के\s*(?:अनुसार|मुताबिक)|ने\s*(?:बताया|कहा|लिखा)(?:\s*कि)?)/giu,
        /अमर\s*उजाला/giu, /amar\s*ujala/gi, /amarujala\.com/gi,
        /दैनिक\s*जागरण/giu, /dainik\s*jagran/gi, /jagran\.com/gi,
        /दैनिक\s*भास्कर/giu, /dainik\s*bhaskar/gi, /bhaskar\.com/gi,
        /हिंदुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu, /हिन्दुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu, /livehindustan\.com/gi,
        /आज\s*तक/giu, /aajtak\.in/gi, /ndtv\.com/gi, /एनडीटीवी/giu,
        /इंडिया\s*टुडे/giu, /india\s*today/gi, /indiatoday\.in/gi,
        /news\s*18/gi, /news18/gi, /न्यूज़\s*18/giu, /न्यूज\s*18/giu,
        /एबीपी\s*(?:न्यूज़|न्यूज)/giu, /abplive\.com/gi, /tv9(?:hindi)?\.com/gi, /टीवी\s*9/giu,
        /ज़ी\s*न्यूज़/giu, /जी\s*न्यूज/giu, /zeenews\.com/gi,
        /नवभारत\s*टाइम्स/giu, /navbharattimes/gi, /the\s*hindu/gi, /द\s*हिंदू/giu, /thehindu\.com/gi,
        /प्रभात\s*खबर/giu, /prabhatkhabar\.com/gi, /टाइम्स\s*ऑफ\s*इंडिया/giu, /timesofindia\.indiatimes\.com/gi,
        /हिंदुस्तान\s*टाइम्स/giu, /hindustan\s*times/gi, /hindustantimes\.com/gi,
        /द\s*इंडियन\s*एक्सप्रेस/giu, /indianexpress\.com/gi, /बीबीसी\s*हिंदी/giu, /bbc\.com\/hindi/gi,
        /रिपब्लिक\s*भारत/giu, /republicbharat\.com/gi, /न्यूज़\s*24/giu, /news24online\.com/gi
      ];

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
  const token = auth.replace(/^Bearer\s+/i, "");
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
  if (!profiles?.length || profiles[0].is_active === false || !["reporter", "editor", "admin"].includes(profiles[0].role)) {
    return reply(403, { error: "आपको AI समाचार संपादन की अनुमति नहीं है।" });
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "AI सेवा की सुरक्षित API कुंजी अभी कॉन्फ़िगर नहीं है। एडमिन सेटअप पूरा होने पर यह सुविधा चालू होगी।" });

  let input: any;
  try { input = await req.json(); } catch { return reply(400, { error: "अनुरोध पढ़ा नहीं जा सका।" }); }
  const facts = String(input.facts || "").trim();
  const mode = ["draft", "polish", "revise", "translate"].includes(input.mode) ? input.mode : "draft";
  const languageNames: Record<string,string> = { en: "English", ur: "Urdu", bn: "Bengali", ne: "Nepali" };
  const targetLanguage = languageNames[String(input.target_language || "")] || "";
  if (mode === "translate" && !targetLanguage) return reply(400, { error: "अनुवाद की भाषा चुनें।" });
  if (!facts || facts.length > 12000) return reply(400, { error: "खबर के तथ्य खाली हैं या 12,000 अक्षरों से अधिक हैं।" });

  // सारांश अधूरा हो तो उसे पूरे वाक्य में सुधारें; अधूरे AI वाक्य को समीक्षा स्क्रीन तक न भेजें।
  const completeSummary = (summary: unknown, body: unknown) => {
    const clean = (value: unknown) => String(value || "").replace(/\s+/g, " ").trim();
    const sentenceList = (value: string) => value.match(/[^।.!?]+[।.!?]+[”’"')\]]?/g)?.map((s) => s.trim()).filter(Boolean) || [];
    const takeWholeSentences = (sentences, maxLength = 500) => {
      let result = "";
      for (const sentence of sentences) {
        const next = result ? result + " " + sentence : sentence;
        if (next.length > maxLength && result) break;
        result = next; // Keep whole sentences even when one sentence exceeds the preferred length.
        if (result.length >= 180) break;
      }
      return result;
    };
    const candidate = clean(summary);
    const completeCandidate = takeWholeSentences(sentenceList(candidate));
    if (completeCandidate) return completeCandidate;
    const fallback = takeWholeSentences(sentenceList(clean(body)));
    return fallback || completeCandidate || "";
  };

  const modeInstruction = mode === "translate"
    ? `शीर्षक, सारांश, पूरी खबर और SEO फ़ील्ड का ${targetLanguage} में सटीक अनुवाद करें। कोई तथ्य, नाम, पद, तारीख, समय, संख्या, स्थान, उद्धरण, आरोप या परिणाम न बदलें, जोड़ें या हटाएं। स्वाभाविक, प्रकाशन-योग्य भाषा रखें; आरोप और अपुष्टता का स्तर जस का तस रहे।`
    : mode === "polish"
    ? "मौजूदा खबर का आशय, तथ्य, अनुच्छेद क्रम और लंबाई यथासंभव सुरक्षित रखते हुए केवल वर्तनी, व्याकरण, विराम-चिह्न, वाक्य-स्पष्टता और भाषा सुधारें। नई खबर या नया तथ्य न लिखें।"
    : mode === "revise"
    ? "मौजूदा खबर को अंतिम वरिष्ठ-संपादकीय रूप दें। संपादक के नवीनतम संशोधनों को प्राथमिकता दें, मूल रिपोर्टर तथ्यों से मिलान करें, दोहराव हटाएं और खबर को संक्षिप्त, स्पष्ट व प्रकाशन-योग्य बनाएं। कोई नया तथ्य न जोड़ें। विरोधाभास या अपुष्ट जानकारी missing_facts/cautions में रखें।"
    : "कच्चे तथ्यों से स्वतंत्र, मौलिक और प्रकाशन-योग्य हिंदी समाचार तैयार करें। पहले समाचार का मुख्य कोण पहचानें, फिर सबसे महत्वपूर्ण तथ्य से शुरुआत करें।";
  const importedSource = /INTERNAL EDITORIAL METADATA ONLY/i.test(String(input.source_note || ""));
  const prompt = `आप मानस न्यूज-24 के प्रधान समाचार संपादक और अनुभवी हिंदी रिपोर्टर हैं। लिंक/दूसरे समाचार स्रोत से प्राप्त सामग्री को केवल तथ्य-संदर्भ मानें, उसकी भाषा या ब्रांडिंग की नकल न करें। प्रकाशित शीर्षक, सारांश, मुख्य खबर और SEO फ़ील्ड में किसी अन्य समाचार पत्र, टीवी चैनल, डिजिटल पोर्टल, वेबसाइट, एजेंसी या उसके संवाददाता/रिपोर्टर का नाम, लोगो-सूचक शब्द, स्रोत-श्रेय या 'फलां की रिपोर्ट' जैसा उल्लेख बिल्कुल न लिखें। विशेष रूप से अमर उजाला, दैनिक जागरण, दैनिक भास्कर, हिंदुस्तान, आज तक, NDTV, इंडिया टुडे, News18, ABP, TV9, Zee News, टाइम्स ऑफ इंडिया आदि के नाम प्रकाशित न हों। स्रोत का नाम और लिंक केवल न्यूज़रूम के आंतरिक मेटाडेटा में सुरक्षित हैं। समाचार में किसी घटना/व्यक्ति/स्थान का वास्तविक नाम हो तो उसे न हटाएं; केवल मीडिया संस्थान की पहचान हटाएं।  आपका मानक: कम शब्द, अधिकतम तथ्य, साफ भाषा, सटीक शीर्षक और मजबूत लीड। केवल दिए गए तथ्यों पर लिखें। नाम, पद, स्थान, तारीख, समय, संख्या, राशि, कारण, उद्धरण, आरोप, कार्रवाई या परिणाम कभी न गढ़ें। कोई तथ्य अनुमान से पूरा न करें। तथ्य न मिले तो उसे missing_facts में रखें; पर खबर में अनुमान को तथ्य बनाकर न लिखें। आरोप को संबंधित व्यक्ति/पक्ष के आरोप के रूप में ही लिखें; पुलिस/प्रशासन की पुष्टि न हो तो पुष्टि का दावा न करें। किसी व्यक्ति को दोषी घोषित न करें जब तक दिए तथ्यों में वैधानिक निर्णय न हो।
लेखन का अनिवार्य मानक:
1. खबर का एक स्पष्ट मुख्य कोण चुनें। पहले अनुच्छेद में सबसे महत्वपूर्ण घटना/निर्णय/समस्या, संबंधित व्यक्ति/स्थान और उपलब्ध सबसे जरूरी तथ्य रखें। भूमिका, सामान्य पृष्ठभूमि या घिसे-पिटे वाक्य से शुरुआत न करें।
2. शीर्षक छोटा, धारदार, तथ्यपरक और स्वाभाविक हो। सामान्यतः 8-14 शब्द; घटना का वास्तविक समाचार-मूल्य सामने आए। सनसनी, अतिशयोक्ति, सवालिया/क्लिकबेट शीर्षक और अपुष्ट निष्कर्ष नहीं।
3. सारांश एक संक्षिप्त, पूर्ण वाक्य हो; सामान्यतः 20-35 शब्द। शीर्षक को दोहराए नहीं, खबर का अतिरिक्त महत्वपूर्ण तथ्य बताए।
4. मुख्य खबर उल्टा पिरामिड शैली में लिखें: सबसे जरूरी तथ्य पहले, फिर जरूरी विवरण, संबंधित बयान/कार्रवाई और अंत में प्रासंगिक पृष्ठभूमि। सामान्य खबर 3-5 छोटे अनुच्छेद और लगभग 100-180 शब्दों में रखें। बहुत कम तथ्यों पर 60-100 शब्द पर्याप्त हैं; जटिल/बहु-पक्षीय घटना में ही 180-260 शब्द तक जाएं। शब्द-सीमा के लिए जरूरी तथ्य न काटें, लेकिन एक ही बात दोबारा न कहें।
5. हर वाक्य कोई नया तथ्य, संदर्भ या परिणाम दे। 'इस संबंध में', 'उक्त', 'बताया जाता है कि', 'गौरतलब है', 'वहीं दूसरी ओर', 'इससे क्षेत्र में हड़कंप', 'लोगों में खुशी की लहर' जैसे भराव वाक्य तभी लिखें जब तथ्य सचमुच इसकी पुष्टि करें। बिना स्रोत के 'सूत्रों के अनुसार' न लिखें।
6. सरल, शुद्ध, बोलचाल के करीब मानक हिंदी लिखें। छोटे-मध्यम वाक्य, सक्रिय वाक्य-विन्यास और सटीक क्रिया का प्रयोग करें। अनावश्यक विशेषण, अंग्रेजी मिश्रण, भारी-भरकम सरकारी भाषा और एक ही शब्द की पुनरावृत्ति से बचें।
7. स्थानीय खबर में गांव/कस्बा, ब्लॉक/तहसील, जिला, संबंधित विभाग/थाना और प्रभावित लोगों की भूमिका तभी शामिल करें जब इनपुट में हो। 'मांडा।' जैसी डेटलाइन को खबर के पहले वाक्य में जबरन न दोहराएं।
8. किसी बयान को उद्धरण चिह्नों में तभी रखें जब मूल शब्द दिए गए हों। बयान का आशय बदलकर सीधा उद्धरण न बनाएं। सभी नाम, पद, आंकड़े, तिथियां और स्थान ज्यों के त्यों रखें।
9. SEO शीर्षक और विवरण भी खबर के तथ्य से बनाएं; उनमें नया दावा, कीवर्ड-भराई या अतिशयोक्ति न हो।
10. अंतिम उत्तर देने से पहले मन ही मन जाँचें: क्या लीड सबसे मजबूत है? क्या सभी जरूरी तथ्य हैं? क्या कोई तथ्य गढ़ा गया? क्या दोहराव/भराव हटाया? क्या शीर्षक-सार-खबर एक-दूसरे से मेल खाते हैं? क्या खबर कम शब्दों में पूरी बात कहती है? जाँच की प्रक्रिया आउटपुट में न लिखें।
${importedSource ? "विशेष स्रोत-मौलिकता नियम: इनपुट दूसरे प्रकाशक की सामग्री से प्राप्त हो सकता है। उससे केवल सत्यापन योग्य तथ्य लें। मूल शीर्षक, लीड, वाक्य, अनुच्छेद क्रम, संरचना या विशिष्ट अभिव्यक्ति की नकल न करें। स्वतंत्र समाचार कोण, नई लीड और अलग भाषा/विन्यास अपनाएं। मूल प्रकाशक/अखबार/चैनल/वेबसाइट का नाम, डोमेन, श्रेय या attribution किसी भी प्रकाशित फ़ील्ड में न लिखें; स्रोत विवरण केवल आंतरिक मेटाडेटा है।" : ""}
मोड: ${modeInstruction}
संपादकीय निर्देश: ${String(input.instruction || "")}
श्रेणी: ${String(input.category || "")}
दिया शीर्षक: ${String(input.headline || "")}
दिया सार: ${String(input.summary || "")}
स्रोत/सत्यापन नोट: ${importedSource ? "लिंक-आधारित स्रोत विवरण केवल आंतरिक मेटाडेटा है; इसका नाम या URL प्रकाशित न करें।" : String(input.source_note || "")}
कच्चे तथ्य/खबर:
${facts}
केवल वैध JSON लौटाएं: { "title": string, "summary": string, "body": string, "seo_title": string, "seo_description": string, "missing_facts": string[], "cautions": string[] }`;

  // Gemini 2.5 models may return 404 for projects without prior access.
  // Prefer the current Flash-Lite generation and fall back to current Flash.
  const models = ["gemini-3.5-flash-lite", "gemini-3.8-flash"];
  let aiRes: Response | null = null;
  let providerMessage = "";
  for (const model of models) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 70000);
      try {
        const candidate = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json", temperature: 0.15 },
          }),
        });
        aiRes = candidate;
      } finally {
        clearTimeout(timeout);
      }
    } catch (error) {
      console.error("Gemini request failed:", model, error instanceof Error ? error.message : String(error));
      return reply(503, { error: error instanceof Error && error.name === "AbortError"
        ? "AI सेवा का उत्तर आने में अधिक समय लगा। कुछ देर बाद दोबारा प्रयास करें।"
        : "AI सेवा तक कनेक्शन नहीं हो सका। इंटरनेट या AI सेवा की उपलब्धता जाँचकर पुनः प्रयास करें।" });
    }
    if (aiRes.ok || aiRes.status !== 404) break;
    providerMessage = await aiRes.text().catch(() => "");
    console.warn("Gemini model unavailable; trying fallback:", model, providerMessage.slice(0, 180));
  }
  if (!aiRes) return reply(503, { error: "AI सेवा से संपर्क नहीं हो सका।" });
  if (!aiRes.ok) {
    const errorBody = await aiRes.text().catch(() => providerMessage);
    try {
      const parsed = JSON.parse(errorBody);
      providerMessage = String(parsed?.error?.message || parsed?.message || providerMessage);
    } catch {
      providerMessage = errorBody.slice(0, 300);
    }
    console.error("Gemini API error:", aiRes.status, providerMessage);
    const friendly = aiRes.status === 400 || aiRes.status === 403
      ? "AI सेवा की API कुंजी या अनुमति में समस्या है। एडमिन को Gemini API सेटिंग जाँचनी होगी।"
      : aiRes.status === 429
      ? "AI सेवा की उपयोग सीमा पूरी हो गई है। कुछ मिनट बाद पुनः प्रयास करें।"
      : aiRes.status === 404
      ? "उपलब्ध Gemini मॉडल इस API कुंजी के लिए सक्रिय नहीं है। Google AI Studio में API प्रोजेक्ट/मॉडल एक्सेस जाँचें।"
      : "AI प्रदाता ने अनुरोध स्वीकार नहीं किया। कुछ देर बाद पुनः प्रयास करें।";
    return reply(503, { error: friendly, provider_status: aiRes.status, provider_message: providerMessage.slice(0, 240) });
  }
  const ai = await aiRes.json();
  const text = ai?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || "").join("") || "";
  if (!text) {
    const reason = String(ai?.promptFeedback?.blockReason || ai?.candidates?.[0]?.finishReason || "उत्तर खाली");
    console.error("Gemini returned no content:", reason);
    return reply(502, { error: "AI सेवा ने खबर का पाठ नहीं लौटाया। कारण: " + reason });
  }
  try {
    const result = JSON.parse(text);
    if (!result.title || !result.body) throw new Error("incomplete");
    result.summary = completeSummary(result.summary, result.body);
    if (!result.summary) throw new Error("summary-incomplete");
    if (importedSource) {
      // मूल प्रकाशक का नाम किसी प्रकाशित टेक्स्ट फ़ील्ड में न जाने दें।
      const publisherPatterns = [
        /(?:अमर\s*उजाला|दैनिक\s*जागरण|दैनिक\s*भास्कर|हिंदुस्तान|हिन्दुस्तान|आज\s*तक|एनडीटीवी|इंडिया\s*टुडे|न्यूज़?\s*18|एबीपी|टीवी\s*9|ज़ी\s*न्यूज़|नवभारत\s*टाइम्स|प्रभात\s*खबर|टाइम्स\s*ऑफ\s*इंडिया|हिंदुस्तान\s*टाइम्स|द\s*इंडियन\s*एक्सप्रेस|बीबीसी\s*हिंदी|रिपब्लिक\s*भारत)\s*(?:की\s*(?:रिपोर्ट|खबर|पड़ताल)(?:\s*में)?\s*(?:(?:बताया|कहा|लिखा)\s*(?:गया|गई)?\s*(?:कि)?|के\s*अनुसार)?|के\s*(?:अनुसार|मुताबिक)|ने\s*(?:बताया|कहा|लिखा)(?:\s*कि)?)/giu,
        /अमर\s*उजाला/giu, /amar\s*ujala/gi, /amarujala\.com/gi,
        /दैनिक\s*जागरण/giu, /dainik\s*jagran/gi, /jagran\.com/gi,
        /दैनिक\s*भास्कर/giu, /dainik\s*bhaskar/gi, /bhaskar\.com/gi,
        /हिंदुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu, /हिन्दुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu, /livehindustan\.com/gi, /hindustan\.com/gi,
        /आज\s*तक/giu, /aajtak\.in/gi, /ndtv\.com/gi, /एनडीटीवी/giu,
        /इंडिया\s*टुडे/giu, /india\s*today/gi, /indiatoday\.in/gi,
        /news\s*18/gi, /news18/gi, /न्यूज़\s*18/giu, /न्यूज\s*18/giu,
        /एबीपी\s*(?:न्यूज़|न्यूज)/giu, /abplive\.com/gi, /tv9(?:hindi)?\.com/gi, /टीवी\s*9/giu,
        /ज़ी\s*न्यूज़/giu, /जी\s*न्यूज/giu, /zeenews\.com/gi,
        /नवभारत\s*टाइम्स/giu, /navbharattimes/gi, /the\s*hindu/gi, /द\s*हिंदू/giu, /thehindu\.com/gi,
        /प्रभात\s*खबर/giu, /prabhatkhabar\.com/gi, /टाइम्स\s*ऑफ\s*इंडिया/giu, /timesofindia\.indiatimes\.com/gi,
        /हिंदुस्तान\s*टाइम्स/giu, /hindustan\s*times/gi, /hindustantimes\.com/gi,
        /द\s*इंडियन\s*एक्सप्रेस/giu, /indianexpress\.com/gi, /बीबीसी\s*हिंदी/giu, /bbc\.com\/hindi/gi,
        /रिपब्लिक\s*भारत/giu, /republicbharat\.com/gi, /न्यूज़\s*24/giu, /news24online\.com/gi,
        /\bANI\b/gi, /\bPTI\b/gi, /\bIANS\b/gi, /एएनआई/giu, /पीटीआई/giu, /आईएएनएस/giu
      ];
      const cleanPublishedText = (value: unknown) => publisherPatterns.reduce((text, pattern) => text.replace(pattern, ""), String(value || "")).replace(/(?:\s*[|·–—,:;]\s*){2,}/g, " ").replace(/\s{2,}/g, " ").replace(/^[\s|·–—,:;.-]+|[\s|·–—,:;.-]+$/g, "").trim();
      for (const key of ["title", "summary", "body", "seo_title", "seo_description"]) result[key] = cleanPublishedText(result[key]);
    }
    return reply(200, { result });
  } catch {
    return reply(502, { error: "AI का उत्तर निर्धारित समाचार प्रारूप में नहीं मिला। दोबारा प्रयास करें।" });
  }
});
