import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-monitor-timestamp, x-monitor-signature","Access-Control-Allow-Methods":"POST, OPTIONS"};
const json=(s:number,b:unknown)=>new Response(JSON.stringify(b),{status:s,headers:{...cors,"Content-Type":"application/json"}});
const decode=(s:string)=>s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/<[^>]*>/g," ").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;/g,"'").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Number(n))).replace(/\s+/g," ").trim();
const val=(block:string,tags:string[])=>{for(const tag of tags){const re=new RegExp("<(?:[\\w.-]+:)?"+tag+"\\b[^>]*>([\\s\\S]*?)<\\/(?:[\\w.-]+:)?"+tag+"\\s*>","i");const m=block.match(re);if(m)return decode(m[1]);}return""};
function safeUrl(raw:string){const u=new URL(raw);if(u.protocol!=="https:"||u.username||u.password)throw new Error("केवल सुरक्षित HTTPS feed URL स्वीकार है।");const h=u.hostname.toLowerCase();if(h==="localhost"||h.endsWith(".localhost")||h.endsWith(".local")||h==="127.0.0.1"||h==="::1"||h.startsWith("10.")||h.startsWith("192.168.")||h.startsWith("169.254.")||/^172\.(1[6-9]|2\d|3[01])\./.test(h))throw new Error("निजी नेटवर्क URL निषिद्ध है।");return u}
async function hashKey(v:string){const data=new TextEncoder().encode(v);const digest=await crypto.subtle.digest('SHA-256',data);return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('')}
function linkOf(block:string,base:URL){let raw="";const href=block.match(/<(?:[\w.-]+:)?link\b[^>]*href=["']([^"']+)["'][^>]*>/i);if(href)raw=href[1];if(!raw){const lm=block.match(/<(?:[\w.-]+:)?link\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?link\s*>/i);if(lm)raw=decode(lm[1]);}if(!raw)raw=val(block,["guid","id"]);if(!raw){const urls=block.match(/https?:\/\/[^\s<"']+/gi)||[];raw=urls[0]||"";}if(!raw)return"";try{return safeUrl(new URL(raw.replace(/&amp;/g,"&"),base).toString()).toString()}catch{return""}}
async function pageContent(url:string,depth=0):Promise<string>{
 try{
  const target=safeUrl(url);
  const r=await fetch(target.toString(),{headers:{"User-Agent":"ManasNews24-NewsroomMonitor/1.0","Accept":"text/html,application/xhtml+xml"},signal:AbortSignal.timeout(15000)});
  if(!r.ok)return"";
  const html=(await r.text()).slice(0,1800000);
  const stripHtml=(block:string)=>decode(block.replace(/<(script|style|noscript|nav|header|footer|aside|form|button|svg|iframe)[^>]*>[\s\S]*?<\/\1\s*>/gi," ").replace(/<(input|meta|link|select|option|textarea)\b[^>]*>/gi," ").replace(/(?:__VIEWSTATE|__EVENTVALIDATION|VIEWSTATEGENERATOR)[^\s<]*/gi," ").replace(/<(?:br|\/p|\/div|\/h[1-6]|\/li)\b[^>]*>/gi,"\n").replace(/<[^>]+>/g," ")).replace(/[ \t]+/g," ").replace(/\n\s+/g,"\n").replace(/\n{3,}/g,"\n\n").trim();
  // PIB IframePage wraps the actual release inside an iframe.
  if(depth<2){
   const frames=[...html.matchAll(/<iframe\b[^>]*src=["']([^"']+)["'][^>]*>/gi)].map(m=>m[1]);
   for(const src of frames){
    try{const child=new URL(src,target).toString();const host=new URL(child).hostname.toLowerCase();if(host==="pib.gov.in"||host==="www.pib.gov.in"){const text=await pageContent(child,depth+1);if(text.length>350)return text}}catch{}
   }
  }
  const blocks=[...html.matchAll(/<(?:article|main)\b[^>]*>([\s\S]*?)<\/(?:article|main)\s*>/gi)].map(m=>m[1]).sort((x,y)=>y.length-x.length);
  const candidates=blocks.map(stripHtml).filter(x=>x.length>350);
  if(candidates.length)return candidates[0].slice(0,8500);
  const body=html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1]||html;
  const paragraphs=[...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p\s*>/gi)].map(m=>stripHtml(m[1])).filter(x=>x.length>35);
  const paragraphText=paragraphs.join("\n\n");
  if(paragraphText.length>350)return paragraphText.slice(0,8500);
  const fallback=stripHtml(body);
  if(fallback.length>500)return fallback.slice(0,8500);
  const meta=html.match(/<meta\b[^>]*(?:name|property)=["'](?:description|og:description)["'][^>]*content=["']([^"']+)["'][^>]*>/i)||html.match(/<meta\b[^>]*content=["']([^"']+)["'][^>]*(?:name|property)=["'](?:description|og:description)["'][^>]*>/i);
  const description=meta?decode(meta[1]).trim():"";
  return description.length>350?description.slice(0,1800):"";
 }catch{return""}
}
async function aiDraft(title:string,summary:string,source:string,url:string,key:string){
 const clean=(v:string)=>String(v||"").replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/\s+/g," ").trim();
 const safeTitle=clean(title).slice(0,500),safeSource=clean(source).slice(0,250),safeUrlText=String(url||"").slice(0,1000),safeFacts=clean(summary).slice(0,8500);
 const prompt=`आप मानस न्यूज-24 के प्रधान समाचार संपादक और अनुभवी हिंदी रिपोर्टर हैं। लिंक/दूसरे समाचार स्रोत से प्राप्त सामग्री को केवल तथ्य-संदर्भ मानें, उसकी भाषा या ब्रांडिंग की नकल न करें। प्रकाशित शीर्षक, सारांश, मुख्य खबर और SEO फ़ील्ड में किसी अन्य समाचार पत्र, टीवी चैनल, डिजिटल पोर्टल, वेबसाइट, एजेंसी या उसके संवाददाता/रिपोर्टर का नाम, लोगो-सूचक शब्द, स्रोत-श्रेय या 'फलां की रिपोर्ट' जैसा उल्लेख बिल्कुल न लिखें। विशेष रूप से अमर उजाला, दैनिक जागरण, दैनिक भास्कर, हिंदुस्तान, आज तक, NDTV, इंडिया टुडे, News18, ABP, TV9, Zee News, टाइम्स ऑफ इंडिया आदि के नाम प्रकाशित न हों। स्रोत का नाम और लिंक केवल न्यूज़रूम के आंतरिक मेटाडेटा में सुरक्षित हैं। समाचार में किसी घटना/व्यक्ति/स्थान का वास्तविक नाम हो तो उसे न हटाएं; केवल मीडिया संस्थान की पहचान हटाएं।  आपका मानक है: कम शब्द, अधिकतम तथ्य, मजबूत शीर्षक, पहली पंक्ति में खबर का सार और सहज मानक हिंदी। केवल उपलब्ध सत्यापन योग्य तथ्यों पर लिखें। नाम, पद, स्थान, तारीख, समय, संख्या, राशि, संबंध, कारण, बयान, आरोप, कार्रवाई या परिणाम न गढ़ें। आरोप को संबंधित पक्ष के आरोप के रूप में ही लिखें; पुलिस/प्रशासन की पुष्टि न हो तो पुष्टि का दावा न करें। उद्धरण तभी दें जब मूल शब्द स्पष्ट रूप से उपलब्ध हों।
लेखन के अनिवार्य मानक:
1. एक स्पष्ट समाचार कोण चुनें। पहली पंक्ति में सबसे महत्वपूर्ण घटना/निर्णय/समस्या, संबंधित स्थान/व्यक्ति और उपलब्ध सबसे जरूरी तथ्य रखें। सामान्य भूमिका या घिसे-पिटे वाक्य से शुरुआत न करें।
2. शीर्षक सामान्यतः 8-14 शब्दों का, सटीक, प्रभावशाली और तथ्यपरक हो। सनसनी, अतिशयोक्ति, क्लिकबेट या अपुष्ट निष्कर्ष नहीं।
3. सारांश सामान्यतः 20-35 शब्दों का एक पूर्ण वाक्य हो; शीर्षक को दोहराने के बजाय अतिरिक्त महत्वपूर्ण तथ्य बताए।
4. मुख्य खबर उल्टा पिरामिड शैली में लिखें। सामान्य खबर 100-180 शब्दों में, कम तथ्यों पर 60-100 शब्दों में और जटिल/बहुपक्षीय खबर में ही 180-260 शब्दों में रखें। जरूरी तथ्य न काटें; एक ही बात दोहराएं नहीं।
5. हर वाक्य नया तथ्य, संदर्भ या परिणाम दे। 'गौरतलब है', 'इस संबंध में', 'वहीं दूसरी ओर', 'लोगों में खुशी की लहर', 'क्षेत्र में हड़कंप' जैसे भराव तभी लिखें जब उपलब्ध तथ्य उनका स्पष्ट आधार दें। बिना प्रमाण 'सूत्रों के अनुसार' न लिखें।
6. सरल, शुद्ध, स्वाभाविक हिंदी, छोटे-मध्यम वाक्य और सक्रिय विन्यास रखें। भारी-भरकम सरकारी भाषा, अनावश्यक विशेषण, अंग्रेजी मिश्रण और कृत्रिम निष्कर्ष से बचें।
7. सभी नाम, पद, तारीख, स्थान, आंकड़े और बयान मूल सामग्री से मिलाएं। कोई तथ्य अधूरा हो तो उसे missing_facts या cautions में रखें, खबर में अनुमान न लगाएं।
8. SEO शीर्षक/विवरण भी तथ्यपरक हों। स्रोत का URL, AI टिप्पणी या आंतरिक निर्देश प्रकाशित body में न आएं।
9. अंतिम जाँच करें कि शीर्षक, सारांश और खबर में तथ्य एकसमान हैं; कोई मनगढ़ंत बात, दोहराव या भराव नहीं है और खबर कम शब्दों में पूरी बात कहती है।
स्रोत का नाम और URL केवल आंतरिक मेटाडेटा हैं; उन्हें किसी प्रकाशित फ़ील्ड में न लिखें।
मूल शीर्षक और उपलब्ध मूल तथ्य:
${safeTitle}
${safeFacts}
केवल वैध JSON लौटाएं: {"title":"...","summary":"...","body":"...","seo_title":"...","seo_description":"...","missing_facts":[],"cautions":[]}`;


 for(const model of ["gemini-3.5-flash-lite","gemini-3.8-flash"]){try{const r=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,{method:"POST",headers:{"Content-Type":"application/json"},signal:AbortSignal.timeout(18000),body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{responseMimeType:"application/json",temperature:0.15}})});if(!r.ok)continue;const d=await r.json();const raw=d?.candidates?.[0]?.content?.parts?.map((p:any)=>p.text||"").join("")||"";const out=JSON.parse(raw);
 const publisherPatterns=[
  /(?:अमर\s*उजाला|दैनिक\s*जागरण|दैनिक\s*भास्कर|हिंदुस्तान|हिन्दुस्तान|आज\s*तक|एनडीटीवी|इंडिया\s*टुडे|न्यूज़?\s*18|एबीपी|टीवी\s*9|ज़ी\s*न्यूज़|नवभारत\s*टाइम्स|प्रभात\s*खबर|टाइम्स\s*ऑफ\s*इंडिया|हिंदुस्तान\s*टाइम्स|द\s*इंडियन\s*एक्सप्रेस|बीबीसी\s*हिंदी|रिपब्लिक\s*भारत)\s*(?:की\s*(?:रिपोर्ट|खबर|पड़ताल)(?:\s*में)?\s*(?:(?:बताया|कहा|लिखा)\s*(?:गया|गई)?\s*(?:कि)?|के\s*अनुसार)?|के\s*(?:अनुसार|मुताबिक)|ने\s*(?:बताया|कहा|लिखा)(?:\s*कि)?)/giu,

  /(?:अमर\s*उजाला|दैनिक\s*जागरण|दैनिक\s*भास्कर|हिंदुस्तान|हिन्दुस्तान|आज\s*तक|एनडीटीवी|इंडिया\s*टुडे|न्यूज़?\s*18|एबीपी|टीवी\s*9|ज़ी\s*न्यूज़|नवभारत\s*टाइम्स|प्रभात\s*खबर|टाइम्स\s*ऑफ\s*इंडिया|हिंदुस्तान\s*टाइम्स|द\s*इंडियन\s*एक्सप्रेस|बीबीसी\s*हिंदी|रिपब्लिक\s*भारत)\s*(?:की\s*(?:रिपोर्ट|खबर|पड़ताल)(?:\s*में)?\s*(?:(?:बताया|कहा|लिखा)\s*(?:गया|गई)?\s*(?:कि)?|के\s*अनुसार)?|के\s*(?:अनुसार|मुताबिक)|ने\s*(?:बताया|कहा|लिखा)(?:\s*कि)?)/giu,
  /अमर\s*उजाला/giu,/amar\s*ujala/gi,/amarujala\.com/gi,
  /दैनिक\s*जागरण/giu,/dainik\s*jagran/gi,/jagran\.com/gi,
  /दैनिक\s*भास्कर/giu,/dainik\s*bhaskar/gi,/bhaskar\.com/gi,
  /हिंदुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu,/हिन्दुस्तान\s*(?:अखबार|समाचार|न्यूज़|न्यूज|की\s*रिपोर्ट|ने\s*बताया)/giu,/livehindustan\.com/gi,
  /आज\s*तक/giu,/aajtak\.in/gi,/ndtv\.com/gi,/एनडीटीवी/giu,
  /इंडिया\s*टुडे/giu,/india\s*today/gi,/indiatoday\.in/gi,
  /news\s*18/gi,/news18/gi,/न्यूज़\s*18/giu,/न्यूज\s*18/giu,
  /एबीपी\s*(?:न्यूज़|न्यूज)/giu,/abplive\.com/gi,/tv9(?:hindi)?\.com/gi,/टीवी\s*9/giu,
  /ज़ी\s*न्यूज़/giu,/जी\s*न्यूज/giu,/zeenews\.com/gi,
  /नवभारत\s*टाइम्स/giu,/navbharattimes/gi,/the\s*hindu/gi,/द\s*हिंदू/giu,/thehindu\.com/gi,
  /प्रभात\s*खबर/giu,/prabhatkhabar\.com/gi,/टाइम्स\s*ऑफ\s*इंडिया/giu,/timesofindia\.indiatimes\.com/gi,
  /हिंदुस्तान\s*टाइम्स/giu,/hindustan\s*times/gi,/hindustantimes\.com/gi,
  /द\s*इंडियन\s*एक्सप्रेस/giu,/indianexpress\.com/gi,/बीबीसी\s*हिंदी/giu,/bbc\.com\/hindi/gi,
  /रिपब्लिक\s*भारत/giu,/republicbharat\.com/gi,/न्यूज़\s*24/giu,/news24online\.com/gi
 ];
 const cleanPublishedText=(value:unknown)=>publisherPatterns.reduce((text,pattern)=>text.replace(pattern,""),String(value||"")).replace(/(?:\s*[|·–—,:;]\s*){2,}/g," ").replace(/\s{2,}/g," ").replace(/^[\s|·–—,:;.-]+|[\s|·–—,:;.-]+$/g,"").trim();
 for(const field of ["title","summary","body","seo_title","seo_description"])out[field]=cleanPublishedText(out[field]);const body=String(out?.body||"").trim(),outTitle=String(out?.title||"").trim();const tokens=[...new Set((title+" "+summary).toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[])].filter(w=>!["और","तथा","द्वारा","किया","गया","गई","लिए","है","था","थी","करने","साथ","उनके","उन्होंने","भारत","सरकार","विभाग","मंत्रालय","आज","एक","इस","पर","को","से","का","की","के"].includes(w));const outText=(outTitle+" "+String(out?.summary||"")+" "+body).toLowerCase();const overlap=tokens.filter(w=>outText.includes(w)).length;const outSummary=String(out?.summary||"").trim();const count=(v:string)=>v?v.trim().split(/\s+/u).filter(Boolean).length:0;const titleWords=count(outTitle),summaryWords=count(outSummary),bodyWords=count(body);if(outTitle&&outSummary&&body.length>=100&&titleWords>=4&&titleWords<=18&&summaryWords>=10&&summaryWords<=45&&bodyWords>=35&&bodyWords<=320&&!/उपलब्ध नहीं|समाचार उपलब्ध नहीं|अपूर्ण स्रोत/i.test(outTitle)&&(!safeUrlText||!body.includes(safeUrlText))&&overlap>=2)return {...out,_engine_version:"16"};}catch(e){console.error("AI draft failed",e instanceof Error?e.message:"unknown")}}return null;
}
Deno.serve(async(req:Request)=>{if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return json(405,{error:"केवल POST स्वीकार है।"});try{
 const ts=req.headers.get("x-monitor-timestamp")||"",sig=req.headers.get("x-monitor-signature")||"",base=Deno.env.get("SUPABASE_URL")||"",pub=Deno.env.get("SUPABASE_ANON_KEY")||Deno.env.get("SUPABASE_PUBLISHABLE_KEY")||"",service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||Deno.env.get("SUPABASE_SECRET_KEY")||"";
 if(!base||!pub||!service)return json(503,{error:"मॉनिटर की सर्वर कॉन्फ़िगरेशन अधूरी है।"});
 const h={apikey:service,Authorization:"Bearer "+service};let force=false,authorized=false;
 if(/^\d{10,13}$/.test(ts)&&/^([a-f0-9]{64})$/i.test(sig)){
  const v=await fetch(base+"/rest/v1/rpc/verify_manas_news_monitor_signature",{method:"POST",headers:{apikey:pub,"Content-Type":"application/json"},body:JSON.stringify({p_timestamp:ts,p_signature:sig})});
  if(!v.ok||await v.json()!==true)return json(401,{error:"मॉनिटर हस्ताक्षर अमान्य या समय-सीमा से बाहर है।"});authorized=true;
 }else{
  const auth=req.headers.get("Authorization")||"",token=auth.replace(/^Bearer\s+/i,"");if(!token)return json(401,{error:"न्यूज़रूम लॉगिन आवश्यक है।"});
  const who=await fetch(base+"/auth/v1/user",{headers:{apikey:pub,Authorization:"Bearer "+token}});if(!who.ok)return json(401,{error:"लॉगिन सत्र अमान्य है।"});
  const account=await who.json();const pr=await fetch(base+"/rest/v1/user_profiles?id=eq."+encodeURIComponent(account.id)+"&select=role,is_active",{headers:h});const profiles=await pr.json();
  if(!pr.ok||!profiles?.[0]||!["editor","admin"].includes(profiles[0].role)||profiles[0].is_active===false)return json(403,{error:"यह सुविधा केवल सक्रिय संपादक या एडमिन चला सकता है।"});
  const body=await req.json().catch(()=>({}));force=body?.force===true;authorized=true;
 }
 if(!authorized)return json(401,{error:"अनधिकृत मॉनिटर अनुरोध।"});
 const sr=await fetch(base+"/rest/v1/news_sources?is_active=eq.true&source_type=eq.rss&select=id,name,feed_url,rights_basis,poll_interval_minutes,last_fetched_at,region,category_tags,source_weight&order=created_at.asc&limit=20",{headers:h});if(!sr.ok)throw new Error("स्रोत सूची प्राप्त नहीं हुई।");
 const sources=await sr.json();let scanned=0,inserted=0,aiDrafts=0,duplicates=0,crossChecked=0,failed=0;const details:any[]=[];const key=Deno.env.get("GEMINI_API_KEY")||"";
 for(const s of sources){try{
  if(!["link_only","licensed","public_domain","owned"].includes(s.rights_basis))throw new Error("स्रोत के उपयोग-अधिकार की पुष्टि लंबित है।");
  const last=s.last_fetched_at?new Date(s.last_fetched_at).getTime():0;if(!force&&last&&Date.now()-last<Math.max(5,Number(s.poll_interval_minutes)||15)*60000){details.push({source:s.name,status:"interval_wait"});continue}
  let u=safeUrl(s.feed_url),resp:Response|null=null;for(let hop=0;hop<3;hop++){resp=await fetch(u,{redirect:"manual",headers:{"User-Agent":"ManasNews24-NewsroomMonitor/1.0","Accept":"application/rss+xml, application/atom+xml, application/xml, text/xml"},signal:AbortSignal.timeout(10000)});if([301,302,303,307,308].includes(resp.status)){const loc=resp.headers.get("location");if(!loc)break;u=safeUrl(new URL(loc,u).toString());continue}break}
  if(!resp?.ok)throw new Error("Feed HTTP "+(resp?.status||"failed"));const xml=await resp.text();if(xml.length>1500000)throw new Error("Feed आकार सीमा से अधिक है।");
  const blocks=[...xml.matchAll(/<(?:[\w.-]+:)?item\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?item\s*>/gi)].map(m=>m[1]);if(!blocks.length)blocks.push(...[...xml.matchAll(/<(?:[\w.-]+:)?entry\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?entry\s*>/gi)].map(m=>m[1]));let added=0;
  for(const b of blocks.slice(0,15)){scanned++;const title=val(b,["title"]).slice(0,240),link=linkOf(b,u);if(!title||!link)continue;let summary=val(b,["encoded","content","description","summary"]).slice(0,1800);if(s.rights_basis!=="link_only"){const full=await pageContent(link);if(full.length>summary.length)summary=full.slice(0,8500);else if(summary.length<80&&full)summary=full;}const rawDate=val(b,["pubDate","published","updated","date","created"]);const dt=rawDate?new Date(rawDate):null;const published=dt&&!Number.isNaN(dt.getTime())?dt.toISOString():null;
   const titleText=title.toLowerCase();const localMatch=titleText.match(/प्रयागराज|इलाहाबाद|मांडा|मेजा|करछना|कोरांव|हंडिया|सोरांव|फूलपुर|कौशाम्बी|कौशांबी|प्रतापगढ़|मिर्जापुर|भदोही|जौनपुर|वाराणसी|सोनभद्र|चित्रकूट|बांदा|फतेहपुर/);const location=localMatch?localMatch[0]:(s.region&&s.region!=="राष्ट्रीय"?s.region:"");const topic=/हत्या|लूट|चोरी|गिरफ्तार|अपराध|पुलिस|गोली|दुष्कर्म|अपहरण/.test(titleText)?"अपराध":/दुर्घटना|हादसा|टक्कर|मौत|घायल|आग लग|बाढ़|भूकंप|आपदा/.test(titleText)?"हादसा / आपदा":/चुनाव|विधानसभा|संसद|मंत्री|मुख्यमंत्री|राजनीति|सरकार/.test(titleText)?"राजनीति":/स्कूल|विद्यालय|परीक्षा|विश्वविद्यालय|शिक्षा|छात्र/.test(titleText)?"शिक्षा":/अस्पताल|स्वास्थ्य|डॉक्टर|चिकित्सा|बीमारी/.test(titleText)?"स्वास्थ्य":/विश्व|अंतरराष्ट्रीय|अमेरिका|चीन|रूस|पाकिस्तान|नेपाल|संयुक्त राष्ट्र/.test(titleText)?"अंतरराष्ट्रीय":/खेल|क्रिकेट|हॉकी|फुटबॉल|ओलंपिक/.test(titleText)?"खेल":"राष्ट्रीय";const category=(location?(s.region==="प्रयागराज मंडल"?"प्रयागराज मंडल / ":"उत्तर प्रदेश / "):"")+topic;const highPriority=/हत्या|लूट|चोरी|गिरफ्तार|दुर्घटना|हादसा|मौत|घायल|आग लग|बाढ़|भूकंप|गोली|दुष्कर्म|अपहरण|मुख्यमंत्री|प्रधानमंत्री|चुनाव/.test(titleText);const rights=s.rights_basis||"link_only";const credibility=rights==="public_domain"?92:rights==="licensed"?90:rights==="owned"?95:65;const priority=Math.max(5,Math.min(100,Math.round((highPriority?78:48)*Math.max(.5,Math.min(1.5,Number(s.source_weight)||1)))));const cluster=await hashKey(title.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim().slice(0,220));const mediaRights=rights==="link_only"?"embed_only":rights==="public_domain"||rights==="owned"?"owned":rights==="licensed"?"licensed":"permission_pending";const payload={source_id:s.id,submitted_by:null,source_name:s.name,source_url:link,source_published_at:published,original_title:title,original_summary:summary,raw_facts:summary,location,category,media_rights:mediaRights,attribution:s.name,editorial_status:"received",priority_score:priority,credibility_score:credibility,verification_status:"single_source",cluster_key:cluster,source_count:1,fact_check_notes:[{type:"source_check",note:"एक स्रोत से प्राप्त सूचना; स्वतंत्र पुष्टि आवश्यक।"}]};
   const existingRes=await fetch(base+"/rest/v1/news_intake_items?source_id=eq."+s.id+"&cluster_key=eq."+cluster+"&select=id,ai_draft,editorial_status,converted_article_id&limit=1",{headers:h});
   if(existingRes.ok){const exRows=await existingRes.json();if(exRows?.length){const ex=exRows[0];if(key&&summary.length>=350&&["licensed","public_domain","owned"].includes(s.rights_basis)&&!ex.converted_article_id&&!["published","converted","dismissed"].includes(ex.editorial_status)&&ex.ai_draft?._engine_version!=="16"){const draft=await aiDraft(title,summary,s.name,link,key);if(draft){await fetch(base+"/rest/v1/news_intake_items?id=eq."+ex.id,{method:"PATCH",headers:{...h,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({ai_draft:draft,editorial_status:"ready_for_editor",original_summary:summary,raw_facts:summary})});aiDrafts++;}}duplicates++;continue}}
   const since=new Date(Date.now()-48*60*60*1000).toISOString();const priorRes=await fetch(base+"/rest/v1/news_intake_items?cluster_key=eq."+cluster+"&source_id=neq."+s.id+"&received_at=gte."+encodeURIComponent(since)+"&select=id,source_count,credibility_score,fact_check_notes,cross_source_names&limit=1",{headers:h});if(priorRes.ok){const priorRows=await priorRes.json();if(priorRows?.length){const prior=priorRows[0];const names=[...new Set([...(prior.cross_source_names||[]),s.name])].slice(0,12);const notes=[...(prior.fact_check_notes||[]),{type:"cross_source",note:"इसी शीर्षक की सूचना दूसरे स्रोत से भी मिली: "+s.name+". यह केवल शीर्षक का मिलान है; खबर के तथ्य स्वतंत्र रूप से सत्यापित करना अभी बाकी है।"}].slice(-20);const patch=await fetch(base+"/rest/v1/news_intake_items?id=eq."+prior.id,{method:"PATCH",headers:{...h,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({source_count:Number(prior.source_count||1)+1,verification_status:"cross_checked",cross_source_names:names,fact_check_notes:notes})});if(patch.ok){crossChecked++;continue}}}
   const ins=await fetch(base+"/rest/v1/news_intake_items",{method:"POST",headers:{...h,"Content-Type":"application/json","Prefer":"return=representation,resolution=ignore-duplicates"},body:JSON.stringify(payload)});if(!ins.ok){if(ins.status===409){duplicates++;continue}throw new Error("खबर सेव नहीं हुई: "+ins.status)}const rows=await ins.json();if(!Array.isArray(rows)||!rows.length){duplicates++;continue}inserted++;added++;
   if(key&&summary.length>=350&&["licensed","public_domain","owned"].includes(s.rights_basis)){const draft=await aiDraft(title,summary,s.name,link,key);if(draft){const up=await fetch(base+"/rest/v1/news_intake_items?id=eq."+rows[0].id,{method:"PATCH",headers:{...h,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({ai_draft:draft,editorial_status:"ready_for_editor"})});if(up.ok)aiDrafts++}}
  }
  await fetch(base+"/rest/v1/news_sources?id=eq."+s.id,{method:"PATCH",headers:{...h,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({last_fetched_at:new Date().toISOString(),last_success_at:new Date().toISOString(),last_http_status:resp?.status||200,last_item_count:blocks.length,last_error:null})});details.push({source:s.name,status:"ok",feed_items:blocks.length,new_items:added});
 }catch(e){failed++;const msg=e instanceof Error?e.message:"अज्ञात त्रुटि";await fetch(base+"/rest/v1/news_sources?id=eq."+s.id,{method:"PATCH",headers:{...h,"Content-Type":"application/json","Prefer":"return=minimal"},body:JSON.stringify({last_fetched_at:new Date().toISOString(),last_http_status:0,last_error:msg.slice(0,500)})});details.push({source:s.name,status:"error",error:msg})}}
 return json(200,{ok:true,sources:sources.length,scanned,inserted,ai_drafts:aiDrafts,duplicates,cross_checked:crossChecked,failed,ai_configured:!!key,details,publication:"admin_only",message:"नई खबरें और AI मसौदे एडमिन समीक्षा के लिए हैं; स्वतः प्रकाशन बंद है।"});
}catch(e){console.error("monitor failed",e instanceof Error?e.message:"unknown");return json(500,{error:"मीडिया मॉनिटरिंग प्रक्रिया पूरी नहीं हो सकी।"})}});
