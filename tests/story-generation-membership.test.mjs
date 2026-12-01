// Drive the real generation hook with an inert hook runtime to isolate asynchronous shelf membership.
// Requests and observations are controlled; historical reads must never create shelf members.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {build} from 'esbuild';
import {summarizeShelfSession} from '../lib/reader-shelf.ts';
import {productionFixture,selection} from './fixtures/production.mjs';
const compiled=build({stdin:{contents:"export {useStoryGeneration} from './client/ui/useStoryGeneration.ts';export {readSessions} from 'react';export {setTransport} from 'membership-transport';",resolveDir:process.cwd(),loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',packages:'external',plugins:[{
 name:'inert-hooks',setup(b){
  b.onResolve({filter:/^react$/},()=>({path:'hooks',namespace:'membership'}));
  b.onResolve({filter:/^(\.\/shared|membership-transport)$/},()=>({path:'transport',namespace:'membership'}));
  b.onLoad({filter:/.*/,namespace:'membership'},({path})=>({loader:'js',contents:path==='hooks'?`
   const cells=[],states=[];let cursor=0;
   export function useState(initial){const index=cursor++;states.push(index);cells[index]=typeof initial==='function'?initial():initial;return [cells[index],next=>{cells[index]=typeof next==='function'?next(cells[index]):next;}];}
   export function useRef(value){const index=cursor++;return cells[index]={current:value};}
   export function useEffect(){}
   export const readSessions=()=>cells[states[0]];
  `:`let transport;export const setTransport=value=>transport=value;export const request=(...args)=>transport(...args);export const randomId=()=>crypto.randomUUID();`}));
 }
}]});
async function harness(t,transport,callbacks={onStory(){},onProgress(){}}){
 const result=await compiled,module={exports:{}};new Function('require','module','exports',result.outputFiles[0].text)(createRequire(import.meta.url),module,module.exports);
 const previous=globalThis.history;globalThis.history={replaceState(){}};t.after(()=>{if(previous===undefined)delete globalThis.history;else globalThis.history=previous;});
 const {setTransport,readSessions,useStoryGeneration}=module.exports;setTransport(transport);
 return {api:useStoryGeneration(0,callbacks),readSessions,setTransport};
}
const root={id:'root',selection,state:'idle',generationControl:'paused',generationMode:'background',page:0,saved:false,story:null};
const latest={...root,id:'latest',revision:{rootId:'root',parentId:'root',number:2}};

test('an initial history deep link does not invalidate the authoritative latest list',async t=>{
 let release;const pending=new Promise(resolve=>release=resolve);
 const h=await harness(t,async path=>path==='reader/library/shelf'?pending:root);
 const loading=h.api.refreshLibrary();await h.api.resume(root.id);assert.deepEqual(h.readSessions(),[]);
 release([summarizeShelfSession(latest)]);await loading;assert.deepEqual(h.readSessions(),[summarizeShelfSession(latest)]);
});

test('reading history after deleting the latest card cannot resurrect the family',async t=>{
 const h=await harness(t,async path=>path==='reader/library/shelf'?[summarizeShelfSession(latest)]:root);
 await h.api.refreshLibrary();h.api.remove(latest.id);await h.api.resume(root.id);assert.deepEqual(h.readSessions(),[]);
});

test('restoring a historical snapshot only admits members returned by the latest list',async t=>{
 const h=await harness(t,async path=>path==='reader/library/shelf'?[summarizeShelfSession(latest)]:root);
 await h.api.refreshLibrary();assert.deepEqual(h.readSessions(),[summarizeShelfSession(latest)]);
 await h.api.resume(root.id);assert.deepEqual(h.readSessions(),[summarizeShelfSession(latest)]);
});

test('a blocked address update does not reject a saved story or invite another creation',async t=>{
 const f=await productionFixture(t),requests=[];
 f.generation.suggestions=async()=>({stories:[],note:''});
 const h=await harness(t,(path,method,body)=>{
  requests.push(body.requestId);return f.json(path.slice('reader/'.length),method,body);
 });
 globalThis.history.replaceState=()=>{throw new DOMException('History navigation unavailable','SecurityError');};
 const saved=await h.api.start({selection:{...selection,storyTitle:undefined,length:'auto'},intake:true});
 assert.equal(requests.length,1);
 assert.deepEqual(h.readSessions().map(s=>s.id),[saved.id]);
 assert.deepEqual((await f.json('sessions')).map(s=>s.id),[saved.id]);
});

test('a lost creation response retries the same saved story even when address updates are blocked',async t=>{
 const f=await productionFixture(t),requests=[];
 f.generation.suggestions=async()=>({stories:[],note:''});
 const h=await harness(t,async(path,method,body)=>{
  requests.push(body.requestId);const saved=await f.json(path.slice('reader/'.length),method,body);
  if(requests.length===1)throw new TypeError('Lost response');
  return saved;
 });
 globalThis.history.replaceState=()=>{throw new DOMException('History navigation unavailable','SecurityError');};
 const input={selection:{...selection,storyTitle:undefined,length:'auto'},intake:true};
 await assert.rejects(h.api.start(input),/Lost response/);
 const saved=await h.api.start(input);
 assert.equal(requests.length,2);assert.equal(requests[0],requests[1]);
 assert.deepEqual((await f.json('sessions')).map(s=>s.id),[saved.id]);
});

test('renaming updates the shelf and active story without replaying reading progress or starting production',async t=>{
 const initial={...root,story:{id:root.id,title:'旧故事名',pages:[{image:'/kept.png'}]},page:4,saved:true};
 const renamed={...initial,story:{...initial.story,title:'新故事名'}},requests=[],stories=[],progress=[];
 const h=await harness(t,async(path,method,body)=>{
  requests.push({path,method,body});
  return path==='reader/library/shelf'?[summarizeShelfSession(initial)]:path.endsWith('/title')?renamed:initial;
 },{onStory:(...args)=>stories.push(args),onProgress:rows=>progress.push(rows)});
 await h.api.refreshLibrary();await h.api.resume(root.id);
 assert.equal(h.readSessions()[0].story.title,'旧故事名');
 requests.length=0;stories.length=0;progress.length=0;
 await h.api.renameTitle(root.id,'新故事名');
 assert.equal(h.readSessions()[0].story.title,'新故事名');
 assert.deepEqual(requests,[{path:'reader/sessions/root/title',method:'POST',body:{title:'新故事名'}}]);
 assert.deepEqual(stories,[[renamed.story]]);assert.deepEqual(progress,[]);
 assert.equal(h.readSessions()[0].page,4);assert.equal(h.readSessions()[0].saved,true);
});

test('separate successful creation actions can still create independent stories',async t=>{
 const requests=[];
 const h=await harness(t,async(_path,_method,body)=>{requests.push(body.requestId);return {...root,id:body.requestId};});
 await h.api.start({selection,intake:true});await h.api.start({selection,intake:true});
 assert.equal(new Set(requests).size,2);assert.equal(h.readSessions().length,2);
});

test('a late detail cannot reopen a story after leaving or selecting the same card again',async t=>{
 const first={...root,story:{id:root.id,title:'旧详情',pages:[{image:'/first.png'}]}};
 const next={...first,story:{...first.story,title:'新详情'}};
 let release,reads=0;
 const pending=new Promise(resolve=>release=resolve),opened=[];
 const h=await harness(t,async()=>++reads===1?pending:next,{onStory:story=>opened.push(story.title),onProgress(){}});
 const stale=h.api.resume(root.id);h.api.leave();
 await h.api.resume(root.id,0);
 release(first);await stale;
 assert.deepEqual(opened,['新详情']);
});
