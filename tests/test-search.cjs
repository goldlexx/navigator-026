const assert = require('node:assert/strict');
const fs = require('node:fs');
const {join} = require('path');
const d = JSON.parse(fs.readFileSync(join(__dirname,'../site/catalog.json')));
const n = JSON.parse(fs.readFileSync(join(__dirname,'../site/navigation.json')));
const Search = require('../site/search-v95.js');
const e = Search.create(d.categories,d.exact,d.subgroups,d.mapIndex,d.periphery,d.expo,d.lexicon,null,n.services,null,d.familiesBySku);
e.setServices(n.services,n.directionZones);
let count=0;
for (const [sku,row] of Object.entries(d.exact)) {
 const res=e.search(sku,200);
 const hits=res.items||[res];
 assert(hits.some(item=>String(item.sku)===sku),JSON.stringify(res));
 count++;
}
for(const q of ['ламинат','дрель','краска','дверь','лифт','кассы','розетка']){
 const res=e.search(q,200); console.log(q,JSON.stringify(res).slice(0,200)); assert((res.items||[res]).length>0 || res.departmentIds?.length>0);
}
console.log('Verified exact SKUs:',count);
// Short menu captions must not turn a department/product search into a service query.
for (const [q,dept] of [['кухни',15],['хранение',14],['столярные изделия',2]]) {
 const r=e.search(q,200);assert(r.items?.length>0);assert(r.items.every(x=>x.dept===dept&&!x.serviceIntent),q);
}
for(const q of ['ванные','ванна'])assert(!(e.search(q,200).items||[]).some(x=>x.serviceIntent),q);
for (const [q,id] of [['проект кухни','service_kitchen_design:2'],['проект ванной','service_bath_design:2'],['проект плитки','service_bath_design:2'],['проект хранения','service_storage_design:2'],['проект столярных изделий','service_joinery_design:2'],['распил','service_woodcut:1'],['резка лдсп','service_woodcut:1'],['самовывоз','pickup:1'],['пункт выдачи','pickup:1']]) {
 const r=e.search(q,200);assert(r.items?.some(x=>x.serviceIntent&&x.id===id),q);
}
console.log('PASS: product department queries preserved and four explicit consultation queries resolve');
