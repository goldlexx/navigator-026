"""Reproduce the sample data against the previously published map. No private inputs.

Default verifies. --write explicitly writes generated candidate files. Public source routes
are from ccb5df3; 3xx–6xx addresses and features named as sample points are DEMONSTRATION
addresses without any assertion about the real inventory, its stock, or aisle positions.
"""
import argparse, collections, copy, hashlib, json, math
from pathlib import Path
root=Path(__file__).resolve().parents[1]
src=json.loads((root/'scripts/route-points.json').read_text())
assert src['referenceCommit']=='ccb5df3e669be7d96939bb7784c9882e85ed3d81'
ref=src['publicRoutes'];assert len(ref)==344
site=root/'site'
read=lambda f:json.loads((site/f).read_text())
def encode(v):return (json.dumps(v,ensure_ascii=False,separators=(',',':'))+'\n').encode()
nav=read('navigation.json');cat=read('catalog.json');version=read('version.json')
plan='public-demo-v94-v2'
assert nav['planVersion']==nav['version']==plan
starts={s['id']:s for s in nav['starts']}; services={s['id']:s for s in nav['services']}
floors=nav['floors']
zones={(int(fl),d['dept']):d['zones'] for fl,f in floors.items() for d in f['departments']}
names={(int(fl),d['dept']):d['shortName'] for fl,f in floors.items() for d in f['departments']}
def distance_to_rect(p,b):return math.hypot(max(0,b[0]-p[0],p[0]-b[2]),max(0,b[1]-p[1],p[1]-b[3]))
def extend(r,p):
 segs=r['segments'];tip=r['destination']['approach']
 if p==tip:return
 if not segs or segs[-1]['kind']!='walk':segs.append({'floor':r['destination']['floor'],'kind':'walk','points':[tip,p]})
 else:
  line=segs[-1]['points'];assert line[-1]==tip
  # The extension and its endpoint are on the same public walkway; collapse collinear turns.
  if len(line)>1 and ((line[-2][0]==tip[0]==p[0]) or (line[-2][1]==tip[1]==p[1])):line.pop()
  if not line or line[-1]!=p:line.append(p)
 r['destination']['approach']=p;r['alreadyNear']=False


# In the historical public data the bottom corridor centerline grazes the round desk
# and the start is at its center. Use the same drawn walkable strip, not a path through
# the service fixture. All dimensions below come from the public 1st floor.
desk=floors['1']['features']['info_desk']
dc=desk['center'];dr=desk['radius']
crossings=[line for line in floors['1']['walkways'] if line[1]==line[3] and min(line[0],line[2])<=dc[0]<=max(line[0],line[2]) and abs(line[1]-dc[1])<dr]
assert len(crossings)==1
strip=crossings[0];cy=strip[1];far_edge=cy+strip[4]/2;assert dc[1]<cy<dc[1]+dr<far_edge
bypass=(dc[1]+dr+far_edge)/2;clearance=bypass-dc[1]-dr
left,right=dc[0]-dr-clearance,dc[0]+dr+clearance
access=[dc[0],bypass]
starts['info_desk']['x'],starts['info_desk']['y']=access
def desk_detour(pts):
 out=[]
 def add(p):
  if not out or out[-1]!=p:out.append(p)
 for a,b in zip(pts,pts[1:]):
  if a==dc and b==dc:add(access);continue
  if dc in (a,b):
   other=b if a==dc else a
   assert other[1]==cy and (other[0]<=left or other[0]>=right)
   side=left if other[0]<dc[0] else right
   path=[access,[side,bypass],[side,cy],other]
   for pt in path if a==dc else reversed(path):add(pt)
  elif a[1]==b[1]==cy and min(a[0],b[0])<left<right<=max(a[0],b[0]):
   path=[[left,cy],[left,bypass],[right,bypass],[right,cy]]
   add(a)
   for pt in path if a[0]<b[0] else reversed(path):add(pt)
   add(b)
  else:add(a);add(b)
 return out

def hydrate(r,key,zone,reason=''):
 svc,dep,fl,aisle,start,step=key;s=starts[start]
 r.update(start=start,startLabel=s['label'],stepFree=step=='true')
 # Some V9.3 'already here' traces repeat the identical coordinate; emit a genuine zero-leg route.
 cleaned=[]
 for seg in r['segments']:
  if seg['kind']=='walk':
   if seg['floor']==1:seg['points']=desk_detour(seg['points'])
   line=[]
   for pt in seg['points']:
    if not line or pt!=line[-1]:line.append(pt)
   if len(line)<2:continue
   seg['points']=line
  cleaned.append(seg)
 r['segments']=cleaned
 if not cleaned:r['alreadyNear']=True
 d=r['destination']
 if d['floor']==1 and d['approach']==dc:d['approach']=access.copy()
 if dep:
  name=names[int(fl),int(dep)];r['scope']='department';d['departmentName']=name
  r['precision']='sample-aisle' if reason=='sample' else 'department'
  if reason=='sample':d['aisle']=int(aisle);d['demoOnly']=True;d['zone']=zone
  elif aisle:r['requestedAisle']=int(aisle)
 else:name=services[svc]['name'];r['scope']='service';r['precision']='service'
 steps=[];by={}
 for seg in r['segments']:
  if seg['kind']=='walk':t='Следуйте по линии на демонстрационной схеме.'
  else:t=f"Перейдите на {seg['toFloor']} этаж: "+('лифт.' if seg['kind']=='elevator' else 'траволатор.')
  steps.append(t);by.setdefault(str(seg['floor']),[]).append(t)
 t=f"Цель: {name}, {d['floor']} этаж."
 if reason=='sample':t+=f' Демо-аллея {aisle}: условная точка, не фактическая выкладка.'
 elif svc=='customer_service:1':t+=' Линия заканчивается у правого входа, не у стойки.'
 elif svc=='podium:1':t+=' Демонстрационный подход на проходе перед подиумом.'
 steps.append(t);by.setdefault(str(d['floor']),[]).append(t);r['instructions']=steps;r['stepsByFloor']=by
 return r
routes={};put=lambda key,route:routes.__setitem__(json.dumps(key,ensure_ascii=False,separators=(',',':')),route)
for k,raw in ref.items():
 a=k.split(':');r=copy.deepcopy(raw)
 if len(a)==5:key=['',*a]
 else:
  sid,fl,start,step=a;key=[sid+':'+fl,'','','',start,step]
 put(key,hydrate(r,key,None))
nav['directionZones']={}
for (fl,dep),zs in zones.items():
 approach=ref[f'{dep}:{fl}::info_desk:false']['destination']['approach']
 zone=min(zs,key=lambda z:distance_to_rect(approach,z['rect']))
 nav['directionZones'][f'{fl}:{dep}']=zone['id']
groups=collections.defaultdict(list)
for key in src['sampleKeys']:
 dep,fl,aisle=map(int,key.split(':'));groups[dep,fl].append(aisle)
sample_zone={}
for (dep,fl),aisles in groups.items():
 approach=ref[f'{dep}:{fl}::info_desk:false']['destination']['approach']
 zone=next(z for z in zones[fl,dep] if z['id']==nav['directionZones'][f'{fl}:{dep}']);rect=zone['rect']
 # Place *sample identifiers*, not actual aisle markers, on the centerline beside the
 # target's already published customer approach. Never route through department interiors.
 fits=[]
 for x,y,X,Y,_ in floors[str(fl)]['walkways']:
  axis=1 if x==X else 0;perp=1-axis
  a,b=[x,y],[X,Y]
  if a[perp]!=approach[perp] or not min(a[axis],b[axis])<=approach[axis]<=max(a[axis],b[axis]):continue
  l=max(min(a[axis],b[axis]),rect[axis])+2
  h=min(max(a[axis],b[axis]),rect[axis+2])-2
  if h>l:fits.append((h-l,axis,l,h))
 assert fits,(dep,fl,approach)
 _,axis,l,h=max(fits)
 for i,aisle in enumerate(sorted(aisles)):
  p=approach.copy();p[axis]=round(l+(i+1)*(h-l)/(len(aisles)+1),4)
  assert distance_to_rect(p,rect)<=30 and distance_to_rect(p,rect)>0,(fl,dep,p)
  k=f'{fl}:{dep}:{aisle}';sample_zone[k]=zone['id'];nav['zoneByAisle'][k]=zone['id']
  for start in starts:
   for step in ['false','true']:
    k=['',str(dep),str(fl),str(aisle),start,step];r=copy.deepcopy(ref[f'{dep}:{fl}::{start}:{step}'])
    extend(r,p);put(k,hydrate(r,k,zone['id'],'sample'))
# Explicitly demo-only approach to the public podium on F1: use an already published
# walk point in front of its south face; re-use cash approach and follow the same corridor.
f=floors['1'];podium=next(x for x in f['features']['blocks'] if x['id']=='podium')
rect=podium['rect'];bank=f['features']['checkouts_bank'];cash=ref['checkouts_bank:1:info_desk:false']['destination']['approach'];cx=(rect[0]+rect[2])/2
ys=[t[1] for t in f['walkways'] if t[1]==t[3] and min(t[0],t[2])<=cx<=max(t[0],t[2]) and t[1]>rect[3]]
p=[cx,min(ys)];assert p[1]==cash[1] and p[1]-rect[3]<=32
for start in starts:
 for step in ['false','true']:
  r=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}']);extend(r,p);k=['podium:1','','','',start,step];put(k,hydrate(r,k,None))
cat['mapIndex']['zoneByAisle']=sample_zone
for v in cat['mapIndex']['locations'].values():v['sampleOnly']=True
catbytes=encode(cat);sha=hashlib.sha256(catbytes).hexdigest();version.update(id='demo-'+sha[:16],sha256=sha,planVersion=plan,routeSha256=hashlib.sha256(encode(routes)).hexdigest())
arts={'catalog.json':catbytes,'version.json':encode(version),'navigation.json':encode(nav),'routes.json':encode(routes)}
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--write',action='store_true');args=parser.parse_args()
 for k,b in arts.items():
  if args.write:(site/k).write_bytes(b)
  else:assert (site/k).read_bytes()==b,k
 print('PASS:',len(routes),'public routes;',len(sample_zone),'sample aisle anchors; reproducible manifest data')
