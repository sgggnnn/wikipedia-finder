import test from 'node:test';
import assert from 'node:assert/strict';
import {Wiki,shortestPath,articleTitle,LimitError} from '../dist/wiki.js';
function graph(edges){return {outgoing:async n=>edges[n]??[],incoming:async n=>Object.keys(edges).filter(p=>edges[p].includes(n))};}
test('chemin orienté minimum et cas identiques',async()=>{
 const g=graph({A:['B','C'],B:['D'],C:['E'],D:['Z'],E:['F'],F:['Z'],Z:[]});
 assert.deepEqual(await shortestPath(g,'A','Z'),['A','B','D','Z']);
 assert.equal(await shortestPath(g,'Z','A'),null);
 assert.deepEqual(await shortestPath(g,'A','A'),['A']);
});
test('bidirectionnel équivalent à BFS de référence sur des graphes variés',async()=>{
 let seed=42;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};
 for(let run=0;run<120;run++){const nodes=Array.from({length:14},(_,i)=>String(i)),edges=Object.fromEntries(nodes.map(n=>[n,nodes.filter(()=>random()<.17)])),g=graph(edges);
 const queue=[['0']],seen=new Set(['0']);let reference=null;while(queue.length){const p=queue.shift(),last=p.at(-1);if(last==='13'){reference=p;break;}for(const n of edges[last])if(!seen.has(n)){seen.add(n);queue.push([...p,n]);}}
 const result=await shortestPath(g,'0','13');assert.equal(result?.length,reference?.length);if(result)for(let i=1;i<result.length;i++)assert.ok(edges[result[i-1]].includes(result[i]));
 }
});
test('liens entrants paginés, redirections et déduplication',async()=>{
 const replies=[{query:{backlinks:[{title:'Alias',redirect:true,redirlinks:[{title:'A'}]},{title:'B'}]},continue:{blcontinue:'next',continue:'-||'}},{query:{backlinks:[{title:'A'},{title:'C'}]}}];
 const urls=[];const wiki=new Wiki({fetcher:async url=>{urls.push(new URL(url));return {ok:true,json:async()=>replies.shift()};}});
 assert.deepEqual(await wiki.incoming('X'),['A','B','C']);assert.equal(urls[1].searchParams.get('blcontinue'),'next');
});
test('liens sortants paginés et pages manquantes exclues',async()=>{
 const replies=[{query:{pages:[{title:'B',ns:0},{title:'Inexistant',ns:0,missing:true}]},continue:{gplcontinue:'x',continue:'gplcontinue||'}},{query:{pages:[{title:'C',ns:0},{title:'B',ns:0}]}}];
 const wiki=new Wiki({fetcher:async()=>({ok:true,json:async()=>replies.shift()})});assert.deepEqual(await wiki.outgoing('A'),['B','C']);
});
test('limites, annulation et URL française',async()=>{
 assert.equal(articleTitle('https://fr.wikipedia.org/wiki/Jeu_vid%C3%A9o#Histoire'),'Jeu vidéo');assert.throws(()=>articleTitle('https://en.wikipedia.org/wiki/Steam'));
 await assert.rejects(new Wiki({maxRequests:0}).incoming('A'),LimitError);
 const c=new AbortController();c.abort();await assert.rejects(new Wiki({signal:c.signal}).outgoing('A'),{name:'AbortError'});
});

test('langue : URL, API et validation cohérentes',async()=>{
 const {articleUrl}=await import('../dist/wiki.js');
 assert.equal(articleTitle('https://en.wikipedia.org/wiki/Video_game','en'),'Video game');
 assert.throws(()=>articleTitle('https://fr.wikipedia.org/wiki/Paris','en'));
 assert.equal(articleUrl('Video game','en'),'https://en.wikipedia.org/wiki/Video_game');
 assert.throws(()=>new Wiki({language:'invalid.example'}));
 let host;const wiki=new Wiki({language:'ja',fetcher:async url=>{host=new URL(url).hostname;return {ok:true,json:async()=>({query:{random:[{title:'A'},{title:'B'}]}})};}});
 await wiki.random();assert.equal(host,'ja.wikipedia.org');
});

test('classement paginé : articles uniquement, tri et date du rapport',async()=>{
 const replies=[{continue:{qpoffset:500,continue:'-||'},query:{querypage:{cachedtimestamp:'2026-11-24T00:00:00Z',results:[{ns:4,title:'Projet',value:'99'},{ns:0,title:'B',value:'10'}]}}},{query:{querypage:{results:[{ns:0,title:'A',value:'20'}]}}}];
 const wiki=new Wiki({fetcher:async()=>({ok:true,json:async()=>replies.shift()})});const report=await wiki.ranking();assert.deepEqual(report.pages,[{title:'A',count:20},{title:'B',count:10}]);assert.equal(report.timestamp,'2026-11-24T00:00:00Z');
});

test('rareté : les valeurs du rapport sont des positions, pas des liens entrants',async()=>{
 let requested;const wiki=new Wiki({fetcher:async url=>{requested=new URL(url).searchParams.get('qppage');return {ok:true,json:async()=>({query:{querypage:{results:[{ns:0,title:'Orphelin',value:'42'}]}}})};}});
 const report=await wiki.ranking(()=>{},'Lonelypages');assert.equal(requested,'Lonelypages');assert.equal(report.pages[0].count,0);
});
