export const languages={fr:'Français',en:'English',de:'Deutsch',es:'Español',it:'Italiano',pt:'Português',nl:'Nederlands',pl:'Polski',ru:'Русский',uk:'Українська',ar:'العربية',zh:'中文',ja:'日本語',ko:'한국어',tr:'Türkçe',sv:'Svenska',no:'Norsk',da:'Dansk',fi:'Suomi',cs:'Čeština',el:'Ελληνικά',he:'עברית',hi:'हिन्दी',id:'Bahasa Indonesia',ro:'Română',hu:'Magyar',vi:'Tiếng Việt'};
export function validateLanguage(language){if(!Object.hasOwn(languages,language))throw new Error('Langue Wikipédia non prise en charge.');return language;}
export class LimitError extends Error {}
export function articleTitle(value,language='fr'){
  validateLanguage(language);
  const text=value.trim();
  if(/^https?:\/\//i.test(text)){
    const url=new URL(text);
    if(url.hostname!==language+'.wikipedia.org'||!url.pathname.startsWith('/wiki/'))throw new Error('Collez une URL d’article dans la langue Wikipédia sélectionnée.');
    return decodeURIComponent(url.pathname.slice(6)).replaceAll('_',' ');
  }
  return text.replaceAll('_',' ').split('#')[0];
}
export const articleUrl=(title,language='fr')=>'https://'+validateLanguage(language)+'.wikipedia.org/wiki/'+encodeURIComponent(title.replaceAll(' ','_'));
// Keep filtering in a detached document; Wikipedia HTML is never injected into the UI.
export function contentLinkTitles(html,language,filters,parseDocument=html=>new DOMParser().parseFromString(html,'text/html')){
  const doc=parseDocument(html);
  doc.querySelectorAll('script,style,.mw-editsection').forEach(node=>node.remove());
  if(filters.excludePortals)doc.querySelectorAll('.bandeau-portail,#bandeau-portail,.portal,.portalbox,.portal-bar,.portal-bar-container,.navbox,.vertical-navbox,.navbox-styles,.navigation-box,.bandeau-section.portail,.sistersitebox').forEach(node=>node.remove());
  if(filters.excludeReferences){
    doc.querySelectorAll('.reference,.references,.reflist,.mw-references-wrap,.references-small,[typeof~="mw:Extension/references"],[typeof~="mw:Extension/ref"]').forEach(node=>node.remove());
    const names=new Set(['notes','references','notesetreferences','referencesetnotes','sources','bibliographie','bibliography','citations','footnotes','einzelnachweise','anmerkungen','literatur','referencias','notas','bibliografia','riferimenti','note','bronnen','noten','przypisy','zrodla','kaynakca','kallor','referanser','lahteet','المراجع','مراجع','脚注','出典','参考文献','参考资料','参考資料','각주','संदर्भ','примечания','источники','посилання','примітки']);
    const normalize=text=>text.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    for(const heading of [...doc.querySelectorAll('h2,h3,h4,h5,h6')]){
      if(!heading.parentNode)continue;
      const candidates=[heading.id,heading.textContent,...[...heading.querySelectorAll('[id]')].map(n=>n.id)];
      if(!candidates.some(text=>names.has(normalize(text))))continue;
      const level=Number(heading.tagName.slice(1));
      const start=heading.parentElement?.classList.contains('mw-heading')?heading.parentElement:heading;
      let next=start.nextElementSibling;
      while(next){const h=next.matches('h2,h3,h4,h5,h6')?next:next.classList.contains('mw-heading')?next.querySelector('h2,h3,h4,h5,h6'):null;if(h&&Number(h.tagName.slice(1))<=level)break;const remove=next;next=next.nextElementSibling;remove.remove();}
      start.remove();
    }
  }
  const titles=new Set();
  for(const a of doc.querySelectorAll('a[href]')){
    const href=a.getAttribute('href');if(!href||href.startsWith('#')||a.classList.contains('new')||a.classList.contains('extiw'))continue;
    try{const url=new URL(href,'https://'+language+'.wikipedia.org');if(url.hostname!==language+'.wikipedia.org'||!url.pathname.startsWith('/wiki/'))continue;const title=decodeURIComponent(url.pathname.slice(6)).replaceAll('_',' ');if(title)titles.add(title);}catch{}
  }
  return [...titles];
}
export class Wiki {
  constructor({language='fr',filters={},parseDocument,signal,progress=()=>{},maxRequests=600,maxMs=180000,fetcher=(...args)=>fetch(...args)}={}){validateLanguage(language);Object.assign(this,{language,filters,parseDocument,signal,progress,maxRequests,maxMs,fetcher});this.contentCache=new Map();this.aliasCache=new Map();this.linkCache=new Map();this.requests=0;this.started=Date.now();}
  get filtered(){return Boolean(this.filters.excludePortals||this.filters.excludeReferences);}
  async api(params){
    this.signal?.throwIfAborted();
    if(this.requests>=this.maxRequests||Date.now()-this.started>this.maxMs)throw new LimitError('Limite de calcul atteinte. Aucun minimum n’a pu être établi. Essayez des articles plus proches.');
    this.requests++;this.progress({requests:this.requests});
    const timeout=AbortSignal.timeout(20000);
    const signal=this.signal?AbortSignal.any([this.signal,timeout]):timeout;
    const response=await this.fetcher('https://'+this.language+'.wikipedia.org/w/api.php?'+new URLSearchParams({action:'query',format:'json',formatversion:'2',origin:'*',maxlag:'5',...params}),{signal});
    if(!response.ok)throw new Error('Wikipédia est temporairement indisponible. Réessayez dans un instant.');
    const data=await response.json();
    if(data.error)throw new Error(data.error.code==='maxlag'?'Wikipédia est occupé. Réessayez dans un instant.':data.error.info);
    return data;
  }
  async resolve(value){
    const title=articleTitle(value,this.language);if(!title)throw new Error('Saisissez un article.');
    const data=await this.api({titles:title,redirects:'1',prop:'info'});const page=data.query?.pages?.[0];
    if(!page||page.missing||page.invalid||page.ns!==0)throw new Error(`« ${title} » n’est pas un article existant. Choisissez une suggestion.`);
    return page.title;
  }
  async suggest(value){const title=articleTitle(value,this.language);if(title.length<2)return [];const d=await this.api({list:'prefixsearch',pssearch:title,psnamespace:'0',pslimit:'6'});return d.query.prefixsearch.map(p=>p.title);}
  async ranking(onBatch=()=>{},mode='Mostlinked'){
    if(!['Mostlinked','Lonelypages'].includes(mode))throw new Error('Classement inconnu.');
    const pages=new Map();let continuation={},timestamp=null;
    do{const data=await this.api({list:'querypage',qppage:mode,qplimit:'500',...continuation});
      const report=data.query?.querypage;if(!report)throw new Error('Le classement est indisponible pour cette édition.');
      timestamp=report.cachedtimestamp||timestamp;
      for(const page of report.results||[])if(page.ns===0)pages.set(page.title,{title:page.title,count:mode==='Lonelypages'?0:Number(page.value)});
      onBatch(pages.size);continuation=data.continue;
    }while(continuation);
    let rows=[...pages.values()].sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title));
    if(this.filtered){
      // A global content-only ranking requires an offline index. Inspect a clearly
      // labelled bounded sample rather than reusing the unfiltered global counts.
      const candidates=rows.slice(0,8),verified=[];
      for(const page of candidates){const sample=await this.filteredIncoming(page.title,()=>{},20);verified.push({title:page.title,count:sample.pages.length,inspected:sample.inspected,complete:sample.complete});onBatch(verified.length);}
      rows=verified.sort((a,b)=>mode==='Lonelypages'?a.count-b.count:b.count-a.count);
      return {pages:rows,timestamp,filtered:true,sample:true};
    }
    return {pages:rows,timestamp};
  }
  async random(){const d=await this.api({list:'random',rnnamespace:'0',rnfilterredir:'nonredirects',rnlimit:'2'});return d.query.random.map(p=>p.title);}
  async outgoing(title){
    if(this.filtered){
      if(this.linkCache.has(title))return this.linkCache.get(title);
      const raw=await this.contentTitles(title);
      const links=new Set();
      for(let i=0;i<raw.length;i+=50){const data=await this.api({titles:raw.slice(i,i+50).join('|'),redirects:'1',prop:'info'});for(const page of data.query?.pages??[])if(page.ns===0&&!page.missing&&!page.invalid)links.add(page.title);}
      const result=[...links];this.linkCache.set(title,result);return result;
    }
    const links=new Set();let continuation={};
    do{const d=await this.api({generator:'links',titles:title,gplnamespace:'0',gpllimit:'500',redirects:'1',prop:'info',...continuation});
      for(const p of d.query?.pages??[])if(!p.missing&&!p.invalid&&p.ns===0)links.add(p.title);
      continuation=d.continue;
    }while(continuation);
    return [...links];
  }
  async contentTitles(title){
    if(this.contentCache.has(title))return this.contentCache.get(title);
    const parsed=await this.api({action:'parse',page:title,prop:'text',redirects:'1',disableeditsection:'1'});
    const titles=contentLinkTitles(parsed.parse.text,this.language,this.filters,this.parseDocument);
    this.contentCache.set(title,titles);return titles;
  }
  async aliases(title){
    if(this.aliasCache.has(title))return this.aliasCache.get(title);
    const titles=new Set([title]);let continuation={};
    do{const data=await this.api({titles:title,prop:'redirects',rdnamespace:'0',rdlimit:'500',...continuation});for(const page of data.query?.pages??[])for(const redirect of page.redirects??[])titles.add(redirect.title);continuation=data.continue;}while(continuation);
    this.aliasCache.set(title,titles);return titles;
  }
  async incoming(title,onBatch=()=>{}){
    if(this.filtered)return (await this.filteredIncoming(title,onBatch)).pages;
    return this.rawIncoming(title,onBatch);
  }
  async filteredIncoming(title,onBatch=()=>{},limit=Infinity){
    const result=[],seen=new Set(),aliases=await this.aliases(title);let continuation={},inspected=0;
    do{const data=await this.api({list:'backlinks',bltitle:title,blnamespace:'0',blfilterredir:'nonredirects',blredirect:'1',bllimit:'50',...continuation});
      const candidates=[];for(const page of data.query?.backlinks??[]){if(!page.redirect)candidates.push(page.title);for(const item of page.redirlinks??[])if(!item.redirect)candidates.push(item.title);}
      for(const candidate of candidates){
        if(seen.has(candidate))continue;
        if(inspected>=limit)return {pages:result,complete:false,inspected};
        seen.add(candidate);inspected++;
        if((await this.contentTitles(candidate)).some(link=>aliases.has(link)))result.push(candidate);
        onBatch([...result]);this.progress({requests:this.requests,inspected});
      }
      continuation=data.continue;
    }while(continuation);
    return {pages:result,complete:true,inspected};
  }
  async rawIncoming(title,onBatch=()=>{}){
    const links=new Set();let continuation={};
    do{const d=await this.api({list:'backlinks',bltitle:title,blnamespace:'0',blfilterredir:'nonredirects',blredirect:'1',bllimit:'500',...continuation});
      for(const p of d.query?.backlinks??[]){if(!p.redirect)links.add(p.title);for(const q of p.redirlinks??[])if(!q.redirect)links.add(q.title);}
      onBatch([...links]);continuation=d.continue;
    }while(continuation);
    return [...links];
  }
}
// Directed bidirectional BFS. Each expansion finishes a whole distance layer.
// With complete layers on both sides, the first meeting has minimum distance.
export async function shortestPath(wiki,start,end,onProgress=()=>{}){
  if(start===end)return [start];
  const forward=new Map([[start,null]]),backward=new Map([[end,null]]);
  let left=[start],right=[end],depth=0;
  function join(meeting){const path=[];for(let n=meeting;n!==null;n=forward.get(n))path.unshift(n);for(let n=backward.get(meeting);n!==null;n=backward.get(n))path.push(n);return path;}
  while(left.length&&right.length){
    const fromStart=left.length<=right.length,frontier=fromStart?left:right;
    const own=fromStart?forward:backward,other=fromStart?backward:forward,next=[];
    for(const page of frontier){
      const neighbors=fromStart?await wiki.outgoing(page):await wiki.incoming(page);
      for(const neighbor of neighbors){
        if(own.has(neighbor))continue;
        own.set(neighbor,page);next.push(neighbor);
        if(other.has(neighbor))return join(neighbor);
      }
      onProgress({visited:forward.size+backward.size,depth,side:fromStart?'départ':'arrivée'});
      if(forward.size+backward.size>100000)throw new LimitError('Limite de mémoire atteinte. Aucun minimum n’a pu être établi.');
    }
    if(fromStart)left=next;else right=next;depth++;
  }
  return null;
}
