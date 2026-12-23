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
