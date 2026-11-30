import {Wiki,shortestPath,articleUrl,LimitError,languages} from './wiki.v5.js';
const $=id=>document.getElementById(id);
const escape=text=>String(text).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let controller,operation=0;
const readPreference=key=>{try{return localStorage.getItem(key)}catch{return null}};
const savePreference=(key,value)=>{try{localStorage.setItem(key,value)}catch{}};
const filters={excludePortals:readPreference('wikitrail-exclude-portals')==='true',excludeReferences:readPreference('wikitrail-exclude-references')==='true'};
function filterSummary(){return [filters.excludePortals?'portails et palettes exclus':null,filters.excludeReferences?'notes et références exclues':null].filter(Boolean).join(' · ')||'Tous les liens internes';}
for(const [key,id] of [['excludePortals','exclude-portals'],['excludeReferences','exclude-references']]){
 $(id).checked=filters[key];$(id).onchange=()=>{stop();filters[key]=$(id).checked;savePreference('wikitrail-'+id,String(filters[key]));$('result').hidden=true;updateFilterStatus();};
}
function updateFilterStatus(){$('filter-status').textContent=filterSummary()+((filters.excludePortals||filters.excludeReferences)?' · Analyse du contenu plus lente ; classements sur échantillon.':'');}
updateFilterStatus();
let language=readPreference('wikitrail-language')||'fr';
if(!Object.hasOwn(languages,language))language='fr';
$('language').replaceChildren();
for(const [code,name] of Object.entries(languages)){const option=new Option(name+' ('+code.toUpperCase()+')',code);$('language').append(option);}
$('language').value=language;
function updateLanguage(){
  $('examples').hidden=language!=='fr';
  $('start').placeholder=language==='fr'?'Ex. : Steam':'Titre de l’article de départ';
  $('end').placeholder=language==='fr'?'Ex. : Philosophie':'Titre de l’article d’arrivée';
  $('target').placeholder=language==='fr'?'Ex. : Steam':'Titre de l’article';
  $('wikipedia-link').href='https://'+language+'.wikipedia.org';
}
$('language').onchange=()=>{stop();language=$('language').value;savePreference('wikitrail-language',language);$('result').hidden=true;for(const key of ['start','end','target']){$(key).value='';$(key).dispatchEvent(new Event('input'));}updateLanguage();};
updateLanguage();
function updateTheme(){const dark=document.documentElement.dataset.theme==='dark';$('theme-toggle').textContent=dark?'☀':'☾';$('theme-toggle').setAttribute('aria-pressed',String(dark));$('theme-toggle').setAttribute('aria-label',dark?'Activer le mode clair':'Activer le mode sombre');$('theme-toggle').title=dark?'Mode clair':'Mode sombre';}
$('theme-toggle').onclick=()=>{document.documentElement.dataset.theme=document.documentElement.dataset.theme==='dark'?'light':'dark';savePreference('wikitrail-theme',document.documentElement.dataset.theme);updateTheme();};
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',e=>{if(!readPreference('wikitrail-theme')){document.documentElement.dataset.theme=e.matches?'dark':'light';updateTheme();}});
updateTheme();
function stop(){operation++;controller?.abort();controller=null;for(const id of ['path-submit','links-submit','random'])$(id).disabled=false;}
function tab(name){stop();$('result').hidden=true;for(const n of ['path','links','ranking']){const active=n===name;$(n+'-tab').classList.toggle('active',active);$(n+'-tab').setAttribute('aria-selected',active);$(n+'-tab').tabIndex=active?0:-1;$(n+'-panel').hidden=!active;}}
for(const n of ['path','links','ranking']){$(n+'-tab').onclick=()=>tab(n);$(n+'-tab').onkeydown=e=>{if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();const names=['path','links','ranking'];const other=e.key==='Home'?names[0]:e.key==='End'?names[2]:names[(names.indexOf(n)+(e.key==='ArrowLeft'?2:1))%3];tab(other);$(other+'-tab').focus();}};}
$('swap').onclick=()=>{const a=$('start').value;$('start').value=$('end').value;$('end').value=a;};
function link(title){return `<a href="${escape(articleUrl(title,language))}" target="_blank" rel="noopener">${escape(title)}</a>`;}
function begin(message){stop();const id=operation;controller=new AbortController();$('result').hidden=false;$('result').className='result';$('result').innerHTML=`<h2><span class="loading"></span>${escape(message)}</h2><p class="active-filters">${escape(filterSummary())}</p><p id="progress">Connexion à Wikipédia…</p><button class="cancel" id="cancel">Annuler</button>`;$('cancel').onclick=()=>{stop();$('result').innerHTML='<h2>Recherche annulée</h2><p>Vous pouvez lancer une nouvelle recherche.</p>';};$('path-submit').disabled=true;$('links-submit').disabled=true;$('random').disabled=true;return {id,wiki:new Wiki({language,filters:{...filters},signal:controller.signal,progress:({requests})=>{if(id===operation&&$('progress'))$('progress').textContent=`${requests} requêtes à Wikipédia · Recherche en cours…`;}})};}
function fail(error,id){if(id!==operation)return;const partial=$('partial-count')?.textContent;const cancelled=error.name==='AbortError';$('result').classList.add('error');$('result').innerHTML=`<h2>${cancelled?'Recherche annulée':error instanceof LimitError?'Calcul interrompu':'La recherche n’a pas abouti'}</h2><p>${escape(error.name==='TimeoutError'?'Wikipédia met trop de temps à répondre. Réessayez.':error.message||'Vérifiez votre connexion puis réessayez.')}</p>${partial?`<p>Au moins ${escape(partial)} articles avaient été trouvés. Ce total est incomplet.</p>`:''}`;}
function finish(id){if(id===operation){controller=null;for(const key of ['path-submit','links-submit','random'])$(key).disabled=false;}}
$('path-form').onsubmit=async e=>{e.preventDefault();const {id,wiki}=begin('On explore les connexions…');try{const start=await wiki.resolve($('start').value),end=await wiki.resolve($('end').value);if(id!==operation)return;$('start').value=start;$('end').value=end;const path=await shortestPath(wiki,start,end,({visited,side})=>{if(id===operation&&$('progress'))$('progress').textContent=`${visited.toLocaleString('fr-FR')} articles découverts · Exploration côté ${side} · ${wiki.requests} requêtes`;});if(id!==operation)return;$('result').innerHTML=path?`<h2><span class="metric">${path.length-1}</span> ${path.length===2?'clic suffit.':'clics au minimum.'}</h2><p>De ${escape(start)} à ${escape(end)} · ${wiki.requests} requêtes · ${escape(filterSummary())} · minimum calculé avec ces règles.</p><ol class="route">${path.map(p=>`<li>${link(p)}</li>`).join('')}</ol><p>Ouvrez chaque article pour parcourir le trajet. Les redirections automatiques ne comptent pas comme un clic.</p>`:'<h2>Aucun chemin trouvé</h2><p>L’exploration complète de la composante accessible n’a trouvé aucun trajet avec ces règles.</p>';}catch(error){fail(error,id);}finally{finish(id);}};
$('links-form').onsubmit=async e=>{e.preventDefault();const {id,wiki}=begin('On remonte les liens…');try{const title=await wiki.resolve($('target').value);if(id!==operation)return;$('target').value=title;$('progress').insertAdjacentHTML('afterend','<p>Articles trouvés : <strong id="partial-count">0</strong> (comptage en cours)</p>');const pages=await wiki.incoming(title,rows=>{if(id===operation&&$('partial-count'))$('partial-count').textContent=rows.length.toLocaleString('fr-FR');});if(id!==operation)return;pages.sort((a,b)=>a.localeCompare(b,'fr'));$('result').innerHTML=`<h2><span class="metric">${pages.length.toLocaleString('fr-FR')}</span> articles liés</h2><p>Ces articles contiennent un lien vers ${link(title)}, directement ou via une redirection. Chaque article est compté une seule fois. ${escape(filterSummary())}.</p><div class="backlinks" id="backlinks"></div><button class="more" id="more">Afficher plus</button>`;let shown=0;function more(){const next=pages.slice(shown,shown+60);$('backlinks').insertAdjacentHTML('beforeend',next.map(link).join(''));shown+=next.length;$('more').hidden=shown>=pages.length;$('more').textContent=`Afficher plus (${shown} / ${pages.length})`;}$('more').onclick=more;more();}catch(error){fail(error,id);}finally{finish(id);}};
$('random').onclick=async()=>{const id=operation;const selectedLanguage=language;const button=$('random');button.disabled=true;try{const pages=await new Wiki({language,maxRequests:2}).random();if(id!==operation||language!==selectedLanguage)return;$('start').value=pages[0];$('end').value=pages[1];}catch(error){if(id!==operation)return;$('result').hidden=false;$('result').className='result error';$('result').textContent=error.message;}finally{button.disabled=false;}};
document.querySelectorAll('[data-start]').forEach(b=>b.onclick=()=>{$('start').value=b.dataset.start;$('end').value=b.dataset.end;$('start').focus();});
for(const name of ['start','end','target']){
  const input=$(name),list=$(name+'-suggestions');let timer,abort,sequence=0;
  function close(){list.hidden=true;input.setAttribute('aria-expanded','false');}
  input.setAttribute('aria-expanded','false');
  input.oninput=()=>{clearTimeout(timer);abort?.abort();const seq=++sequence;close();if(input.value.trim().length<2)return;timer=setTimeout(async()=>{abort=new AbortController();try{const titles=await new Wiki({language,signal:abort.signal,maxRequests:2}).suggest(input.value);if(seq!==sequence||document.activeElement!==input)return;list.innerHTML='';titles.forEach(title=>{const b=document.createElement('button');b.type='button';b.textContent=title;b.setAttribute('role','option');b.onmousedown=e=>e.preventDefault();b.onclick=()=>{sequence++;input.value=title;close();input.focus();};b.onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();(b.nextElementSibling||list.firstElementChild).focus();}if(e.key==='ArrowUp'){e.preventDefault();(b.previousElementSibling||list.lastElementChild).focus();}if(e.key==='Escape'){close();input.focus();}};list.append(b);});list.hidden=titles.length===0;input.setAttribute('aria-expanded',String(!list.hidden));}catch{close();}},300);};
  input.onkeydown=e=>{if(e.key==='Escape'||e.key==='Enter'){clearTimeout(timer);sequence++;abort?.abort();close();}if(e.key==='ArrowDown'&&!list.hidden){e.preventDefault();list.firstElementChild?.focus();}};
  input.parentElement.addEventListener('focusout',e=>{if(!input.parentElement.contains(e.relatedTarget))close();});
}

$('load-ranking').onclick=async()=>{
 const mode=$('ranking-kind').value;const rare=mode==='Lonelypages';const {id,wiki}=begin(rare?'Recherche des articles les plus rares…':'Chargement du classement…');
 try{const report=await wiki.ranking(count=>{if(id===operation&&$('progress'))$('progress').textContent=count.toLocaleString('fr-FR')+' articles récupérés…';},mode);if(id!==operation)return;
 $('result').innerHTML='<h2>Classement des liens entrants</h2><p id="ranking-info"></p><label for="ranking-sort">ORDRE DU CLASSEMENT</label><select id="ranking-sort"><option value="desc">Du plus cité au moins cité</option><option value="asc">Du moins cité au plus cité (dans ce rapport)</option></select><p class="hint">Le tri inverse concerne uniquement les articles de ce rapport limité : ce n’est pas la liste des articles les moins cités de tout Wikipédia.</p><div class="table-scroll"><table class="ranking-table"><thead><tr><th scope="col">Rang</th><th scope="col">Article</th><th scope="col">Liens entrants</th></tr></thead><tbody id="ranking-rows"></tbody></table></div><button id="ranking-more" class="more">Afficher plus</button>';
 $('ranking-info').textContent=report.pages.length.toLocaleString('fr-FR')+' articles dans le rapport de Wikipédia ('+languages[language]+').'+(report.timestamp?' Rapport du '+new Date(report.timestamp).toLocaleDateString('fr-FR')+'.':'');
 if(rare&&!report.filtered){$('result').querySelector('h2').textContent='Les plus rares — articles orphelins';$('result').querySelector('.hint').textContent='Tous ces articles sont ex æquo : aucun lien entrant selon le rapport Lonelypages, à la date indiquée. Liste limitée à 5 000 résultats, triée alphabétiquement. Les liens peuvent avoir changé depuis le rapport.';$('ranking-sort').hidden=true;$('result').querySelector('label').hidden=true;}
 if(report.filtered){
  $('result').querySelector('h2').textContent=rare?'Plus rares — échantillon filtré':'Liens confirmés — échantillon filtré';
  $('ranking-info').textContent=report.pages.length+' articles vérifiés dans la sélection du rapport ('+languages[language]+'). '+filterSummary()+'.';
  $('result').querySelector('.hint').textContent='Échantillon de 8 articles du rapport initial, avec au plus 20 pages sources vérifiées par article. Les nombres sont des minimums confirmés dans cet échantillon, pas des totaux Wikipédia. Zéro signifie aucun lien retenu parmi les pages inspectées ; cela ne prouve pas que l’article est orphelin.';
  $('result').querySelector('thead th:last-child').textContent='Confirmés / sources inspectées';
  $('ranking-sort').options[0].textContent='Plus de liens confirmés dans l’échantillon';$('ranking-sort').options[1].textContent='Moins de liens confirmés dans l’échantillon';
  if(rare)$('ranking-sort').value='asc';
  report.pages.sort((a,b)=>b.count-a.count||a.title.localeCompare(b.title));
 }
 let shown=0;const ranks=new Map(report.pages.map((p,i)=>[p.title,i+1]));
 function render(reset=false){if(reset){shown=0;$('ranking-rows').replaceChildren();}const sorted=$('ranking-sort').value==='asc'?[...report.pages].reverse():report.pages;const batch=sorted.slice(shown,shown+50);$('ranking-rows').insertAdjacentHTML('beforeend',batch.map(p=>'<tr><td>'+(rare&&!report.filtered?'Ex æquo':report.filtered?sorted.findIndex(row=>row.count===p.count)+1:ranks.get(p.title))+'</td><td>'+link(p.title)+'</td><td>'+p.count.toLocaleString('fr-FR')+(report.filtered?' / '+p.inspected+(p.complete?' (complet)':' (partiel)'):'')+'</td></tr>').join(''));shown+=batch.length;$('ranking-more').hidden=shown>=sorted.length;$('ranking-more').textContent='Afficher plus ('+shown+' / '+sorted.length+')';}
 $('ranking-sort').onchange=()=>render(true);$('ranking-more').onclick=()=>render();render();
 }catch(error){fail(error,id);}finally{finish(id);}
};

$('ranking-kind').onchange=()=>$('load-ranking').click();
