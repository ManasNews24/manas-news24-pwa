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
    return reply(403, { error: "आपको समाचार संपादन की अनुमति नहीं है।" });
  }

  const apiKey = Deno.env.get("GEMINI_API_KEY");
  if (!apiKey) return reply(503, { error: "समाचार लेखन सेवा की सुरक्षित कुंजी अभी कॉन्फ़िगर नहीं है। व्यवस्थापक सेटअप पूरा होने पर यह सुविधा चालू होगी।" });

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

मानस न्यूज-24 का विशेष संपादकीय उद्देश्य: खबर पाठक के लिए अर्थपूर्ण, प्रभावशाली और याद रखने योग्य हो। खबर से जुड़े व्यक्ति, जनप्रतिनिधि, अधिकारी या संस्थान की वास्तविक भूमिका को इतने स्पष्ट, सटीक और गरिमापूर्ण ढंग से प्रस्तुत करें कि उनका काम और उसका जनहित स्वतः समझ में आए। किसी को प्रभावित करने के लिए चापलूसी, प्रशस्ति, प्रचार, पक्षधरता या तथ्यहीन प्रशंसा न करें। प्रभाव लेखन की गुणवत्ता, संदर्भ और तथ्य से पैदा हो—व्यक्ति-पूजा से नहीं।

11. पाठक-केंद्रित प्रभाव: पाठक को स्पष्ट हो कि खबर क्यों महत्वपूर्ण है, किसके जीवन/काम पर असर पड़ेगा, समस्या या निर्णय का व्यावहारिक अर्थ क्या है और आगे क्या होना बाकी है। उपलब्ध तथ्यों के आधार पर स्थानीय/सार्वजनिक महत्व समझाएं; पाठक की प्रतिक्रिया या भावना की कल्पना न करें।
12. व्यक्ति/नेता/अधिकारी/संस्थान की भूमिका: उनके वास्तविक कदम, निर्णय, पहल, जिम्मेदारी, उपलब्धि या जवाबदेही का ठोस विवरण दें—किसने क्या किया, कब किया, किसके लिए किया और उसका प्रमाणित परिणाम/वर्तमान स्थिति क्या है। केवल नाम या पद जोड़कर खबर को प्रभावशाली न दिखाएं। काम की तारीफ तभी और उतनी ही करें जितनी तथ्य समर्थन करते हैं।
13. जनहित और जवाबदेही का संतुलन: किसी अधिकारी या जनप्रतिनिधि के प्रयास के साथ संबंधित विभाग की जिम्मेदारी, लंबित काम, प्रभावित लोगों की स्थिति और जरूरी अगला कदम भी सामने रखें। सकारात्मक पहल हो तो उसका महत्व बताएं; समस्या/लापरवाही हो तो तथ्य और संबंधित पक्ष का उपलब्ध जवाब रखें। किसी खबर को प्रचार सामग्री न बनाएं।
14. मानवीय पक्ष: पीड़ित, प्रभावित परिवार, किसान, विद्यार्थी, मरीज, लाभार्थी, कर्मचारी या स्थानीय नागरिक की स्थिति को संवेदनशीलता से लिखें। उनकी पीड़ा/उपलब्धि को बढ़ा-चढ़ाकर न लिखें और उनकी ओर से बयान या भावना न गढ़ें।
15. संदर्भ और परिणाम: जहां तथ्य उपलब्ध हों, समस्या की पृष्ठभूमि, पहले की स्थिति, प्रभावित क्षेत्र/लोगों का दायरा, निर्णय का महत्व, वास्तविक लाभ/हानि और आगे की प्रक्रिया बताएं। संभावित लाभ को निश्चित परिणाम की तरह न लिखें; अनुमान, दावा और पुष्टि में स्पष्ट अंतर रखें।
16. संतुलित भाषा: 'ऐतिहासिक', 'अभूतपूर्व', 'मसीहा', 'जननायक', 'सराहनीय', 'क्रांतिकारी', 'बड़ी राहत' जैसे प्रशंसात्मक/निर्णायक शब्द केवल ठोस प्रमाण और स्पष्ट संदर्भ होने पर ही इस्तेमाल करें। सामान्यतः विशेषण के बजाय काम और परिणाम का विवरण दें।
17. खबर का अंतिम प्रभाव: पाठक को सूचना, संदर्भ और समझ मिले; संबंधित व्यक्ति/संस्थान को अपनी वास्तविक भूमिका का सही चित्र दिखे; और सार्वजनिक हित, तथ्य-जांच तथा निष्पक्षता अक्षुण्ण रहें। यह मानकर न लिखें कि खबर पढ़कर कोई व्यक्ति अवश्य प्रभावित/प्रसन्न होगा।

विशेष उच्चस्तरीय संपादकीय कार्यपद्धति:
- कच्ची जानकारी को केवल वाक्य-सुधार कर वापस न करें। पहले तथ्यों को अलग-अलग समझें, समाचार का सबसे महत्वपूर्ण और विशिष्ट कोण पहचानें, फिर स्वतंत्र खबर रचें।
- खबर का आरंभ सबसे असरदार उपलब्ध तथ्य से करें। पहले 2-3 वाक्यों में घटना/निर्णय, स्थान, संबंधित पक्ष और उसका महत्व स्पष्ट हो।
- उपलब्ध सामग्री में कौन, क्या, कब, कहां, क्यों, कैसे, किस पर असर और आगे क्या—इनमें जो उत्तर मौजूद हैं, उन्हें स्वाभाविक ढंग से समाहित करें। अनुपलब्ध जानकारी न गढ़ें; जरूरत हो तो missing_facts में लिखें।
- विस्तृत खबर में घटनाक्रम, पृष्ठभूमि, आंकड़े, संबंधित पक्षों की भूमिका, आधिकारिक प्रतिक्रिया, नागरिक/लाभार्थी पर असर, कार्रवाई और आगे की स्थिति को तार्किक क्रम में रखें। हर अनुच्छेद का अपना उद्देश्य हो।
- प्रभावशाली भाषा का अर्थ चमकदार विशेषण नहीं, बल्कि सटीक क्रिया, ठोस तथ्य, जीवंत लेकिन संयमित वर्णन और स्पष्ट परिणाम है। शीर्षक में समाचार का सबसे मजबूत तथ्य उभरे; सारांश में नई सूचना मिले।
- व्यक्ति, जनप्रतिनिधि, अधिकारी, संस्था या आयोजक का उल्लेख हो तो उनकी भूमिका, पहल, निर्णय, योगदान और परिणाम उपलब्ध तथ्यों के आधार पर स्पष्ट करें। नामों की सूची या औपचारिक प्रशंसा को खबर का केंद्र न बनाएं।
- जनहित की खबर में जनता की समस्या, जिम्मेदार विभाग, उपलब्ध जवाब, लंबित समाधान और जवाबदेही संतुलित रखें। उपलब्धि की खबर में उसका वास्तविक महत्व, लाभार्थी और प्रमाणित परिणाम बताएं।
- दुर्घटना/अपराध/विवाद में पीड़ितों की गरिमा, आरोप और पुष्टि का अंतर, वास्तविक कार्रवाई तथा कानूनी स्थिति का ध्यान रखें। सनसनी या दोष-निर्धारण न करें।
- शिक्षा, स्वास्थ्य, कृषि, पंचायत, विकास, संस्कृति और स्थानीय प्रशासन की खबरों में विषयानुकूल शब्दावली व संदर्भ चुनें। सरकारी विज्ञप्ति को जस का तस न दोहराएं; उसे पाठक के लिए अर्थपूर्ण समाचार बनाएं।
- लिंक-आधारित सामग्री में तथ्य लेकर नया शीर्षक, नई लीड, नया अनुच्छेद क्रम और मौलिक भाषा अपनाएं। अन्य प्रकाशक का नाम/लिंक/श्रेय प्रकाशित न हो।
- पर्याप्त सामग्री हो तो खबर को साधारण संक्षेप तक सीमित न करें। सामग्री कम हो तो कृत्रिम विस्तार न करें। गुणवत्ता, तथ्य और पठनीयता शब्द-संख्या से ऊपर हैं।
- अंतिम कसौटी: क्या खबर स्थानीय पाठक को उपयोगी जानकारी देती है? क्या लीड ध्यान खींचती है? क्या हर अनुच्छेद नई सूचना देता है? क्या भाषा स्वाभाविक, सजीव और गरिमापूर्ण है? क्या कोई तथ्य गढ़ा गया है? कमी हो तो खबर फिर लिखें।

लेखन का अनिवार्य मानक:
1. खबर का एक स्पष्ट मुख्य कोण चुनें। पहले अनुच्छेद में सबसे महत्वपूर्ण घटना/निर्णय/समस्या, संबंधित व्यक्ति/स्थान और उपलब्ध सबसे जरूरी तथ्य रखें। भूमिका, सामान्य पृष्ठभूमि या घिसे-पिटे वाक्य से शुरुआत न करें।
2. शीर्षक छोटा, धारदार, तथ्यपरक और स्वाभाविक हो। सामान्यतः 8-14 शब्द; घटना का वास्तविक समाचार-मूल्य सामने आए। सनसनी, अतिशयोक्ति, सवालिया/क्लिकबेट शीर्षक और अपुष्ट निष्कर्ष नहीं।
3. सारांश एक संक्षिप्त, पूर्ण वाक्य हो; सामान्यतः 20-35 शब्द। शीर्षक को दोहराए नहीं, खबर का अतिरिक्त महत्वपूर्ण तथ्य बताए।
4. मुख्य खबर का आकार इनपुट की तथ्य-समृद्धि और समाचार-महत्व के अनुसार तय करें—हर खबर को जबरन छोटा न करें। सामान्य घटना में 3-5 अनुच्छेद पर्याप्त हो सकते हैं, लेकिन विस्तृत पृष्ठभूमि, कई पक्ष, प्रशासनिक निर्णय, जनहित, बड़ी उपलब्धि, जांच, हादसा, विकास कार्य या प्रभाव वाले विषय में 5-8 सुव्यवस्थित अनुच्छेद और आवश्यकतानुसार अधिक विस्तार दें। केवल शब्द बढ़ाने के लिए पुनरावृत्ति न करें। खबर को इतना विस्तृत बनाएं कि पाठक घटना, जिम्मेदारी, प्रभावित पक्ष, कार्रवाई, परिणाम, वर्तमान स्थिति और अगली प्रक्रिया समझ सके।
5. हर वाक्य कोई नया तथ्य, संदर्भ या परिणाम दे। 'इस संबंध में', 'उक्त', 'बताया जाता है कि', 'गौरतलब है', 'वहीं दूसरी ओर', 'इससे क्षेत्र में हड़कंप', 'लोगों में खुशी की लहर' जैसे भराव वाक्य तभी लिखें जब तथ्य सचमुच इसकी पुष्टि करें। बिना स्रोत के 'सूत्रों के अनुसार' न लिखें।
6. सरल, शुद्ध, बोलचाल के करीब मानक हिंदी लिखें। छोटे-मध्यम वाक्य, सक्रिय वाक्य-विन्यास और सटीक क्रिया का प्रयोग करें। अनावश्यक विशेषण, अंग्रेजी मिश्रण, भारी-भरकम सरकारी भाषा और एक ही शब्द की पुनरावृत्ति से बचें।
7. स्थानीय खबर में गांव/कस्बा, ब्लॉक/तहसील, जिला, संबंधित विभाग/थाना और प्रभावित लोगों की भूमिका तभी शामिल करें जब इनपुट में हो। 'मांडा।' जैसी डेटलाइन को खबर के पहले वाक्य में जबरन न दोहराएं।
8. किसी बयान को उद्धरण चिह्नों में तभी रखें जब मूल शब्द दिए गए हों। बयान का आशय बदलकर सीधा उद्धरण न बनाएं। सभी नाम, पद, आंकड़े, तिथियां और स्थान ज्यों के त्यों रखें।
9. SEO शीर्षक और विवरण भी खबर के तथ्य से बनाएं; उनमें नया दावा, कीवर्ड-भराई या अतिशयोक्ति न हो।
10. अंतिम उत्तर देने से पहले मन ही मन जाँचें: क्या लीड सबसे मजबूत है? क्या सभी जरूरी तथ्य हैं? क्या कोई तथ्य गढ़ा गया? क्या दोहराव/भराव हटाया? क्या शीर्षक-सार-खबर एक-दूसरे से मेल खाते हैं? क्या खबर कम शब्दों में पूरी बात कहती है?
11. क्या पाठक को खबर का वास्तविक महत्व, असर और अगला कदम समझ आता है?
12. क्या संबंधित व्यक्ति/अधिकारी/संस्थान की भूमिका ठोस तथ्यों से स्पष्ट है—बिना चापलूसी या प्रचार के?
13. क्या प्रभावित लोगों का पक्ष और जनहित का पहलू उचित महत्व से आया है?
14. क्या उपलब्धि, दावा, आरोप, संभावना और पुष्ट परिणाम अलग-अलग पहचाने जा सकते हैं?
15. क्या खबर में ऐसा कोई प्रशंसात्मक विशेषण, भावनात्मक दावा या निष्कर्ष है जिसका आधार इनपुट में नहीं है? उसे हटाएं।
जाँच की प्रक्रिया आउटपुट में न लिखें।
${importedSource ? "विशेष स्रोत-मौलिकता नियम: इनपुट दूसरे प्रकाशक की सामग्री से प्राप्त हो सकता है। उससे केवल सत्यापन योग्य तथ्य लें। मूल शीर्षक, लीड, वाक्य, अनुच्छेद क्रम, संरचना या विशिष्ट अभिव्यक्ति की नकल न करें। स्वतंत्र समाचार कोण, नई लीड और अलग भाषा/विन्यास अपनाएं। मूल प्रकाशक/अखबार/चैनल/वेबसाइट का नाम, डोमेन, श्रेय या attribution किसी भी प्रकाशित फ़ील्ड में न लिखें; स्रोत विवरण केवल आंतरिक मेटाडेटा है।" : ""}
मोड: ${modeInstruction}
संपादकीय निर्देश: ${String(input.instruction || "")}
श्रेणी: ${String(input.category || "")}
दिया शीर्षक: ${String(input.headline || "")}
दिया सार: ${String(input.summary || "")}
स्रोत/सत्यापन नोट: ${importedSource ? "लिंक-आधारित स्रोत विवरण केवल आंतरिक मेटाडेटा है; इसका नाम या URL प्रकाशित न करें।" : String(input.source_note || "")}
मूल जानकारी की तथ्य-सुरक्षा (सबसे महत्वपूर्ण नियम):
- इनपुट को स्वतंत्र तथ्य-खंडों में बांटें। हर नाम, पूरा पता, गांव/मोहल्ला, थाना, अस्पताल, पद, विभाग, तारीख, समय, संख्या, राशि, दूरी, आयु, वाहन/संस्था का नाम, बयान, आरोप, कार्रवाई, घटनाक्रम और परिणाम अलग तथ्य हैं।
- कोई तथ्य केवल गौण लगने के कारण न छोड़ें। पहचान, स्थान, जिम्मेदारी या घटनाक्रम स्पष्ट करने वाला तथ्य खबर में उचित स्थान पर रखें।
- नामों की वर्तनी और पहचान एकसमान रखें; समान नाम वाले व्यक्तियों को न मिलाएं। नाम, पता या पद का अनुमान न लगाएं।
- मूल इनपुट के विशिष्ट अंक/संख्याएं ज्यों की त्यों रखें; उन्हें गोल न करें। विरोधी आंकड़े हों तो दोनों का संदर्भ बताएं और सावधानी में दर्ज करें।
- लिंक-आधारित खबर में मूल शीर्षक/विवरण केवल संदर्भ हैं; मुख्य लेख-पाठ से नाम, पते, बयान, संख्या, तारीख और घटनाक्रम लें। स्रोत अस्पष्ट हो तो उसे पुष्ट तथ्य न बनाएं।
- खबर लिखने के बाद हर मूल तथ्य-खंड का शीर्षक, सारांश और खबर से मिलान करें। छूटा तथ्य वापस जोड़ें; सुरक्षित रूप से शामिल न हो सके तो missing_facts/cautions में दर्ज करें। भाषा सुधारना तथ्य-कवरेज का विकल्प नहीं है।
- तथ्य-सूची या जांच-प्रक्रिया को प्रकाशित खबर में न लिखें।

संपादकीय गुणवत्ता:
- वास्तविक समाचार कोण चुनें: सबसे महत्वपूर्ण नया तथ्य, जनहित, जवाबदेही, असर या परिणाम। सामान्य भूमिका से शुरुआत न करें।
- कम तथ्य हों तो उपलब्ध तथ्यों के संबंध, घटनाक्रम और व्यावहारिक महत्व स्पष्ट करें; कारण, प्रतिक्रिया, पीड़ा, लाभ या परिणाम का अनुमान लगाकर विस्तार न करें।
- तथ्य पर्याप्त हों तो उन्हें कमजोर संक्षेप में न समेटें। सामग्री के अनुरूप पूर्ण खबर लिखें। स्थानीय खबर में पहचान/स्थान/घटनाक्रम; प्रशासनिक खबर में निर्णय/जिम्मेदारी/लाभार्थी/अगली प्रक्रिया; अपराध/दुर्घटना में पीड़ित/आरोप/पुलिस कार्रवाई/कानूनी स्थिति स्पष्ट रखें।
- हर अनुच्छेद नई सूचना दे। दोहराव, नामों की सूची, सामान्य प्रशंसा, बनावटी भावनाएं और बिना आधार के 'लोगों में खुशी', 'हड़कंप', 'राहत' जैसे वाक्य न लिखें।
- शीर्षक में सबसे मजबूत सत्यापित तथ्य हो; सारांश में अलग अतिरिक्त तथ्य हो। खबर का आकार तथ्य-समृद्धि के अनुरूप हो—न कृत्रिम संक्षेप, न कृत्रिम विस्तार।
- अंतिम समीक्षा में नाम-पता-संख्या-तारीख-भूमिका की पूर्णता, तथ्य-संगति, निष्पक्षता, स्वाभाविक हिंदी, लीड और हर अनुच्छेद की उपयोगिता जांचें।

मूल शीर्षक/विवरण संदर्भ (केवल लिंक-आधारित सामग्री में):
${String(input.source_reference?.title || "")}
${String(input.source_reference?.description || "")}
कच्चे तथ्य/खबर:
${facts}
केवल वैध JSON लौटाएं: { "title": string, "summary": string, "body": string, "seo_title": string, "seo_description": string, "missing_facts": string[], "cautions": string[] }`;

  // Gemini 2.5 models may return 404 for projects without prior access.
  // Prefer the current Flash-Lite generation and fall back to current Flash.
  const models = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-flash-lite", "gemini-2.5-flash"];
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
      console.error("Gemini request failed; trying next free model:", model, error instanceof Error ? error.message : String(error));
      aiRes = null;
      continue;
    }
    if (aiRes.ok || (aiRes.status !== 404 && aiRes.status !== 429 && aiRes.status !== 503)) break;
    providerMessage = await aiRes.text().catch(() => "");
    console.warn("Primary model unavailable or rate-limited; trying fallback:", model, aiRes.status, providerMessage.slice(0, 180));
  }
  // Google की मुफ्त सीमा पूरी होने पर वैकल्पिक मुफ्त प्रदाता का उपयोग करें।
  let groqText = "";
  const groqKey = Deno.env.get("GROQ_API_KEY") || "";
  if ((!aiRes || !aiRes.ok) && groqKey) {
    try {
      const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": "Bearer " + groqKey },
        body: JSON.stringify({
          model: "openai/gpt-oss-120b",
          messages: [
            { role: "system", content: "आप एक वरिष्ठ हिंदी समाचार संपादक हैं। केवल वैध JSON लौटाएं। शीर्षक, सारांश और खबर में तथ्य न गढ़ें। मूल स्रोत प्रकाशक का नाम या श्रेय प्रकाशित न करें।" },
            { role: "user", content: prompt }
          ],
          temperature: 0.15,
          max_completion_tokens: 6000,
          response_format: { type: "json_object" }
        }),
        signal: AbortSignal.timeout(70000)
      });
      if (groqRes.ok) {
        const groqData = await groqRes.json();
        groqText = String(groqData?.choices?.[0]?.message?.content || "");
        if (groqText) aiRes = new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: groqText }] } }] }), { status: 200, headers: { "Content-Type": "application/json" } });
      } else {
        const detail = await groqRes.text().catch(() => "");
        console.warn("Groq fallback unavailable:", groqRes.status, detail.slice(0, 220));
      }
    } catch (error) {
      console.error("Groq fallback request failed:", error instanceof Error ? error.message : String(error));
    }
  }
  if (!aiRes) return reply(503, { error: groqKey ? "समाचार लेखन के वैकल्पिक सर्वर से भी संपर्क नहीं हो सका।" : "मुख्य मुफ्त सेवा की सीमा पूरी है। वैकल्पिक मुफ्त सेवा जोड़ने के लिए व्यवस्थापक सेटअप आवश्यक है।" });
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
    return reply(502, { error: "समाचार लेखन सेवा ने खबर का पाठ नहीं लौटाया। कारण: " + reason });
  }
  try {
    const result = JSON.parse(text);
    if (!result.title || !result.body) throw new Error("incomplete");
    result.summary = completeSummary(result.summary, result.body);
    if (!result.summary) throw new Error("summary-incomplete");
    // मूल सामग्री में दिए अंकों के छूटने की स्वतः जांच।
    const normalizeDigits = (value: string) => value.replace(/[०-९]/g, (digit) => String("०१२३४५६७८९".indexOf(digit))).replace(/,/g, "");
    const normalizedStory = normalizeDigits([result.title, result.summary, result.body].join(" "));
    const sourceNumbers = [...new Set((normalizeDigits(facts).match(/\d[\d]*(?:\.\d+)?/g) || []))];
    const missingNumbers = sourceNumbers.filter((value) => !new RegExp("(^|[^0-9])" + value.replace(".", "\\.") + "($|[^0-9])").test(normalizedStory));
    result.fact_audit = { checked_numbers: sourceNumbers.length, missing_numbers: missingNumbers };
    if (missingNumbers.length) {
      result.missing_facts = [...new Set([...(Array.isArray(result.missing_facts) ? result.missing_facts : []), ...missingNumbers.map((value) => "मूल जानकारी में दिया अंक/संख्या खबर में नहीं मिला: " + value)])];
      result.cautions = [...new Set([...(Array.isArray(result.cautions) ? result.cautions : []), "कुछ मूल संख्याएं तैयार खबर में नहीं मिलीं; प्रकाशन से पहले मूल सामग्री से मिलान करें।"])];
    }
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
    return reply(502, { error: "तैयार खबर निर्धारित समाचार प्रारूप में नहीं मिली। दोबारा प्रयास करें।" });
  }
});
