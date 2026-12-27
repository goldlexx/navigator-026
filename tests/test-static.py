"""Public geometry, independent path reachability, and sample catalogue regression tests."""
import json, hashlib, pathlib, re, math, collections, itertools
root=pathlib.Path(__file__).resolve().parents[1]
s=root/'site'
load=lambda n:json.loads((s/n).read_text())
d,n,r,v=map(load,['catalog.json','navigation.json','routes.json','version.json'])
public=json.loads((root/'scripts/route-points.json').read_text())
assert v['planVersion']==n['planVersion']=='public-demo-v94-v2'
assert v['routeSha256']==hashlib.sha256((s/'routes.json').read_bytes()).hexdigest()
assert v['sha256']==hashlib.sha256((s/'catalog.json').read_bytes()).hexdigest()
assert len(d['exact'])==152 and len(d['mapIndex']['departments'])==15
assert all(re.fullmatch('(?:99|92)[0-9]{6}',k) for k in d['exact'])
assert set(n['floors'])=={'1','2'}
def fingerprint(x):
 return hashlib.sha256(json.dumps(x,ensure_ascii=False,sort_keys=True,separators=(',',':')).encode()).hexdigest()
kitchen_zone=next(z for d in n['floors']['2']['departments'] if d['dept']==15 for z in d['zones'] if z['id']=='2-15-2')
assert kitchen_zone.pop('label')=='Кухни · малая зона'
assert kitchen_zone['hasConfirmedApproach'] is True
kitchen_zone['hasConfirmedApproach']=False
assert fingerprint(n['floors'])=='ca6733f5ac22e943f2959ca44c5c1b89ceafe9963bf61b8123215bd24bd62556', 'Public geometry changed'
kitchen_zone.update(label='Кухни · малая зона',hasConfirmedApproach=True)
assert fingerprint(public['publicRoutes'])=='5ec43bbf9977590c93cc95b26b9c1fa4c9f554b1184b11e58445ac2e0cab4c40', 'Public reference route fixture changed'
assert fingerprint(d['exact'])=='915ad864e900ddb15c1a2b749996e63ccf401f9de1f3601bd03d39f583b1dd4a', 'SKU names, departments, or conditional addresses changed'
assert len(r)==936 and hashlib.sha256((s/'plan/1.svg').read_bytes()).hexdigest()=='afec621f9e673a97c287750db36f32461a9597e88a0f559b697bbc88ac7e342b'
assert hashlib.sha256((s/'plan/2.svg').read_bytes()).hexdigest()=='f5613e6324cdafce836b89bfe919e403552b2c7d5bc72c697ac1325eb3dba69c'
assert len(d['mapIndex']['locations'])==63
assert '6:420' not in d['mapIndex']['locations'] and '6:421' not in d['mapIndex']['locations']
starts={x['id']:x for x in n['starts']}
assert len(starts)==4
services={x['id']:x for x in n['services']}
assert len(services)==22 and services['podium:1']['floor']==1 and 'podium:2' not in services
assert 'service_tile_design:2' not in services
for sid in ['service_kitchen_design:2','service_bath_design:2']: assert services[sid]['deptLink']['floor']==2 and not services[sid]['infoOnly']
assert services['service_bath_design:2']['project'] is True and services['service_bath_design:2']['consultation'] is True
assert services['service_bath_design:2']['menuLabel']=='Проект ванная комната'
assert all(f"{x['deptLink']['dept']}:{x['deptLink']['floor']}" in n['departmentDestinations'] for x in services.values() if 'deptLink' in x)
def key(q):return json.dumps(q,ensure_ascii=False,separators=(',',':'))
def near(a,b):return math.dist(a,b)<0.001
def inside(p,b):return b[0]+0.001<p[0]<b[2]-0.001 and b[1]+0.001<p[1]<b[3]-0.001
def intersects(a,b,rect):
 # Parametric slab clipping; covers arbitrary headings, not only horizontal/vertical.
 lo,hi=0.0,1.0
 for i in [0,1]:
  mn,mx=rect[i]+.001,rect[i+2]-.001;delta=b[i]-a[i]
  if not delta:
   if not mn<a[i]<mx:return False
  else:
   x,y=sorted([(mn-a[i])/delta,(mx-a[i])/delta]);lo=max(lo,x);hi=min(hi,y)
 return lo<hi
def on_segment(p,a,b):
 dx=b[0]-a[0];dy=b[1]-a[1]
 return abs(dx*(p[1]-a[1])-dy*(p[0]-a[0])) <= .001*max(1,math.hypot(dx,dy)) and all(min(a[i],b[i])-.001<=p[i]<=max(a[i],b[i])+.001 for i in (0,1))
def rect_dist(p,b):return math.hypot(max(0,b[0]-p[0],p[0]-b[2]),max(0,b[1]-p[1],p[1]-b[3]))
zones={}; solids={};corridors={}
for fl,fd in n['floors'].items():
 floor=int(fl)
 zs={z['id']:(d['dept'],z['rect']) for d in fd['departments'] for z in d['zones']}
 zones[floor]=zs
 f=fd['features'];solids[floor]=[('department',z) for _,z in zs.values()]+[(x['id'],x['rect']) for x in f['blocks']]+[(j,o['rect']) for j,o in f.items() if isinstance(o,dict) and 'rect' in o]+[('checkout',x) for x in f['checkouts_bank']['rects']]
 corridors[floor]=[(x[:2],x[2:4]) for x in fd['walkways']]
assert [len(zones[x]) for x in (1,2)]==[12,10]
assert list(map(len,(corridors[1],corridors[2])))==[16,14]
# Step 2: woodcut block attached on west side, zone 1-11-2 labeled Уборка
assert any(b.get('id')=='woodcut' for b in n['floors']['1']['features']['blocks'])
assert any(z['id']=='1-11-2' and z.get('label')=='Уборка' for d in n['floors']['1']['departments'] for z in d['zones'])
# Item #6: F2 walkway right of Lighting reaches Tiles y=596.18.
assert corridors[2][3][1][1]==596.18
# Item #11: F1 walkway above Paints spans x=1700..1940 at y=676.0.
assert any(a[1]==676.0 and b[1]==676.0 and a[0]==1700.0 and b[0]==1940.0 for a,b in corridors[1])
# Item #7: ЦОК note must not contain "доставка".
assert 'достав' not in services['customer_service:1']['note'].lower()
# Item #5: bath design bound primarily to Tiles (dept 6).
assert services['service_bath_design:2']['deptLink']=={'dept':6,'floor':2}
# Whitelist floor-specific portal points from previously published transfer segments.
portal={1:set(),2:set()}; transitions=set()
for raw in public['publicRoutes'].values():
 for seg in raw['segments']:
  if seg['kind']=='walk':continue
  t=(seg['kind'],seg['floor'],tuple(seg['from']),seg['toFloor'],tuple(seg['to']))
  transitions.add(t)
  if seg['kind']=='elevator':
   portal[seg['floor']].add(tuple(seg['from']));portal[seg['toFloor']].add(tuple(seg['to']))

def within_public_corridor(a,b):
 # Partition the path at the boundaries of each public corridor strip. Membership is
 # constant in each open interval, so this is not a point-sampling approximation.
 boxes=[]
 for x,y,X,Y,w in n['floors']['1']['walkways']:
  if y==Y:boxes.append((min(x,X),y-w/2,max(x,X),y+w/2))
  else:boxes.append((x-w/2,min(y,Y),x+w/2,max(y,Y)))
 cuts={0.,1.}
 for rect in boxes:
  for axis in (0,1):
   if a[axis]!=b[axis]:
    cuts.update(t for edge in (rect[axis],rect[axis+2]) if 0<(t:=(edge-a[axis])/(b[axis]-a[axis]))<1)
 ts=sorted(cuts)
 for t in ts+[(l+h)/2 for l,h in zip(ts,ts[1:])]:
  pt=[(1-t)*a[i]+t*b[i] for i in [0,1]]
  if not any(all(rect[i]-.001<=pt[i]<=rect[i+2]+.001 for i in [0,1]) for rect in boxes):return False
 return True

# Every new connection vs the public trace is either on the target's previously drawn
# corridor centerline or follows a non-intersecting in-strip desk bypass. Check geometry
# rigorously; historical approach/boarding segments may be outside the drawn walkway.
old_lines=collections.defaultdict(list)
for raw in public['publicRoutes'].values():
 for leg in raw['segments']:
  if leg['kind']=='walk':
   for a,b in zip(leg['points'],leg['points'][1:]):old_lines[leg['floor']].append((a,b))
for floor,lines in old_lines.items():old_lines[floor]=[(list(a),list(b)) for a,b in set((tuple(a),tuple(b)) for a,b in lines)]
def covered_union(a,b,lines):
 # All collinear reference intervals are projected to the dominant axis and merged.
 axis=0 if abs(b[0]-a[0])>=abs(b[1]-a[1]) else 1;other=1-axis
 dx=b[axis]-a[axis];dy=b[other]-a[other];low,high=sorted([a[axis],b[axis]]);end=low; intervals=[]
 for u,v in lines:
  if all(abs(dx*(p[other]-a[other])-dy*(p[axis]-a[axis]))<.001 for p in (u,v)):
   intervals.append(sorted([u[axis],v[axis]]))
 for l,h in sorted(intervals):
  if h<end-.001:continue
  if l>end+.001:break
  end=max(end,h)
  if end>=high-.001:return True
 return False

checked=legs=walks=samples=trans=detour=0; distinct=collections.defaultdict(dict)
for raw,route in r.items():
 service,dep,floor,aisle,start,stepfree=json.loads(raw)
 dest=route['destination'];assert route['status']=='ROUTE_AVAILABLE'
 expected=1 if service in ('stock_podium:PM','stock_podium:SZ','cleaning_island:1') else (services[service]['floor'] if service else int(floor))
 assert dest['floor']==expected
 st=starts[start];cur=[st['x'],st['y']];fl=st['floor'];assert route['floors'][0]==fl and route['startLabel']==st['label']
 assert route['instructions'] and route['stepsByFloor'] and route['start']==start and route['stepFree']==(stepfree=='true')
 changes=[]
 for seg in route['segments']:
  assert fl==seg['floor'];legs+=1
  if seg['kind']!='walk':
   assert near(cur,seg['from']) and (seg['kind'],fl,tuple(seg['from']),seg['toFloor'],tuple(seg['to'])) in transitions
   assert not stepfree=='true' or seg['kind']=='elevator'
   changes.append(seg['kind']);cur,fl=seg['to'],seg['toFloor'];trans+=1;continue
  pts=seg['points'];assert near(cur,pts[0])
  for a,b in zip(pts,pts[1:]):
   walks+=1;assert not near(a,b),('empty leg',raw,a)
   if not covered_union(a,b,old_lines[fl]+corridors[fl]):
    assert fl==1 and within_public_corridor(a,b),('new leg outside public walkway',raw,a,b)
    detour+=1
   desk=n['floors'][str(fl)]['features'].get('info_desk')
   if desk:
    center=desk['center'];dx,dy=b[0]-a[0],b[1]-a[1]
    t=max(0,min(1,((center[0]-a[0])*dx+(center[1]-a[1])*dy)/(dx*dx+dy*dy)))
    assert math.dist(center,[a[0]+t*dx,a[1]+t*dy])>=desk['radius']-.001,('desk intersection',raw,a,b)
   for typ,rect in solids[fl]:
    if not intersects(a,b,rect):continue
    # A legitimate boarding/alighting/final lift-stop segment terminates at the
    # previously published cabin portal; crossing THROUGH the cabin is not allowed.
    assert typ=='elevator' and (tuple(a) in portal[fl] and inside(a,rect) and not inside(b,rect) or tuple(b) in portal[fl] and inside(b,rect) and not inside(a,rect)),('obstacle',raw,typ,a,b,rect)
  cur=pts[-1]
 assert near(cur,dest['approach']) and fl==expected
 assert len(changes)==int(st['floor']!=expected) and route['floors']==([fl] if not changes else [st['floor'],fl])
 if route.get('precision')=='sample-aisle':
  samples+=1
  assert dest.get('demoOnly') is True and dest['aisle']==int(aisle) and 300<=int(aisle)<700
  assert 'Демо-аллея' in route['instructions'][-1]
  assert any(on_segment(cur,a,b) for a,b in corridors[fl]),(raw,cur)
  z=n['zoneByAisle'][f'{floor}:{dep}:{aisle}'];zd,b=zones[fl][z];assert zd==int(dep) and z==dest['zone'] and 0<rect_dist(cur,b)<=30
  anchors=distinct[(zd,fl)];assert anchors.setdefault(aisle,tuple(cur))==tuple(cur)
 checked+=1
assert n['zoneByAisle']['2:15:C']=='2-15-2'
for st in starts:
 for step in ('true','false'):
  main=r[key(['','15','2','',st,step])]['destination']
  small=r[key(['','15','2','C',st,step])]['destination']
  assert main['zone']=='2-15-1' and small['zone']=='2-15-2'
  assert 0<rect_dist(small['approach'],zones[2]['2-15-2'][1])<=30
projects={s['id']:s for s in services.values() if s.get('project')}
assert 'service_joinery_design:1' not in services
# Items #10 & #12: pickup:1 and pro_zone:1 are routable along verified F1 west/south corridor.
assert not services['pickup:1']['infoOnly'] and not services['pro_zone:1']['infoOnly']
for sid,pt in [('pro_zone:1',[1420.0,1480.0]),('pickup:1',[1420.0,1525.0]),('checkouts_bank:2',[1720.0,1340.0]),('service_woodcut:1',[1130.0,705.0]),('cleaning_island:1',[1826.0,676.0])]:
 for st in starts:
  for step in ('true','false'):
   sr=r[key([sid,'','','',st,step])]
   assert sr['status']=='ROUTE_AVAILABLE' and near(sr['destination']['approach'],pt)
   if sid=='checkouts_bank:2' and st=='right_entrance_f2':
    assert sr['alreadyNear'] is False
join=services['service_joinery_design:2'];anchor=join['approach']
assert join['deptLink']=={'dept':2,'floor':2} and join['projectPoint']['zone']=='2-2-1'
doors=zones[2]['2-2-1'][1];tiles=zones[2]['2-6-1'][1]
assert tiles[2]<anchor[0]<doors[0] and max(doors[1],tiles[1])<=anchor[1]<=min(doors[3],tiles[3])
for st in starts:
 for step in ('true','false'):
  j=r[key(['service_joinery_design:2','','','',st,step])]
  shared=r[key(['','6','2','',st,step])]
  assert j['segments']==shared['segments'] and j['destination']['department']==2
  assert '2 этаж' in j['instructions'][-1] and j['stepsByFloor']['2'][-1]==j['instructions'][-1]
assert len(projects)==4
assert len({(s['floor'],tuple(s['approach'])) for s in projects.values()})==4
for sid,srv in projects.items():
 fl=srv['floor'];p=srv['approach'];zone=srv['projectPoint']['zone'];dep,rect=zones[fl][zone]
 assert dep==srv['deptLink']['dept'] and 0<rect_dist(p,rect)<=30
 assert any(on_segment(p,a,b) for a,b in corridors[fl])
 for st in starts:
  for step in ('true','false'):
   route=r[key([sid,'','','',st,step])];dest=route['destination']
   assert route['scope']=='service' and route['precision']=='approximate-consultation'
   assert dest['service']==sid and dest['department']==dep and dest['zone']==zone and dest['approximate'] and near(p,dest['approach'])
assert all(len(points)==len(set(points.values())) for points in distinct.values())
assert sum(map(len,distinct.values()))==62 and samples==62*len(starts)*2
assert set(n.get('podiumDestinations',{}))=={'9:PM:1','9:SZ:1','11:C:1'}
assert all(key([f'stock_podium:{code}','','','',st,step]) in r for code in ('PM','SZ') for st in starts for step in ('true','false'))
assert all(key(['cleaning_island:1','','','',st,step]) in r for st in starts for step in ('true','false'))
for st in ('info_desk','right_entrance_f1'):
 for step in ('true','false'):
  cr=r[key(['cleaning_island:1','','','',st,step])]
  pts=cr['segments'][-1]['points']
  assert pts[-3:]==[[1940.0,735.0],[1826.0,735.0],[1826.0,676.0]],('cleaning U-turn',st,step,pts)
  assert all(p[0]!=1700.0 for p in pts),('cleaning visited x=1700',st,step,pts)
assert all(key(['',dep,fl,aisle,st,step]) in r for k in public['sampleKeys'] for dep,fl,aisle in [k.split(':')] for st in starts for step in ('true','false'))
assert all(key(['',k.split(':')[0],k.split(':')[1],'',st,step]) in r for k in n['departmentDestinations'] for st in starts for step in ('true','false'))
assert all(key([sid,'','','',st,step]) in r for sid,service in services.items() if not service['infoOnly'] and not service.get('deptLink') for st in starts for step in ('true','false'))
print(f'PASS: exact V9.3 geometry (22 zones, 28 passages, both SVGs); 152 SKU; {checked} start-to-end routes, {walks} clear walking segments, {trans} portal transfers; {samples} sample aisle combinations; {len(services)} services; {detour} non-centerline legs lie fully inside the public corridor.')
