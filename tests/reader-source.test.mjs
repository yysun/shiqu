// Source regressions cover citation resolution, checked outage excerpts, and book isolation.
import test from 'node:test';
import assert from 'node:assert/strict';
import {lookupOriginal,sourceQuery,originalBlocks,verifiedPassage} from '../lib/reader-source.ts';
import {saveStoryOriginal} from '../lib/reader-source-storage.ts';
import {readLinkedStorySource} from '../server/reader-web-source.ts';
const selection={bookId:'shishuo',storyTitle:'曹娥碑',theme:'聪明与糊涂',length:10,voice:false};
const plan={sourceReference:'《世说新语·捷悟》第1则（曹娥碑条）',pages:[{caption:'曹操与杨修一同走到曹娥碑前。'}]};
const json=value=>new Response(JSON.stringify(value),{headers:{'Content-Type':'application/json'}});

test('linked chapter extraction uses real headings, retains nested text, and rejects directory-only or oversized input',async()=>{
 const link='https://example.org/read',received='https://example.org/book',first='乡人听说山上无雨，约定先去察看水井，再回村报告所见。',nested='第二天井已干涸，乡人商量换一条山路寻找水源。',other='另一章记载的是另外一位旅人返乡，和去山中寻找水源无关。';
 const sample=`<h1>乡间记事</h1><h2>第一章 问雨</h2><p>${first}</p><h3>翌日</h3><p>${nested}</p><h2>第二章</h2><p>${other}</p>`;
 const page=(source=sample,contentType='text/html',url=received)=>async(target,{signal})=>{
  assert.equal(target,link);signal?.throwIfAborted();return {url,contentType,bytes:new TextEncoder().encode(source),fetchedAt:'2026-12-01T00:00:00.000Z'};
 };
 const result=await readLinkedStorySource(link,'第一章 问雨',undefined,page());
 assert.equal(result.source?.url,received);assert.match(result.source.text,new RegExp(nested,'u'));assert.doesNotMatch(result.source.text,/旅人返乡/u);
 assert.equal((await readLinkedStorySource(link,'问雨',undefined,page())).source?.title,'第一章 问雨');
 assert.equal((await readLinkedStorySource(link,'第一章 翌日',undefined,page())).source?.text,nested);
 assert.match((await readLinkedStorySource(link,undefined,undefined,page())).source?.text,/旅人返乡/u);
 assert.match((await readLinkedStorySource(link,'第四章',undefined,page())).message,/没有找到/u);
 const ambiguous=await readLinkedStorySource(link,'第一章',undefined,page(`${sample}<h2>第一章</h2><p>${first}</p>`));
 assert.equal(ambiguous.source,null);assert.match(ambiguous.message,/多个同名/u);
 const text=await readLinkedStorySource(link,'第一章',undefined,page(`第一章 问雨\n${first}\n第二章\n${other}`,'text/plain'));
 assert.equal(text.source?.text,first);
 const wikiText=sample.replace('<h1>乡间记事</h1>','<header><h1>宋史/卷316</h1></header>');
 const wiki=await readLinkedStorySource(link,'卷316 问雨',undefined,page(wikiText,'text/html','https://zh.wikisource.org/wiki/宋史/卷316'));
 assert.match(wiki.source?.text,/无雨/u);assert.doesNotMatch(wiki.source.text,/旅人返乡/u);
 const wrongWiki=await readLinkedStorySource(link,'卷316',undefined,page(wikiText.replace('宋史/卷316','宋史/卷317'),'text/html','https://zh.wikisource.org/w/index.php?title=宋史/卷316&oldid=999'));
 assert.equal(wrongWiki.source,null);
 const links=await readLinkedStorySource(link,undefined,undefined,page('<h1>所有篇目</h1><ul><li><a href="/1">'+first+other+'</a></li></ul>'));
 assert.equal(links.source,null);assert.match(links.message,/正文不足/u);
 const long=await readLinkedStorySource(link,undefined,undefined,page(`<p>${'资料'.repeat(12001)}</p>`));
 assert.equal(long.source,null);assert.match(long.message,/太长/u);
});

test('external chapter lookup accepts an exact volume or section, and never accepts the known story outside the chosen scope',async()=>{
 const head='包拯出知天长县，有人割牛舌后又告发牛主私杀牛，包拯当面问出真情。',child='这段附录接着交代了本节人物转任的事，与前文同属包拯一节。',other='吴奎另有传记，这一段原文与前一节的主人公和所作所为均无关系。';
 const html=`<h2>包拯</h2><p>${head}</p><h3>附录</h3><p>${child}</p><h2>吳奎</h2><p>${other}</p>`;
 const target=chapter=>({...selection,bookId:'other',customBook:'《宋史》',storyTitle:'包拯断牛舌案',discovery:{mode:'auto',chapter}});
 const hint={sourceReference:'《宋史》卷316#包拯',candidateDescription:'牛主来诉，包拯断案。'};
 const transport=(title='宋史/卷316',text=html)=>async url=>{
  const params=new URL(url).searchParams;
  if(params.get('page')==='宋史/卷316')return json({parse:{title,text,revid:316}});
  if(params.get('action')==='query'){
   assert.match(params.get('srsearch'),/prefix:宋史\/$/u);
   return json({query:{search:[{title,pageid:1}]}});
  }
  return params.get('pageid')==='1'?json({parse:{title,text,revid:316}}):json({error:{code:'missingtitle'}});
 };
 for(const [chapter,body] of [['卷316',`${head}\n\n${child}\n\n${other}`],['卷316 包拯',`${head}\n\n${child}`],['卷316·包拯',`${head}\n\n${child}`],['包拯',`${head}\n\n${child}`]]){
  const result=await lookupOriginal(target(chapter),hint,transport());
  assert.equal(result.source?.text,body,chapter);assert.match(result.source.url,/oldid=316/u);
 }
 for(const [title,text] of [['宋史/卷319',html],['宋史演义/卷316',html],['宋史 (异本)/卷316',html],['宋史/卷316',html.replace('包拯</h2>','别名</h2>')]]){
  const result=await lookupOriginal(target('卷316#包拯'),hint,transport(title,text));
  assert.equal(result.source,null,title);
 }
 const long=await lookupOriginal(target('卷316'),hint,transport('宋史/卷316',`<p>${'正文'.repeat(12001)}</p>`));
 assert.equal(long.source,null);assert.match(long.message,/太长.*小节/u);
 const named=await lookupOriginal({...target('归乡记'),customBook:'未入库古籍'},hint,async()=>json({parse:{title:'未入庫古籍/歸鄉記',text:`<p>${head}</p>`}}));
 assert.equal(named.source?.text,head);
 const distinctTitle=await lookupOriginal({...target('紀事（上）'),customBook:'未入库古籍'},hint,async url=>{
  const params=new URL(url).searchParams;
  if(params.get('action')==='query')return json({query:{search:[]}});
  assert.match(params.get('page'),/紀事\(上\)$/u);
  return json({parse:{title:'未入庫古籍/紀事',text:`<p>${head}</p>`}});
 });
 assert.equal(distinctTitle.source,null);
 const appendix=await lookupOriginal({...target('归乡记'),customBook:'未入库古籍'},hint,async url=>json(new URL(url).searchParams.get('action')==='query'?{query:{search:[]}}:{parse:{title:'未入庫古籍/歸鄉記/附錄',text:`<p>${head}</p>`}}));
 assert.equal(appendix.source,null);
 const duplicate=await lookupOriginal(target('卷316 包拯'),hint,transport('宋史/卷316',html+`<h2>包拯</h2><p>${head}</p>`));
 assert.equal(duplicate.source,null);assert.match(duplicate.message,/同名/u);
 const third=await lookupOriginal(target('包拯'),hint,async url=>{
  const params=new URL(url).searchParams;
  if(params.get('page'))return json({parse:{title:'宋史/卷316',text:html}});
  if(params.get('action')==='query')return json({query:{search:[316,317,318].map(pageid=>({pageid,title:'宋史/卷'+pageid}))}});
  const alias=params.get('pageid');return json({parse:{title:'宋史/卷'+alias,text:alias==='317'?`<h2>吴奎</h2><p>${other}</p>`:html}});
 });
 assert.equal(third.source,null);assert.match(third.message,/同名/u);
});

test('chapter source lookup fences a legacy original cache and observes search cancellation',async()=>{
 const saved=new Map(),assets={async get(key){return saved.get(key)},async put(key,data){saved.set(key,new Blob([data]));}};
 const selected={...selection,bookId:'other',customBook:'宋史',storyTitle:'包拯断牛舌案'},hint={sourceReference:'《宋史》卷316#包拯'};
 assert.ok((await saveStoryOriginal(assets,selected,hint,'same-story',async()=>assert.fail('cached passage should be available'))).source);
 const scoped={...selected,discovery:{mode:'auto',chapter:'卷317 包拯'}};
 const missing=await saveStoryOriginal(assets,scoped,hint,'same-story',async url=>json(new URL(url).searchParams.get('action')==='query'?{query:{search:[]}}:{error:{code:'missingtitle'}}));
 assert.equal(missing.source,null);assert.equal(saved.size,1);
 const abort=new AbortController(),reason=new Error('停止查找');
 await assert.rejects(lookupOriginal(scoped,hint,async(_url,{signal})=>{
  abort.abort(reason);signal.throwIfAborted();
 },abort.signal),error=>error===reason);
});
test('numbered citations resolve to the edition chapter title instead of prose page names',()=>{
 for(const [bookId,reference,chapter] of [
  ['西游记','《西游记》第一回 灵根育孕源流出 心性修持大道生','第001回'],
  ['西游记','《西遊記·第三十七回》','第037回'],
  ['西游记','《西游记》第一百回','第100回'],
  ['搜神记','干宝《搜神记》卷一·成公智琼（弦超与成公智琼）','第01卷'],
  ['搜神记','《搜神记》第十二卷','第12卷'],
  ['儒林外史','《儒林外史》第三回','第03回'],
 ])assert.deepEqual(sourceQuery({...selection,bookId},{sourceReference:reference,pages:[]}),{book:bookId,chapter});
});
test('the two deployed failures have revision-linked originals during a complete source outage',async()=>{
 const cases=[['西游记','石猴出世与探寻水帘洞','《西游记》第一回 灵根育孕源流出 心性修持大道生','化作一个石猴','水帘洞'],['搜神记','弦超','干宝《搜神记》卷一·成公智琼（弦超与成公智琼）','魏济北郡从事掾弦超','克复旧好']];
 for(const [bookId,storyTitle,sourceReference,start,end] of cases){
  const result=await lookupOriginal({...selection,bookId,storyTitle},{sourceReference,pages:[]},async()=>{assert.fail('verified original must not depend on the remote API');});
  assert.ok(result.source.text.includes(start));assert.ok(result.source.text.includes(end));assert.match(result.source.url,/oldid=\d+/);
 }
 assert.equal(verifiedPassage({...selection,bookId:'西游记',storyTitle:'其他故事'},{sourceReference:'《西游记》第一回',pages:[]}),null);
 assert.equal(verifiedPassage({...selection,bookId:'聊斋志异',storyTitle:'弦超'},{sourceReference:'《聊斋志异》',pages:[]}),null);
});
test('numbered chapters can be fetched and accepted without invoking search',async()=>{
 for(const [bookId,reference,title] of [['西游记','《西游记》第十回 附篇题名','西遊記/第010回'],['搜神记','《搜神记》卷二·另一篇','搜神記/第02卷']]){
  let calls=0;const result=await lookupOriginal({...selection,bookId,storyTitle:'未缓存篇目'},{sourceReference:reference,pages:[]},async url=>{
   calls++;assert.equal(new URL(url).searchParams.get('page'),title);
   return json({parse:{title,text:'<p>这是一段属于所选古籍和编号章节的真实原文测试内容，长度足够验证章节匹配与提取。</p>'}});
  });
  assert.equal(calls,1);assert.equal(result.source.kind,'chapter');
 }
});
test('generation persists source text and future calls reuse the story cache without external retrieval',async()=>{
 const stored=new Map();let writes=0;
 const assets={async get(key){const bytes=stored.get(key);return bytes?{async arrayBuffer(){return bytes.slice().buffer;}}:null;},async put(key,bytes){writes++;stored.set(key,bytes);}};
 const noNetwork=async()=>{throw Error('must not make external requests');};
 const first=await saveStoryOriginal(assets,selection,plan,'existing-story',noNetwork);
 assert.equal(writes,1);assert.match([...stored.keys()][0],/^reader\/existing-story\/sources\/[a-f0-9]{64}\.json$/);
 const second=await saveStoryOriginal(assets,selection,{...plan,pages:[]},'existing-story',noNetwork);
 assert.deepEqual(second.source,first.source);assert.equal(writes,1);
});
test('existing generated Cao E story gains verified original without regenerating or relying on the inaccurate item number',async()=>{
 const result=await lookupOriginal(selection,plan,async()=>{throw Error('must not call provider');});
 assert.match(result.source.text,/魏武尝过曹娥碑下/);assert.match(result.source.text,/乃觉三十里/);
 assert.equal(result.source.kind,'passage');assert.equal(result.source.title.includes('第1则'),false);
 assert.match(result.source.url,/wikisource/);assert.equal(result.message,'');
 assert.equal(verifiedPassage({...selection,bookId:'三国演义'},plan),null);
 assert.equal(verifiedPassage(selection,{...plan,sourceReference:'《世说新语·捷悟》',pages:[{caption:'杨修看见门上的活字。'}]}).text.includes('曹娥碑'),true); // chosen title still identifies this story
 assert.equal(verifiedPassage({...selection,storyTitle:'门中活字'},{sourceReference:'《世说新语·捷悟》',pages:[{caption:'杨修看见门上的活字。'}]}),null);
});
test('original chapter is retrieved as text from a matching book and traditional titles are recognized',async()=>{
 const selected={...selection,bookId:'zhuangzi',storyTitle:'齐物论节选'},p={sourceReference:'《庄子·齐物论》',pages:[]};const calls=[];
 const result=await lookupOriginal(selected,p,async(url)=>{calls.push(url);return json({parse:{title:'莊子/齊物論',text:'<div><table><tr><td>目录广告</td></tr></table><p>昔者莊周夢為胡蝶，栩栩然胡蝶也，自喻適志與！不知周也。俄然覺，則蘧蘧然周也。</p><script>untrusted()</script></div>'}});});
 assert.equal(calls.length,1);assert.equal(new URL(calls[0]).hostname,'zh.wikisource.org');
 assert.equal(new URL(calls[0]).searchParams.get('page'),'莊子/齊物論');
 assert.match(result.source.text,/庄周梦为胡蝶/);assert.doesNotMatch(result.source.text,/目录|untrusted/);assert.equal(result.source.kind,'chapter');
});
test('all existing story topics can read checked excerpts even while the remote API is unavailable',async()=>{
 const topics=[['zhuangzi','《庄子·达生》','佝偻承蜩','仲尼适楚'],['zhuangzi','《庄子·齐物论》','庄周梦蝶','昔者庄周'],['西游记','《西游记》第三十七回至第三十九回','乌鸡国辨怪','改号乌鸡国'],['儒林外史','《儒林外史》第三回','范进中举，胡屠户','原来新贵人欢喜疯了'],['红楼梦','《红楼梦》第六十六回','尤三姐与柳湘莲','是我没福消受']];
 for(const [bookId,sourceReference,storyTitle,text] of topics){
  const result=await lookupOriginal({...selection,bookId,storyTitle},{sourceReference,pages:[]},async()=>{throw Error('source service unavailable');});
  assert.ok(result.source,storyTitle);assert.ok(result.source.text.includes(text));assert.equal(result.source.kind,'passage');assert.ok(result.source.url.startsWith('https://zh.wikisource.org/'));
 }
});
test('search fallback requires the same book and a matching chapter heading',async()=>{
 const selected={...selection,bookId:'liaozhai',storyTitle:'画皮'},p={sourceReference:'《聊斋志异·画皮》',pages:[]};let n=0;
 const result=await lookupOriginal(selected,p,async()=>json(++n===1?{error:{code:'missingtitle'}}:n===2?{query:{search:[{title:'阅微草堂笔记/画皮',pageid:1},{title:'聊齋志異/卷一',pageid:2}]}}:{parse:{title:'聊齋志異/卷一',text:'<h2>別篇</h2><p>这是别篇，不能作为画皮原文显示。</p><h2>畫皮</h2><p>太原王生，早行，遇一女郎，抱襆獨奔，甚艱於步。急走趁之，乃二八姝麗。</p><h2>下一篇</h2><p>下一篇不能混入显示。</p>'}}));
 assert.equal(n,3);assert.match(result.source.text,/太原王生/);assert.doesNotMatch(result.source.text,/别篇|下一篇/);
});
test('a volume and section citation requires both matches and retains the section’s nested text',async()=>{
 const selected={...selection,bookId:'other',customBook:'宋史',storyTitle:'地方政事'},p={sourceReference:'《宋史》卷三百一十六#吳奎'};
 assert.deepEqual(sourceQuery(selected,p),{book:'宋史',chapter:'卷316',section:'吴奎'});
 const first='这一段是本篇开头，为后面的人物行动提供足够的原文背景。',last='这一段在子标题下，仍然属于当前人物的传记，不应丢失。';
 const html=`<h2>吳奎</h2><p>${first}</p><h3>附记</h3><p>${last}</p><h2>趙抃</h2><p>另一人传记的正文应当排除在已核范围之外。</p>`;
 const fetchVolume=(title,text)=>async url=>{
  const params=new URL(url).searchParams;
  if(params.get('action')==='query')return json({query:{search:[]}});
  assert.equal(params.get('page'),'宋史/卷316');return json({parse:{title,text}});
 };
 const result=await lookupOriginal(selected,p,fetchVolume('宋史/卷316',html));
 assert.equal(result.source.title,'宋史 · 卷316 · 吴奎');assert.equal(result.source.text,`${first}\n\n${last}`);
 const wrongVolume=await lookupOriginal(selected,p,fetchVolume('宋史/卷317',html));assert.equal(wrongVolume.source,null);
 const missingSection=await lookupOriginal(selected,p,fetchVolume('宋史/卷316',html.replace('吳奎','包拯')));assert.equal(missingSection.source,null);
});
test('a modern title can locate a passage using its section name and two textual clues in the selected book',async()=>{
 const selected={...selection,bookId:'other',customBook:'宋史',storyTitle:'曹彬称疾止杀'};
 const hint={sourceReference:'《宋史》曹彬称疾止杀',candidateDescription:'金陵即将攻克，主帅曹彬却忽然称病，前来问疾的诸将听到了一个意外的治病条件。'};
 const passage='城垂克，彬忽称疾不视事，诸将皆来问疾。彬命诸将立誓，诸将由此许诺。';
 const wrong='入朝时亦称疾不视事，群臣未能立即议定，因此留待次日奏报。';
 const volume=`<h2>曹彬</h2><p>${wrong}</p><p>${passage}</p><h2>潘美</h2><p>${passage}</p>`;
 const query=[];
 const pages=async(url)=>{
  const params=new URL(url).searchParams;
  if(params.get('page'))return json({error:{code:'missingtitle'}});
  if(params.get('action')==='query'){
   query.push(params.get('srsearch'));
   const scoped=params.get('srsearch').endsWith('prefix:宋史/');
   return json({query:{search:scoped?[{title:'宋史演義/012',pageid:1},{title:'宋史 (四庫全書本)/卷258',pageid:2},{title:'宋史/卷258',pageid:3}]:[]}});
  }
  assert.equal(params.get('pageid'),'3');
  return json({parse:{title:'宋史/卷258',revid:123,text:volume}});
 };
 for(const sourceReference of [hint.sourceReference,'《宋史》卷258#曹彬传']){
  const result=await lookupOriginal(selected,{...hint,sourceReference},pages);
  assert.equal(result.source?.text,passage);assert.equal(result.source.kind,'passage');assert.match(result.source.url,/oldid=123/);
 }
 assert.equal(query.filter(terms=>terms.endsWith('prefix:宋史/')).length,2);
});
test('a candidate fallback rejects missing or ambiguous evidence even inside a matching section',async()=>{
 const selected={...selection,bookId:'other',customBook:'一本古籍',storyTitle:'沈公焚券'};
 const hint={sourceReference:'《一本古籍》沈公焚券',candidateDescription:'沈公得知乡人受灾，焚券免去旧债。'};
 const event='沈公知乡人受灾，因命人当众焚券，百姓得以安居，这一段足以核对原文事件。';
 const match=async paragraphs=>lookupOriginal(selected,hint,async url=>{
  const params=new URL(url).searchParams;
  if(params.get('page'))return json({error:{code:'missingtitle'}});
  if(params.get('action')==='query')return json({query:{search:[{title:'一本古籍/卷一',pageid:1}]}});
  return json({parse:{title:'一本古籍/卷一',text:`<h2>沈公</h2>${paragraphs.map(text=>`<p>${text}</p>`).join('')}`}});
 });
 assert.equal((await match([event])).source?.text,event);
 assert.equal((await match([event.replace('焚券','发粮')])).source,null);
 assert.equal((await match([event.replace('乡人受灾','县库损毁')])).source,null);
 assert.equal((await match([event,event.replace('当众','在场')])).source,null);
});
test('unavailable or mismatched source stays explicit and never becomes invented original text',async()=>{
 const selected={...selection,bookId:'zhuangzi'},p={sourceReference:'《庄子·齐物论》',pages:[]};
 const wrong=await lookupOriginal(selected,p,async(url)=>json(new URL(url).searchParams.get('action')==='parse'?{parse:{title:'三国演义/齐物论',text:'<p>这是一段错误的书籍内容，绝对不能作为所选书籍的原文展示给读者。</p>'}}:{query:{search:[]}}));
 assert.equal(wrong.source,null);assert.match(wrong.message,/暂未找到/);
 let count=0;const limited=await lookupOriginal(selected,p,async()=>{count++;return new Response('',{status:429});});
 assert.equal(count,1);assert.equal(limited.source,null);assert.match(limited.message,/无法连接/);
 assert.deepEqual(limited.failure,{code:'SOURCE_HTTP_ERROR',status:429});
});
test('source failures distinguish network, timeout and invalid response without exposing upstream details',async()=>{
 const selected={...selection,bookId:'西游记',storyTitle:'高老庄'},p={sourceReference:'《西游记》第十八回',pages:[]};
 for(const [transport,failure] of [[async()=>{throw Error('private network detail');},{code:'SOURCE_NETWORK_ERROR'}],[async()=>{throw new DOMException('private timeout detail','TimeoutError');},{code:'SOURCE_TIMEOUT'}],[async()=>new Response('<html>private provider detail</html>'),{code:'SOURCE_INVALID_RESPONSE'}]]){
  const result=await lookupOriginal(selected,p,transport);assert.deepEqual(result.failure,failure);assert.doesNotMatch(JSON.stringify(result),/private/);
 }
});
test('custom URLs cannot turn original lookup into arbitrary server-side fetches',async()=>{
 assert.deepEqual(sourceQuery({...selection,bookId:'other',customBook:'https://127.0.0.1/private'},{sourceReference:'《世说新语·捷悟》',pages:[]}),{book:'世说新语',chapter:'捷悟'});
 const result=await lookupOriginal({...selection,bookId:'other',customBook:'https://127.0.0.1/private'},{sourceReference:'没有可确认的书籍',pages:[]},async()=>{throw Error('must not fetch');});
 assert.equal(result.source,null);
 assert.deepEqual(originalBlocks('<p>原文正文<span class="noprint">不能显示</span>&amp;字句</p>'),[{tag:'p',text:'原文正文&字句'}]);
});
