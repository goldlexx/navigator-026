/* Stateless, deterministic category autocomplete, usable in browser and Node. */
(function(root,factory){if(typeof module==='object')module.exports=factory();else root.NavigatorSearch=factory()})(typeof globalThis!=='undefined'?globalThis:this,function(){
const STOP=new Set('для в на из к под по от с со и у о за'.split(' '));
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[^а-яa-z0-9]+/g,' ').trim();
const tokens=s=>norm(s).split(' ').filter(x=>x&&!STOP.has(x));
const normDimToken=t=>t.replace(/^м(\d)/,'m$1').replace(/(\d)х(\d)/g,'$1x$2');
const inflect=s=>s.length>=5?s.replace(/(?:иями|ами|ями|ого|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ов|ев|ам|ям|ах|ях|ом|ем|ой|ей|ы|и|а|я|у|ю|ь)$/,''):s;
const layout=s=>s.replace(/[a-z\[\];',.]/g,c=>('фисвуапршолдьтщзйкыегмцчняхъжэбю'['abcdefghijklmnopqrstuvwxyz[];\',.'.indexOf(c)]||c));
function dist(a,b){let d=Array.from({length:a.length+1},(_,i)=>[i]);for(let j=0;j<=b.length;j++)d[0][j]=j;for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+(a[i-1]!==b[j-1]));if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1)}return d[a.length][b.length]}
function word(q,t,fuzzy){
 if(q===t)return 12;
 if(t.startsWith(q))return 9+Math.min(2,q.length/t.length*2);
 if(q.length>=5&&inflect(q)===inflect(t))return 10;
 if(q.length>=4&&inflect(t).startsWith(inflect(q))&&inflect(q).length>=4)return 7;
 if(fuzzy&&q.length>=4&&Math.abs(q.length-t.length)<=3){let d=Math.min(dist(q,t),dist(q,t.slice(0,q.length)));if(d===1)return 4;if(q.length>=8&&d===2)return 2;}
 return 0
}
function match(q,phrase,fuzzy){
 if(q.length>phrase.length)return 0;
 let used=new Set(),sum=0;for(let i=0;i<q.length;i++){let b=0,bj=-1;for(let j=0;j<phrase.length;j++){if(used.has(j))continue;let w=word(q[i],phrase[j],fuzzy);if(w>0)w+=j===i?0.35:0;if(w>b){b=w;bj=j}}if(bj<0)return 0;used.add(bj);sum+=b}
 return sum/q.length+(q.length===phrase.length?2:0)+(phrase.join(' ').startsWith(q.join(' '))?0.8:0);
}
// Specific buyer expressions verified against the store taxonomy.
const buyerClarifications = {
 'гипсокартонный лист':['1b2f74eab6a23f'], 'доска обрезная':['bbbe9d4b9fc49b'],
 'ручная ножовка':['subgroup-4-410'], 'порожек для пола':['subgroup-5-528'],
 'мозаика для ванной':['94a6bcfd882959'], 'напольный кафель':['7975fc83d45d57'],
 'керамическая плитка':['0de18d7511dc57','7975fc83d45d57'],
 'насос для воды':['subgroup-9-925','d5fdf6e6290c36'],
 'циркуляционный насос для воды':['d5fdf6e6290c36'],
 'триммер для травы':['1ae4acb274369d'], 'лопата садовая':['df119837a9564c'],
 'цветочные горшки':['d0f8fda3c0ac39'], 'цепь оцинкованная':['a2c5bd06d89ecd'],
 'эмаль для радиаторов':['e7d972330cdb50'], 'колер для краски':['1af39446dbc948'],
 'потолочный карниз':['49f62f255c8be6'], 'гардеробная система':['subgroup-14-1415'],
 'стеллаж для хранения':['e41039518123ff'], 'коробки для вещей':['a5cd87f1fe0ea9'],
 'полочка для вещей':['9c7871e2a54c01'], 'фартук для кухни':['24176aff43f248'],
 'жидкие гвозди':['5701f17a83d20c','subgroup-11-1135'],
 'клей монтажный':['5701f17a83d20c','subgroup-11-1135'],
 'монтажный клей':['5701f17a83d20c','subgroup-11-1135'],
 'стрейч':['subgroup-11-1135','subgroup-1-105'],
 'стретч':['subgroup-11-1135','subgroup-1-105'],
 'стрейч пленка':['subgroup-11-1135','subgroup-1-105'],
 'стретч пленка':['subgroup-11-1135','subgroup-1-105'],
 'эппс':['c0e2b4ef7e5d3a'],
 'фум':['b51384bba7279c'],
 'фум лента':['b51384bba7279c'],
 'ротбанд':['cd7128a092c8f2'],
 'бетоноконтакт':['subgroup-1-110'],
 'бетонконтакт':['subgroup-1-110'],
 'циркулярка':['8db2b1f95657ec','subgroup-4-425'],
 'перф':['99feadb807ed98'],
 'spc':['3c76dc1341e353'],
 'подрозетник':['783b31405fd348'],
 'ввг':['subgroup-3-310'],
 'пвс':['subgroup-3-310']
};
const kkey=(a,f)=>'K:'+a+':'+f, pkey=z=>'P:'+z;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const expoSort=(a,b)=>({aisle:0,periphery:1,area:2}[a.kind]-{aisle:0,periphery:1,area:2}[b.kind])||String(a.aisle??a.zone).localeCompare(String(b.aisle??b.zone),undefined,{numeric:true})||(a.floor??0)-(b.floor??0);
// Address recommendation is independent of text ranking. Warehouse/stock evidence
// never creates a customer location. Unknown quantity is not zero.
function chooseNavigation(ordinary,periphery,expo,theoretical,shelf={},warehouse={}){
 const special=l=>['PM','SZ','CC'].includes(l.aisle);
 const asK=l=>({kind:'K',key:kkey(l.aisle,l.floor)});
 const regular=ordinary.filter(l=>!special(l)).map(asK).concat(periphery.map(l=>({kind:'P',key:pkey(l.zone)})),ordinary.filter(special).map(asK));
 const withPositive=regular.find(l=>shelf[l.key]?.hasPositive===true);
 if(withPositive)return {...withPositive,reason:'positive_shelf_quantity'};
 const unknown=regular.find(l=>shelf[l.key]?.allKnown!==true);
 if(finite(theoretical)&&theoretical>0&&unknown)return {...unknown,reason:'positive_theoretical_stock'};
 if(expo.length)return {kind:'expo',key:expo[0].key,reason:'expo_without_positive_retail_evidence'};
 if(regular.length)return {...regular[0],reason:'retail_address_only'};
 return {kind:'none',key:null,reason:'no_customer_address'};
}
function chooseGroupNavigation(navs){
 const types={},keys={};
 for(const n of navs)if(n.kind!=='none'){types[n.kind]=(types[n.kind]||0)+1;keys[n.kind]??={};keys[n.kind][n.key]=(keys[n.kind][n.key]||0)+1}
 if(!Object.keys(types).length)return {kind:'none',key:null,reason:'no_customer_address',preferredCounts:{}};
 const priority={K:3,P:2,expo:1};
 const kind=Object.keys(types).sort((a,b)=>types[b]-types[a]||priority[b]-priority[a])[0];
 const key=Object.keys(keys[kind]).sort((a,b)=>keys[kind][b]-keys[kind][a]||(a<b?-1:a>b?1:0))[0];
 return {kind,key,reason:'group_preferred_count',preferredCounts:types};
}
function create(categories,exact={},skuSubgroups={},mapIndex={},periphery=null,exposition=null,buyerLexicon=null){
 // P is an independent layer. It must not affect ranking, primary K or exact K addresses.
 if(periphery)categories=categories.map(c=>({...c,...(periphery.byGroup?.[c.id]||(c.peripheryLocations?{}:{peripheryLocated:0,locatedAny:c.located,peripheryLocations:[]}))}));
 if(exposition)categories=categories.map(c=>({...c,...exposition.byGroup?.[c.id]}));
 const skuP=sku=>periphery?.bySku?.[sku]||[], skuExpo=sku=>exposition?.bySku?.[sku]||[];
 const skuStock=sku=>finite(exposition?.stockBySku?.[sku])?exposition.stockBySku[sku]:null;
 const skuWarehouse=sku=>Object.fromEntries(['RM','EM'].filter(k=>finite(exposition?.warehouseStockBySku?.[sku]?.[k])&&exposition.warehouseStockBySku[sku][k]>=0).map(k=>[k,exposition.warehouseStockBySku[sku][k]]));
 const nav=(sku,e)=>exposition?.navigation?.[sku]||chooseNavigation(e[2].map(a=>({aisle:a[0],floor:a[1]})),skuP(sku),skuExpo(sku),skuStock(sku),exposition?.shelfBySku?.[sku]||{},skuWarehouse(sku));
 const zoneMeta=(dept,aisle)=>{const l=mapIndex.locations?.[dept+':'+aisle];return l?.customerType?{customerType:l.customerType,access:l.access,label:l.label,guide:l.guide,precision:l.precision,...(l.temporary?{temporary:true}:{})}:{}};
 const product=(sku,e)=>({sku,name:e[0],dept:e[1],locations:e[2].map(a=>({aisle:a[0],floor:a[1],...zoneMeta(e[1],a[0])})),...(periphery?{peripheryLocations:skuP(sku)}:{}),...(exposition?{expoLocations:skuExpo(sku).map(l=>l.kind==='aisle'?{...l,...(mapIndex.locations?.[e[1]+':'+l.aisle]?.customerType?{...zoneMeta(e[1],l.aisle),access:'sample_only'}:{})}:l),theoreticalStock:skuStock(sku),warehouseStock:skuWarehouse(sku),navigation:nav(sku,e)}:{})});
 function aggregateExpo(rows){
   if(!exposition)return {};
   let counts=new Map(),expoLocated=0,locatedAnyWithExpo=0,navs=[];
   for(const r of rows){
     const entries=skuExpo(r.sku);if(entries.length)expoLocated++;
     if(entries.length||skuP(r.sku).length||r.e[2].length)locatedAnyWithExpo++;
     for(const z of entries){if(!counts.has(z.key)){const {addresses,...meta}=z;counts.set(z.key,{...meta,count:0})}counts.get(z.key).count++}
     navs.push(nav(r.sku,r.e));
   }
   return {expoLocated,locatedAnyWithExpo,expoLocations:[...counts.values()].sort((a,b)=>b.count-a.count||expoSort(a,b)),navigation:exposition.navigation||expoLocated||rows.some(r=>r.e[2].some(([a])=>typeof a==='string'&&!(r.e[1]===5&&a==='C')))?chooseGroupNavigation(navs):null};
 }
 function aggregateP(rows){
   if(!periphery)return {};
   let counts=new Map(),peripheryLocated=0,locatedAny=0;
   for(const r of rows){
     const entries=skuP(r.sku);
     if(entries.length)peripheryLocated++;
     if(entries.length||r.e[2].length)locatedAny++;
     for(const z of entries)counts.set(z.zone,(counts.get(z.zone)||0)+1);
   }
   return {peripheryLocated,locatedAny,peripheryLocations:[...counts].map(([zone,count])=>({zone,count})).sort((a,b)=>b.count-a.count||a.zone.localeCompare(b.zone,undefined,{numeric:true}))};
 }
 function getPeripheryAreas(dept){return periphery?.departmentAreas?.[dept]||[];}

 const index=categories.map(c=>({c,phrases:[c.label,...c.aliases].map(tokens).filter(p=>p.length)}));
 const familyIndex=index.filter(x=>x.c.kind!=='subgroup'&&x.c.kind!=='scoped_family'),groupIndex=index.filter(x=>x.c.kind==='subgroup');
 const canonical=t=>tokens(t).join(' ');
 // Do not display the parent and its identically named concrete child simultaneously.
 const sameName=(a,b)=>canonical(a.label)===canonical(b.label);
 const childOf=(family,group)=>family.parents?.some(p=>p.id===group.id);

 const byid=new Map(categories.map(c=>[c.id,c]));
 // Buyer lexicon is built offline against stable category IDs. No per-SKU synonyms.
 const buyerExact=new Map(),buyerPrefix=new Map(),buyerStem=new Map(),buyerByLength=new Map();
 // Only compare inflected forms of curated buyer expressions, never all SKU names.
 // Keep words in phrase order (plus an unordered exact-token variant for inverted word order).
 const buyerWord=w=>{if(!/^[а-я]+$/.test(w)||w.length<4)return w;
  const stem=w.replace(/(?:иями|ями|ами|ого|его|ому|ему|ыми|ими|ая|яя|ое|ее|ые|ие|ый|ий|ую|юю|ых|их|ым|им|ов|ев|ам|ям|ах|ях|ом|ем|ой|ей|ью|ы|и|а|я|у|ю|ь|е|о)$/,'');
  return stem.length>=3?stem:w};
 const buyerKey=q=>tokens(q).map(buyerWord).sort().join(' ');
 const baseFull=new Set(categories.filter(c=>c.kind!=='scoped_family').flatMap(c=>[c.label,...c.aliases].map(norm)));
 if(buyerLexicon){
  const put=(map,key,id)=>{if(!map.has(key))map.set(key,[]);const a=map.get(key);if(!a.includes(id))a.push(id)};
  for(const [term,entry] of Object.entries(buyerLexicon)){
   if(term!==norm(term)||!Array.isArray(entry.ids))continue;
   const ids=entry.ids.filter(id=>byid.has(id));if(!ids.length)continue;
   buyerExact.set(term,{ids,kind:entry.kind});
   // Complete prefixes, including phrases. Limit short-prefix fan-out, not exact aliases.
   const min=term.includes(' ')?4:3;
   for(let n=min;n<term.length;n++){
    const prefix=term.slice(0,n).trimEnd();if(prefix.length<min)continue;
    for(const id of ids)put(buyerPrefix,prefix,id);
   }
   const stemKey=buyerKey(term);if(stemKey.length>=3)for(const id of ids)put(buyerStem,stemKey,id);
   if(!term.includes(' ')&&term.length>=5){
    if(!buyerByLength.has(term.length))buyerByLength.set(term.length,[]);buyerByLength.get(term.length).push(term);
   }
  }
 }
 const exactBuyer=(q)=>buyerExact.get(q)?.ids||[];
 function buyerMorph(q){
  if(q.length<4)return [];
  return buyerStem.get(buyerKey(q))||[];
 }
 function buyerTypo(q){
  if(q.includes(' ')||q.length<5)return null;
  let hit=[],ids=null;
  for(let n=q.length-1;n<=q.length+1;n++)for(const t of buyerByLength.get(n)||[]){
   if(dist(q,t)!==1)continue;
   const found=exactBuyer(t);
   const idkey=[...found].sort().join('|');
   if(ids!==null&&ids!==idkey)return null; // competing meanings: do not guess
   ids=idkey;hit.push(t);
  }
  return hit.length?{term:hit[0],ids:exactBuyer(hit[0])}:null;
 }
 function buyerResult(ids,limit,mode,query,base=[],corrected=null){
  const unique=[...new Set([...ids,...base.map(x=>x.category.id)])].filter(id=>byid.has(id));
  return {type:'suggestions',total:unique.length,corrected,items:unique.slice(0,limit).map(id=>byid.get(id)),buyerMatch:{mode,query}};
 }

 let catalogIndex=null;
 const dynamicById=new Map(),titleCache=new Map(),hasOfficialSku=Object.keys(skuSubgroups).length>0;
 function productMatches(query,dept=null,subgroup=null,allowShort=false){
   const rawQ=tokens(query);
   const hasLong=rawQ.some(x=>x.length>=3);
   if(!rawQ.length||(!allowShort&&!hasLong))return [];
   const q=rawQ.map(normDimToken);
   const key=q.join(' ')+'|'+String(dept)+'|'+String(subgroup)+'|'+allowShort;
   if(titleCache.has(key))return titleCache.get(key);
   if(!catalogIndex){
     catalogIndex={terms:new Map(),entries:[]};
     for(const [sku,e] of Object.entries(exact)){
       const words=tokens(e[0]).map(normDimToken);const row={sku,e,words};const i=catalogIndex.entries.push(row)-1;
       for(const w of new Set(words)){if(!catalogIndex.terms.has(w))catalogIndex.terms.set(w,[]);catalogIndex.terms.get(w).push(i)}
     }
   }
   const isDimLike=t=>/\d/.test(t)||t.length===2;
   let sets=q.map(t=>{
     let set=new Set();
     const short=t.length<3;
     const numOnly=/^\d+(?:\.\d+)?$/.test(t);
     for(const [w,ii] of catalogIndex.terms){
       let hit=false;
       if(!short) hit=word(t,w,false)>0 || (t.includes('x')&&w.includes(t));
       else if(numOnly){
         hit=w===t || w.startsWith(t+'мм') || w.startsWith(t+'м') || w.startsWith(t+'см') || w.startsWith(t+'л') || w.startsWith(t+'x') || w.startsWith(t+'х') || w==='d'+t || w==='д'+t || w==='m'+t || w==='м'+t;
       } else if(isDimLike(t)){
         hit=w===t || w.startsWith(t);
       } else {
         hit=w===t;
       }
       if(hit)for(const i of ii)set.add(i);
     }
     return set;
   }).sort((a,b)=>a.size-b.size);
   if(!sets[0].size){
     if(titleCache.size>=8)titleCache.delete(titleCache.keys().next().value);
     titleCache.set(key,[]);return [];
   }
   let ranked=[];for(const i of sets[0]){if(!sets.every(s=>s.has(i)))continue;let r=catalogIndex.entries[i];if(dept!==null&&r.e[1]!==dept)continue;if(subgroup!==null&&skuSubgroups[r.sku]!==subgroup)continue;let score=match(q,r.words,false);if(score<=0)score=q.length*3;/* Broad newly confirmed zones improve address coverage, not semantic relevance. Retain the prior aisle tie-breaker. */ranked.push({r,score:score+(r.e[2].some(([a])=>typeof a==='number'||(r.e[1]===5&&a==='C'))?0.12:0)});}
   ranked.sort((a,b)=>b.score-a.score||a.r.sku.localeCompare(b.r.sku));
   // Bounded cache, no network/LLM; title fallback is not used for every keystroke.
   if(titleCache.size>=8)titleCache.delete(titleCache.keys().next().value);
   titleCache.set(key,ranked);return ranked;
 }
 function findProducts(query,limit=8,dept=null,subgroup=null){
   const ranked=productMatches(query,dept,subgroup);
   return {type:'products',total:ranked.length,items:ranked.slice(0,limit).map(({r})=>product(r.sku,r.e))}
 }
 function findCatalogGroups(query,limit=8){
   const matched=productMatches(query);
   if(!matched.length||!hasOfficialSku)return {type:'catalog_groups',total:0,items:[]};
   const byParent=new Map();
   for(const {r,score} of matched){
     const sub=skuSubgroups[r.sku];const id='subgroup-'+r.e[1]+'-'+sub;const parent=byid.get(id);
     if(!parent)continue;
     if(!byParent.has(id))byParent.set(id,{parent,rows:[],score});
     byParent.get(id).rows.push(r);
   }
   const groups=[];
   for(const {parent,rows,score} of byParent.values()){
     let located=0,counts=new Map();
     for(const r of rows){
       if(r.e[2].length)located++;
       for(const [aisle,floor] of r.e[2]){
         const k=aisle+':'+floor;
         if(!counts.has(k))counts.set(k,{aisle,floor,count:0});
         counts.get(k).count++;
       }
     }
     let locs=[...counts.values()].sort((a,b)=>b.count-a.count||String(a.aisle).localeCompare(String(b.aisle),undefined,{numeric:true})).map(l=>({...mapIndex.locations?.[parent.dept+':'+l.aisle],...l,share:l.count/located}));
     const primary=locs.length>0&&locs[0].count>=2&&locs[0].share>=.60&&(locs.length===1||locs[0].count>locs[1].count)&&located/rows.length>=.5;
     let visible=locs.filter(l=>l.count>=2&&(l.share>=.2||l.count>=locs[0].count*.5));if(!visible.length)visible=locs.slice(0,1);
     let id='title:'+parent.id+':'+encodeURIComponent(norm(query));
     const c={...aggregateP(rows),...aggregateExpo(rows),kind:'catalog_match',id,label:parent.label,matchedQuery:String(query).trim(),dept:parent.dept,department:parent.department,parents:parent.parents,subgroups:parent.subgroups,count:rows.length,located,locations:visible,otherLocations:locs.filter(l=>!visible.includes(l)),signLocations:[],primary,skuIds:rows.map(r=>r.sku),sampleProducts:rows.slice(0,3).map(r=>product(r.sku,r.e))};
     groups.push({c,score:score+0.12*Math.log1p(rows.length)});
   }
   groups.sort((a,b)=>b.score-a.score||b.c.count-a.c.count||a.c.label.localeCompare(b.c.label,'ru'));
   // Hold IDs only for the currently returned group set, bounded by 146.
   dynamicById.clear();for(const x of groups)dynamicById.set(x.c.id,x.c);
   return {type:'catalog_groups',total:groups.length,matchedSkuCount:matched.length,items:groups.slice(0,limit).map(x=>x.c)};
 }
 function diversify(out,query,limit){
   if(tokens(query).length!==1||out.length<=limit||limit<4)return out;
   const near=out.filter(x=>x.score>=out[0].score-2.7),seen=new Set(),first=[];
   for(const x of near){if(!seen.has(x.category.dept)){first.push(x);seen.add(x.category.dept)}}
   if(first.length<2)return out;
   let head=out.slice(0,Math.min(4,limit));let headDept=new Set(head.map(x=>x.category.dept));
   for(const x of first){if(!headDept.has(x.category.dept)&&head.length<Math.max(4,limit-1)){head.push(x);headDept.add(x.category.dept)}}
   return head.concat(out.filter(x=>!head.includes(x)));
 }
 function scoreRows(q,source,fuzzy){
  let out=[];for(const x of source){let best=0,bestFull=false;for(let k=0;k<x.phrases.length;k++){
   let a=match(q,x.phrases[k],fuzzy);if(a<=0)continue;
   const full=q.length===x.phrases[k].length;
   if(a+(k===0?0.3:0)>best){best=a+(k===0?0.3:0);bestFull=full}
  }
  if(!best)continue;
  const c=x.c;const generic=/прочие|другие|аксессуары|комплектующие/.test(norm(c.label));
  const unlocatedPenalty=(!c.located&&!c.peripheryLocated&&!c.expoLocated)?2.2:0;
  out.push({category:c,full:bestFull,score:best+0.12*Math.log1p(c.count)-(generic?0.7:0)-unlocatedPenalty});
  }
  return out.sort((a,b)=>b.score-a.score||a.category.label.localeCompare(b.category.label,'ru')||a.category.dept-b.category.dept);
 }
 function ranked(query,fuzzy){
  const q=tokens(query);if(!q.length||q.every(t=>t.length<2))return [];
  const families=scoreRows(q,familyIndex,fuzzy);
  let groups=scoreRows(q,groupIndex,fuzzy);
  // A product-family result is more precise than its parent. Parent appears for
  // explicit parent terms (e.g. "крепёж"), or when there is no detailed match.
  // Never send a SKU or family to a different subgroup just because the parent won.
  groups=groups.filter(g=>{
   if(families.some(f=>f.category.dept===g.category.dept&&sameName(f.category,g.category)))return false;
   if(!families.length)return true;
   if(!g.full)return false;
   const matchedChild=families.find(f=>childOf(f.category,g.category)&&f.full);
   return !matchedChild||g.score>matchedChild.score+1.6;
  });
  const explicit=groups.filter(x=>x.full&&(!families.length||x.score>=families[0].score-0.8));
  const tail=groups.filter(x=>!explicit.includes(x));
  // Existing concrete matches remain ahead of broad parents unless the full
  // parent name/alias was typed and the parent is the stronger match.
  const combined=families.concat(explicit.map(x=>({...x,score:x.score-0.6})))
      .sort((a,b)=>b.score-a.score||a.category.label.localeCompare(b.category.label,'ru')||a.category.dept-b.category.dept);
  return combined.concat(tail);
 }
 function search(query,limit=8){
  const raw=String(query??'').normalize('NFKC').trim();
  const skuInput=raw.replace(/[\s\-‐‑–]/g,'');
  if(/^\d+$/.test(skuInput)&&(skuInput.length>=5||Object.hasOwn(exact,skuInput))){
   const raw=skuInput;
   if(Object.prototype.hasOwnProperty.call(exact,raw)){const e=exact[raw];return {type:'exact',...product(raw,e),total:1}}
   return {type:'exact-not-found',sku:raw,total:0};
  }
  const homoglyphs={'a':'а','c':'с','e':'е','k':'к','m':'м','o':'о','p':'р','t':'т','x':'х','y':'у','b':'в','h':'н'};
  const mixed=raw.replace(/[a-zа-яё]+/gi, word =>
   /[а-яё]/i.test(word)&&/[a-z]/i.test(word) ? word.toLowerCase().replace(/[acekmoptxybh]/g,c=>homoglyphs[c]) : word);
  if(mixed!==raw&&/[а-яё]/i.test(mixed)&&!/[a-z]/i.test(mixed)){
   const result=search(mixed,limit);
   if(result.total)return result;
  }
  const q=norm(raw);
  if(buyerLexicon){
   const ids=exactBuyer(q);
   if(ids.length)return buyerResult(ids,limit,'exact',q);
  }
  const clarified = Object.hasOwn(buyerClarifications,q) && buyerClarifications[q].filter(id=>byid.has(id));
  if(clarified?.length)return buyerResult(clarified,limit,'clarified',q);
  if(buyerLexicon&&!baseFull.has(q)){
   const morph=buyerMorph(q);
   if(morph.length)return buyerResult(morph,limit,'inflected',q);
  }
  let corrected=null;let out=ranked(raw,false);
  // A strong pre-existing prefix/name match retains its ranking. New aliases are
  // used first only when no earlier direct category match exists.
  if(buyerLexicon&&!out.length){
   const morph=buyerMorph(q);
   if(morph.length)return buyerResult(morph,limit,'inflected',q);
  }
  if(!out.length&&/^[a-z\s\[\];',.]+$/i.test(raw)){
   const alt=layout(raw.toLowerCase()),aq=norm(alt);
   if(buyerLexicon){
    const ids=exactBuyer(aq);
    if(ids.length)return buyerResult(ids,limit,'layout',aq,[],alt);
   }
   out=ranked(alt,false);if(out.length)corrected=alt;
   else{
    out=ranked(alt,true);
    if(out.length)corrected=out[0].category.label;
    else if(buyerLexicon){
     const ids=buyerPrefix.get(aq)||buyerMorph(aq);
     if(ids.length)return buyerResult(ids,limit,'layout',aq,[],alt);
     const t=buyerTypo(aq);
     if(t)return buyerResult(t.ids,limit,'layout_typo',t.term,[],t.term);
    }
   }
  }
  if(!out.length&&norm(raw).length>=3){
   const direct=findProducts(raw,limit);
   if(direct.total>=4&&hasOfficialSku){const grouped=findCatalogGroups(raw,limit);if(grouped.total)return grouped;}
   if(direct.total)return direct;
   if(buyerLexicon){
    const ids=buyerPrefix.get(q)||[];
    if(ids.length)return buyerResult(ids,limit,'prefix',q);
    const t=buyerTypo(q);
    if(t)return buyerResult(t.ids,limit,'typo',t.term,[],t.term);
   }
   out=ranked(corrected||raw,true);if(out.length)corrected=out[0].category.label;
   if(!out.length){
    // Relax multi-word dimension/brand modifiers (e.g. "плитка 60х60", "осб 9", "смеситель grohe")
    // strictly to verified catalog categories — never invent fake SKUs.
    const allT=tokens(raw);
    const cyr=allT.filter(t=>t.length>=3&&!/\d/.test(t)&&/[а-я]/.test(t));
    if(cyr.length&&cyr.length<allT.length){
     const cq=cyr.join(' ');
     const rel=exactBuyer(cq);
     if(rel.length)return buyerResult(rel,limit,'relaxed',cq,[],cq);
     const rOut=ranked(cq,false);
     if(rOut.length){out=rOut;corrected=cq;}
    }
   }
  }
  if(!out.length){
   const parts=tokens(raw);
   if(parts.some(t=>t.length<3)&&parts.filter(t=>t.length>=3).length>=2){
    const hits=productMatches(raw,null,null,true);
    if(hits.length)return {type:'products',total:hits.length,items:hits.slice(0,limit).map(({r})=>product(r.sku,r.e))};
   }
  }
  out=diversify(out,raw,limit);
  if(buyerLexicon&&out.length&&!corrected&&!baseFull.has(q)){
   const tail=(buyerPrefix.get(q)||[]).filter(id=>!out.some(x=>x.category.id===id));
   if(tail.length)return buyerResult(out.map(x=>x.category.id).concat(tail),limit,'prefix_merge',q);
  }
  return {type:'suggestions',total:out.length,corrected,items:out.slice(0,limit).map(x=>x.category)};
 }
 function select(id){return byid.get(id)||dynamicById.get(id)||null}
 function listSubgroups(dept=null){return groupIndex.map(x=>x.c).filter(c=>dept===null||c.dept===dept)}
 return {search,select,findProducts,findCatalogGroups,listSubgroups,getPeripheryAreas}
}
return {create,norm,tokens,dist,layout,chooseNavigation,chooseGroupNavigation}
});
