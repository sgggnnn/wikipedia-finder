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
export class Wiki {
  constructor({language='fr',signal,progress=()=>{},maxRequests=600,maxMs=180000,fetcher=(...args)=>fetch(...args)}={}){validateLanguage(language);Object.assign(this,{language,signal,progress,maxRequests,maxMs,fetcher});this.requests=0;this.started=Date.now();}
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
    return {pages:[...pages.values()].sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title)),timestamp};
  }
  async random(){const d=await this.api({list:'random',rnnamespace:'0',rnfilterredir:'nonredirects',rnlimit:'2'});return d.query.random.map(p=>p.title);}
  async outgoing(title){
    const links=new Set();let continuation={};
    do{const d=await this.api({generator:'links',titles:title,gplnamespace:'0',gpllimit:'500',redirects:'1',prop:'info',...continuation});
      for(const p of d.query?.pages??[])if(!p.missing&&!p.invalid&&p.ns===0)links.add(p.title);
      continuation=d.continue;
    }while(continuation);
    return [...links];
  }
  async incoming(title,onBatch=()=>{}){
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
