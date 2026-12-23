"""Public-only regression: fixture integrity, exact route coverage, no invented real stock."""
import json, hashlib, pathlib, re
root=pathlib.Path(__file__).resolve().parents[1]
s=root/'site'
load=lambda n:json.loads((s/n).read_text())
d,n,r,v=map(load,['catalog.json','navigation.json','routes.json','version.json'])
assert v['planVersion']==n['planVersion']=='synthetic-v1'
assert v['sha256']==hashlib.sha256((s/'catalog.json').read_bytes()).hexdigest()
assert len(d['exact'])==152 and len(d['mapIndex']['departments'])==15
assert all(re.fullmatch('(?:99|92)[0-9]{6}',k) for k in d['exact'])
assert set(n['floors'])=={'1','2'}
assert len(r)==522
for key,route in r.items():
 service,dep,floor,aisle,start,stepfree=json.loads(key)
 assert route['status']=='ROUTE_AVAILABLE'
 expected=next(s['floor'] for s in n['services'] if s['id']==service) if service else int(floor)
 assert route['destination']['floor']==expected
 st=next(s for s in n['starts'] if s['id']==start)
 assert route['floors'][0]==st['floor']
 assert route['instructions'] and route['stepsByFloor']
 if expected!=st['floor']:
  assert any(seg.get('toFloor')==expected and (seg['kind']=='elevator')==(stepfree=='true') for seg in route['segments'])
 for seg in route['segments']:
  if seg['kind']!='walk':continue
  for a,b in zip(seg['points'],seg['points'][1:]):
   assert a[0]==b[0] or a[1]==b[1]
   for department in n['floors'][str(seg['floor'])]['departments']:
    for z in department['zones']:
     l,t,rr,bot=z['rect']
     assert not (a[0]==b[0] and l<a[0]<rr and max(min(a[1],b[1]),t)<min(max(a[1],b[1]),bot))
     assert not (a[1]==b[1] and t<a[1]<bot and max(min(a[0],b[0]),l)<min(max(a[0],b[0]),rr))
print('PASS: 152 synthetic SKU, 15 departments, 522 route combinations, zero intersecting walk segments')
