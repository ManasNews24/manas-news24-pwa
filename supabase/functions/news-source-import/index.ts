import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const reply=(status:number,body:unknown)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
const allowedHosts=["amarujala.com","jagran.com","livehindustan.com","bhaskar.com","ndtv.com","aajtak.in","indiatoday.in","timesofindia.indiatimes.com","thehindu.com","news18.com","zeenews.india.com","abplive.com","tv9hindi.com","prabhatkhabar.com","navbharattimes.indiatimes.com","news24online.com","etvbharat.com"];
function validSourceUrl(raw:string):URL|null{try{const u=new URL(raw);const host=u.hostname.toLowerCase().replace(/^www\./,"");if(u.protocol!=="https:"||u.username||u.password||(u.port&&u.port!=="443")||/^\d{1,3}(\.\d{1,3}){3}$/.test(host)||host==="localhost"||host.endsWith(".localhost")||host.endsWith(".local")||!allowedHosts.some(d=>host===d||host.endsWith("."+d)))return null;return u}catch{return null}}
function decodeHtml(s:string):string{return s.replace(/&nbsp;|&#160;/gi," ").replace(/&amp;/gi,"&").replace(/&quot;|&#34;/gi,'"').replace(/&#39;|&apos;/gi,"'").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,Number(n)))).replace(/&#x([0-9a-f]+);/gi,(_,n)=>String.fromCodePoint(Math.min(0x10ffff,parseInt(n,16))))}
function getMeta(html:string,key:string,attr="property"):string{for(const tag of html.matchAll(/<meta\b[^>]*>/gi)){const t=tag[0],a=t.match(new RegExp("\\b"+attr+"=[\"']([^\"']+)[\"']","i"))?.[1],c=t.match(/\bcontent=["']([^"']*)["']/i)?.[1];if(a?.toLowerCase()===key.toLowerCase()&&c)return c}return ""}
function cleanText(html:string):string{return decodeHtml(html.replace(/<!--[\s\S]*?-->/g," ").replace(/<(script|style|noscript|svg|nav|footer|header|aside|form|iframe|button)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/article|\/section)\b[^>]*>/gi,"\n").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim())}
function extractStructuredArticle(html:string):string{
 const candidates:string[]=[];const seen=new Set<object>();
 const keys=["articleBody","article_body","bodyText","fullText","contentText","description","text","content","body","story","storyText","articleText","newsContent","detail","details","paragraphs"];
 const add=(s:string)=>{const value=s.trim();if(value.length>180&&/[\u0900-\u097F]/.test(value)&&!/^\s*[\[{]/.test(value)&&!/"(?:_id|slug|status|type)"\s*:/.test(value.slice(0,500)))candidates.push(value)};
 const walk=(v:any,d=0)=>{
  if(d>16||v==null)return;
  if(typeof v==="string"){
   if(v.length>180){add(v);const decoded=v.replace(/\\u([0-9a-f]{4})/gi,(_,h)=>String.fromCharCode(parseInt(h,16))).replace(/\\n/g,"\\n");if(decoded!==v&&decoded.length>180)add(decoded);if((/^\\s*[\\[{]/.test(v)||/\\\"(?:articleBody|content|body|text)/i.test(v))&&v.length<1200000){try{walk(JSON.parse(v),d+1)}catch{}}}
   return;
  }
  if(typeof v!=="object"||seen.has(v))return;seen.add(v);
  if(Array.isArray(v)){for(const x of v)walk(x,d+1);return}
  for(const [k,x] of Object.entries(v)){if(typeof x==="string"&&keys.includes(k)&&x.trim().length>120)add(x);walk(x,d+1)}
 };
 for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  const attrs=m[1],raw=m[2].trim();if(!raw||raw.length>1500000)continue;
  if(/application\/(?:ld\+json|json)/i.test(attrs)||/__NEXT_DATA__|__NUXT__|__APOLLO_STATE__/i.test(attrs)||/^[\[{]/.test(raw)){try{walk(JSON.parse(raw))}catch{}}
  // Some publisher pages wrap JSON state in a JavaScript assignment rather than a JSON script tag.
  if(/articleBody|bodyText|fullText|contentText|__INITIAL_STATE__|__PRELOADED_STATE__/i.test(raw)){
   const bodyMatches=raw.matchAll(/"(?:articleBody|bodyText|fullText|contentText)"\s*:\s*"((?:\\\\.|[^"\\\\]){120,})"/gi);
   for(const hit of bodyMatches){try{add(JSON.parse('"'+hit[1]+'"'))}catch{add(hit[1].replace(/\\\\n/g," ").replace(/\\\\"/g,'"'))}}
   const assigned=raw.match(/(?:window\.)?(?:__INITIAL_STATE__|__PRELOADED_STATE__|__NEXT_DATA__)\s*=\s*([\[{][\s\S]*)/);
   if(assigned){const payload=assigned[1].replace(/;\s*$/,"");try{walk(JSON.parse(payload))}catch{}}
  }
 }
 // Also inspect common article-body HTML attributes when scripts are unavailable.
 for(const match of html.matchAll(/<(?:div|section|article)[^>]*(?:itemprop=["']articleBody["']|class=["'][^"']*(?:article-body|articleBody|story-content|article-content)[^"']*["'])[^>]*>([\s\S]*?)<\/(?:div|section|article)>/gi)){const body=cleanText(match[1]);if(body.length>180)candidates.push(body)}
 candidates.sort((a,b)=>{const score=(s:string)=>s.length+((s.match(/[\u0900-\u097F]/g)||[]).length*2)+((s.match(/[।!?]/g)||[]).length*30);return score(b)-score(a)});
 for(const x of candidates){const t=cleanText(x);if(t.length>180)return t}
 return "";
}
function looksLikeJsonPayload(value:string):boolean{const s=value.slice(0,1200);return /^\s*[\[{]/.test(s)||(/"(?:_id|slug|status|type|title_hn)"\s*:/.test(s)&&s.includes("{"))}
function hasReadableHindi(value:string):boolean{
 const s=value.replace(/<script\b[\s\S]*?<\/script>/gi," ").replace(/<style\b[\s\S]*?<\/style>/gi," ");
 const count=(s.match(/[\u0900-\u097F]/g)||[]).length;
 return s.length>220&&count>90&&!looksLikeJsonPayload(s);
}
function decodeReaderPayload(value:string):string{
 return value.replace(/^Title:\s*[^\n]*\n+/i,"").replace(/^URL Source:\s*[^\n]*\n+/i,"").replace(/^Markdown Content:\s*/i,"").replace(/\n{3,}/g,"\n\n").trim();
}
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});if(req.method!=="POST")return reply(405,{error:"केवल POST अनुरोध स्वीकार है।"});
 const token=(req.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");const supabaseUrl=Deno.env.get("SUPABASE_URL")!,anonKey=Deno.env.get("SUPABASE_ANON_KEY")!;if(!token)return reply(401,{error:"लॉगिन आवश्यक है।"});
 const ur=await fetch(supabaseUrl+"/auth/v1/user",{headers:{apikey:anonKey,Authorization:"Bearer "+token}});if(!ur.ok)return reply(401,{error:"लॉगिन की पुष्टि नहीं हो सकी।"});const user=await ur.json();
 const pr=await fetch(supabaseUrl+"/rest/v1/user_profiles?id=eq."+encodeURIComponent(user.id)+"&select=role,is_active",{headers:{apikey:anonKey,Authorization:"Bearer "+token}});if(!pr.ok)return reply(403,{error:"भूमिका की पुष्टि नहीं हो सकी।"});const profiles=await pr.json();if(!profiles?.length||profiles[0].is_active===false||!["editor","admin"].includes(profiles[0].role))return reply(403,{error:"स्रोत लिंक आयात करने की अनुमति केवल संपादक और एडमिन को है।"});
 let input:any;try{input=await req.json()}catch{return reply(400,{error:"अनुरोध पढ़ा नहीं जा सका।"})}
 let url=validSourceUrl(String(input.url||"").trim());if(!url)return reply(400,{error:"केवल समर्थित समाचार वेबसाइटों के HTTPS लिंक स्वीकार हैं।"});
 let response:Response|null=null;
 for(let attempt=0;attempt<3;attempt++){const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),15000);try{response=await fetch(url.href,{redirect:"manual",signal:controller.signal,headers:{"User-Agent":"Mozilla/5.0 (compatible; ManasNews24Editorial/1.0)","Accept":"text/html,application/xhtml+xml"}})}catch{clearTimeout(timer);return reply(502,{error:"मूल पेज प्राप्त नहीं हो सका। वेबसाइट ने अनुरोध रोका हो सकता है।"})}clearTimeout(timer);if(response.status>=300&&response.status<400){const loc=response.headers.get("location");if(!loc)return reply(502,{error:"स्रोत वेबसाइट ने अस्पष्ट redirect दिया।"});const next=validSourceUrl(new URL(loc,url).href);if(!next)return reply(400,{error:"स्रोत वेबसाइट का redirect सुरक्षित/समर्थित डोमेन पर नहीं है।"});url=next;continue}break}
 if(!response||!response.ok)return reply(502,{error:"स्रोत वेबसाइट से खबर नहीं मिली ("+(response?.status||"network")+")."});if(!(response.headers.get("content-type")||"").includes("text/html"))return reply(415,{error:"यह लिंक HTML समाचार पेज नहीं है।"});
 const declared=Number(response.headers.get("content-length")||0);if(declared>1500000)return reply(413,{error:"स्रोत पेज बहुत बड़ा है।"});const bytes=new Uint8Array(await response.arrayBuffer());if(bytes.length>1500000)return reply(413,{error:"स्रोत पेज 1.5 MB से बड़ा है।"});
 const html=new TextDecoder("utf-8").decode(bytes);const title=decodeHtml(getMeta(html,"og:title")||getMeta(html,"twitter:title","name")||html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||"").replace(/<[^>]+>/g," ").trim().slice(0,240);const description=decodeHtml(getMeta(html,"og:description")||getMeta(html,"description","name")||"").slice(0,600);
 // पेज में कई article cards हो सकते हैं; सबसे लंबा वास्तविक article/main body चुनें।
 const articleCandidates=[...html.matchAll(/<(article|main)\\b[^>]*>([\\s\\S]*?)<\\/\\1>/gi)].map(m=>cleanText(m[2])).filter(value=>value.length>=250&&!looksLikeJsonPayload(value));
 articleCandidates.sort((a,b)=>b.length-a.length);
 let extracted=articleCandidates[0]||"";
 const structured=extractStructuredArticle(html);
 if(structured.length>extracted.length)extracted=structured;
 if(looksLikeJsonPayload(extracted))extracted="";
 let text=(extracted.length>=250?extracted:cleanText(html)).slice(0,9000);
 let extractionMethod=structured.length>0&&structured.length>=extracted.length?"structured_article":articleCandidates.length?"article_body":"page_text";
// Publisher anti-bot pages may return an empty shell or only technical JSON.
const fallbackAttempts:string[]=[];
if(!hasReadableHindi(text)){
 const target=url.href;
 const readers=[
  "https://r.jina.ai/http://"+url.hostname+url.pathname+url.search,
  "https://r.jina.ai/https://"+url.hostname+url.pathname+url.search,
  "https://api.allorigins.win/raw?url="+encodeURIComponent(target),
  "https://api.codetabs.com/v1/proxy?quest="+encodeURIComponent(target)
 ];
 for(const readerUrl of readers){
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),18000);
  try{
   const readerResponse=await fetch(readerUrl,{signal:controller.signal,headers:{"Accept":"text/plain,text/html,application/xhtml+xml","User-Agent":"Mozilla/5.0 (compatible; ManasNews24Editorial/1.0)"}});
   const body=(await readerResponse.text()).slice(0,1800000);
   fallbackAttempts.push(readerResponse.status+":"+body.length);
   if(readerResponse.ok&&body.length>180){
    let candidate=decodeReaderPayload(body);
    if(!hasReadableHindi(candidate)){
     const articleHtml=candidate.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i)?.[1]||candidate.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i)?.[1]||candidate;
     candidate=cleanText(articleHtml);
     if(!hasReadableHindi(candidate))candidate=extractStructuredArticle(body);
    }
    if(hasReadableHindi(candidate)){text=candidate.slice(0,9000);extractionMethod="reader_fallback";break}
   }
  }catch(error){fallbackAttempts.push(error instanceof Error?error.name:"fetch-error")}
  finally{clearTimeout(timer)}
 }
}
if(!hasReadableHindi(text))return reply(422,{error:"समाचार वेबसाइट से पढ़ने योग्य हिंदी लेख प्राप्त नहीं हो सका। स्वचालित वैकल्पिक स्रोतों ने भी पूरा लेख नहीं दिया। कृपया मूल खबर का पाठ कॉपी करके विवरण बॉक्स में पेस्ट करें।",diagnostic:{http_status:response.status,html_bytes:bytes.length,page_title:title,extracted_chars:extracted.length,fallback_attempts:fallbackAttempts}});
 const sourceDomain=url.hostname.replace(/^www\\./,"");const sourceNames:Record<string,string>={"amarujala.com":"अमर उजाला","jagran.com":"दैनिक जागरण","livehindustan.com":"हिंदुस्तान","bhaskar.com":"दैनिक भास्कर","ndtv.com":"NDTV","aajtak.in":"आज तक","indiatoday.in":"इंडिया टुडे","thehindu.com":"द हिंदू","news18.com":"News18","abplive.com":"ABP न्यूज़","tv9hindi.com":"TV9 भारतवर्ष","prabhatkhabar.com":"प्रभात खबर","navbharattimes.indiatimes.com":"नवभारत टाइम्स"};const sourceName=Object.entries(sourceNames).find(([domain])=>sourceDomain===domain||sourceDomain.endsWith("."+domain))?.[1]||sourceDomain;
 const sourceParagraphs=text.split(/\\n\\s*\\n/).map(x=>x.trim()).filter(x=>x.length>35).length;
 const qualityWarning=text.length<650||sourceParagraphs<3?"स्रोत से पूरा लेख स्पष्ट रूप से नहीं मिला (पाठ "+text.length+" अक्षर, अनुच्छेद "+sourceParagraphs+")। अधूरे पाठ से खबर स्वतः तैयार नहीं की गई; मूल लेख का पूरा पाठ विवरण बॉक्स में जोड़ें।":null;
 return reply(200,{source_title:title,source_description:description,source_reference:{title,description},source_domain:sourceDomain,source_name:sourceName,source_url:url.href,source_text:text,source_text_length:text.length,source_paragraphs:sourceParagraphs,extraction_method:extractionMethod,quality_warning});
});