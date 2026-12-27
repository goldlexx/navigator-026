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
 else:
  stock_podium_names={'stock_podium:PM':'Сезонный подиум','stock_podium:SZ':'Подиум растений','cleaning_island:1':'Островок «Уборка»'}
  name=stock_podium_names[svc] if svc in stock_podium_names else services[svc]['name']
  r['scope']='service';r['precision']='service';d['service']=svc
 steps=[];by={}
 for seg in r['segments']:
  if seg['kind']=='walk':t='Следуйте по линии на демонстрационной схеме.'
  else:t=f"Перейдите на {seg['toFloor']} этаж: "+('лифт.' if seg['kind']=='elevator' else 'траволатор.')
  steps.append(t);by.setdefault(str(seg['floor']),[]).append(t)
 t=f"Цель: {name}, {d['floor']} этаж."
 if reason=='sample':t+=f' Демо-аллея {aisle}: условная точка, не фактическая выкладка.'
 elif svc=='customer_service:1':t+=' Центр обслуживания клиентов справа от правого входа (возврат, обмен, сервисный центр).'
 elif svc=='podium:1':t+=' Актуальные сезонные товары.'
 elif svc=='stock_podium:PM':t+=' Сезонный подиум. Маршрут ведёт к подходу со стороны касс.'
 elif svc=='stock_podium:SZ':t+=' Подиум растений напротив левого входа (1 этаж). На карте отмечен подход.'
 elif svc=='cleaning_island:1':t+=' Островок чистящих и моющих средств (1 этаж, между «Хранением» и «Скобяными изделиями»).'
 elif svc=='service_woodcut:1':t+=' Распил дерева, ДСП, ЛДСП, фанеры, пластика и листовых материалов — 1 этаж, у левой стены напротив отдела «Хранение».'
 elif svc=='pickup:1':t+=' Выйдите через левый выход 1 этажа → поверните направо → пройдите вдоль «Отдела ПРО» (он по правую руку) и ещё ~5 м → поверните направо к зоне выдачи и самовывоза.'
 elif svc=='pro_zone:1':t+=' Пройдите прямо вдоль линии касс до левого входа — отдел слева от входа.'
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
# Floor 2 checkouts sit on the south walkway directly in front of checkouts_bank (f2_s_mid = [1720.0, 1340.0]),
# NOT at right_entrance_f2 ([2005.0, 1415.0]). Keep scripts/route-points.json untouched.
f2_cash=[1720.0,1340.0]
for start in starts:
 for step in ['false','true']:
  if start=='right_entrance_f2':
   r={
    'alreadyNear':False,
    'destination':{'aisle':None,'approach':f2_cash.copy(),'department':0,'floor':2},
    'elevatorIsShortest':False,
    'floors':[2],
    'scope':'service',
    'segments':[{'floor':2,'kind':'walk','points':[[2005.0,1415.0],[2005.0,1340.0],f2_cash.copy()]}],
    'status':'ROUTE_AVAILABLE',
    'stepFree':step=='true',
    'transitionKind':None,
   }
  else:
   r=copy.deepcopy(ref[f'checkouts_bank:2:{start}:{step}'])
   r['alreadyNear']=False
   r['destination']['approach']=f2_cash.copy()
   if step=='false':
    r['segments'][-1]={'floor':2,'kind':'walk','points':[[1660.0,680.0],[1660.0,715.0],[1420.0,715.0],[1420.0,1340.0],f2_cash.copy()]}
   else:
    r['segments'][-1]={'floor':2,'kind':'walk','points':[[1465.0,650.0],[1420.0,650.0],[1420.0,1340.0],f2_cash.copy()]}
  k=['checkouts_bank:2','','','',start,step];put(k,hydrate(r,k,None))
# Explicitly demo-only approach to the public podium on F1: use an already published
# walk point in front of its south face; re-use cash approach and follow the same corridor.
f=floors['1'];podium=next(x for x in f['features']['blocks'] if x['id']=='podium')
rect=podium['rect'];bank=f['features']['checkouts_bank'];cash=ref['checkouts_bank:1:info_desk:false']['destination']['approach'];cx=(rect[0]+rect[2])/2
ys=[t[1] for t in f['walkways'] if t[1]==t[3] and min(t[0],t[2])<=cx<=max(t[0],t[2]) and t[1]>rect[3]]
p=[cx,min(ys)];assert p[1]==cash[1] and p[1]-rect[3]<=32
for start in starts:
 for step in ['false','true']:
  r=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}']);extend(r,p);k=['podium:1','','','',start,step];put(k,hydrate(r,k,None))
# Pro zone (along checkout line to west corridor [1420, 1480]) and Pickup (left exit waypoint [1420, 1525]).
pro_anchor=[1420.0,1480.0]
left_exit=[1420.0,1525.0]
for start in starts:
 for step in ['false','true']:
  if start=='left_entrance_f1':
   r=copy.deepcopy(ref[f'1:1::left_entrance_f1:{step}'])
   r['segments']=[{'floor':1,'kind':'walk','points':[left_exit.copy(),pro_anchor.copy()]}]
   r['destination']={'aisle':None,'approach':pro_anchor.copy(),'department':0,'floor':1}
   r['alreadyNear']=False
   rp=copy.deepcopy(r)
   rp['segments']=[]
   rp['destination']={'aisle':None,'approach':left_exit.copy(),'department':0,'floor':1}
   rp['alreadyNear']=True
  else:
   r=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}'])
   r['destination']['department']=0
   extend(r,pro_anchor.copy())
   rp=copy.deepcopy(r)
   extend(rp,left_exit.copy())
  k=['pro_zone:1','','','',start,step];put(k,hydrate(r,k,None))
  kp=['pickup:1','','','',start,step];put(kp,hydrate(rp,kp,None))
# Step 2 geometry updates on Floor 1 (idempotent):
# - Open passage y=682..726 between 1-2-1 and 1-14-2 to west-wall woodcut zone ("Распил")
# - Label 1-11-2 as «Уборка» (cleaning island 11:C)
f1=floors['1']
for dep_obj in f1['departments']:
 if dep_obj['dept']==2:
  for z_obj in dep_obj['zones']:
   if z_obj['id']=='1-2-1':
    z_obj['rect']=[1138.0,556.0,1394.0,682.0];z_obj['labelPoint']=[1266.0,619.0]
  dep_obj['rects']=[z_obj['rect'] for z_obj in dep_obj['zones']]
 elif dep_obj['dept']==14:
  for z_obj in dep_obj['zones']:
   if z_obj['id']=='1-14-2':
    z_obj['rect']=[1138.0,726.0,1394.0,814.0];z_obj['labelPoint']=[1266.0,770.0]
  dep_obj['rects']=[z_obj['rect'] for z_obj in dep_obj['zones']]
 elif dep_obj['dept']==11:
  for z_obj in dep_obj['zones']:
   if z_obj['id']=='1-11-2':
    z_obj['label']='Уборка';z_obj['hasConfirmedApproach']=True
woodcut_walk=[1420.0,705.0,1130.0,705.0,38.0]
if woodcut_walk not in f1['walkways']:f1['walkways'].append(woodcut_walk)
woodcut_block={'id':'woodcut','kind':'woodcut','label':'Распил','rect':[1045.0,595.0,1125.0,726.0],'labelPoint':[1085.0,660.5]}
f1['features']['blocks']=[b for b in f1['features']['blocks'] if b.get('id')!='woodcut']+[woodcut_block]
zones={(int(fl),d['dept']):d['zones'] for fl,f in floors.items() for d in f['departments']}
# Confirmed Floor 1 podium destinations (reusing existing verified walkway points; zero new geometry).
nav['zoneByAisle']['1:11:C']='1-11-2'
nav['podiumDestinations']={
 '9:PM:1':{'feature':'podium','service':'stock_podium:PM','note':'Сезонный подиум. Маршрут ведёт к подходу со стороны касс.'},
 '9:SZ:1':{'feature':None,'service':'stock_podium:SZ','note':'Подиум растений напротив левого входа (1 этаж). На карте отмечен подход.'},
 '11:C:1':{'feature':None,'service':'cleaning_island:1','zone':'1-11-2','note':'Островок «Уборка» (чистящие и моющие средства) — 1 этаж, между «Хранением» и «Скобяными изделиями».'},
}
# Update metadata for pickup:1 and service_woodcut:1
services['pickup:1'].update(
 name='Выдача интернет-заказов и самовывоз',
 menuLabel='Выдача интернет-заказов и самовывоз',
 category='pickup',
 aliases=['самовывоз','выдача заказов','выдача заказа','выдача товара','интернет-заказ','интернет заказ','получить заказ','получение заказа','пункт выдачи','забрать заказ','выдача интернет-заказов'],
 note='Выйдите через левый выход 1 этажа → поверните направо → пройдите вдоль «Отдела ПРО» (он по правую руку) и ещё ~5 м → поверните направо к зоне выдачи и самовывоза.',
 infoOnly=False,
)
services['service_woodcut:1'].pop('deptLink',None)
services['service_woodcut:1'].update(
 feature='woodcut',
 floor=1,
 category='woodcut',
 name='Распил',
 menuLabel='Распил · 1 этаж',
 aliases=['распил','резка дерева','распил дерева','резка дсп','резка лдсп','резка фанеры','резка пластика','распил листовых материалов','резка листовых материалов','распиловка','резка стекла'],
 note='Распил дерева, ДСП, ЛДСП, фанеры, пластика и листовых материалов — 1 этаж. Пройдите по проходу напротив отдела «Хранение» к левой стене (внутри зона расширяется в сторону «Столярных изделий»).',
 infoOnly=False,
)
# Re-emit pickup:1 routes with updated instruction text
for start in starts:
 for step in ['false','true']:
  if start=='left_entrance_f1':
   rp={'alreadyNear':True,'destination':{'aisle':None,'approach':left_exit.copy(),'department':0,'floor':1},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  else:
   rp=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}']);rp['destination']['department']=0;extend(rp,pro_anchor.copy());extend(rp,left_exit.copy())
  kp=['pickup:1','','','',start,step];put(kp,hydrate(rp,kp,None))
# Cleaning island 11:C -> direct turn at [1826.0, 735.0] to [1826.0, 676.0] (no U-turn via x=1700)
clean_jct=[1826.0,735.0]
clean_pt=[1826.0,676.0]
for start in starts:
 for step in ['false','true']:
  if start=='info_desk':
   rc={'alreadyNear':False,'destination':{'aisle':None,'approach':clean_pt.copy(),'department':11,'floor':1,'zone':'1-11-2'},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1907.0,1465.0],[1940.0,1480.0],[1940.0,735.0],clean_jct.copy(),clean_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif start=='right_entrance_f1':
   rc={'alreadyNear':False,'destination':{'aisle':None,'approach':clean_pt.copy(),'department':11,'floor':1,'zone':'1-11-2'},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1940.0,1525.0],[1940.0,735.0],clean_jct.copy(),clean_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif start=='left_entrance_f1':
   rc={'alreadyNear':False,'destination':{'aisle':None,'approach':clean_pt.copy(),'department':11,'floor':1,'zone':'1-11-2'},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1420.0,1525.0],[1420.0,735.0],clean_jct.copy(),clean_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif step=='false':
   rc=copy.deepcopy(ref['14:1::right_entrance_f2:false'])
   rc['segments'][-1]={'floor':1,'kind':'walk','points':[[1470.0,705.0],[1420.0,705.0],[1420.0,735.0],clean_jct.copy(),clean_pt.copy()]}
   rc['destination']={'aisle':None,'approach':clean_pt.copy(),'department':11,'floor':1,'zone':'1-11-2'}
   rc['alreadyNear']=False
  else:
   rc=copy.deepcopy(ref['14:1::right_entrance_f2:true'])
   rc['segments'][-1]={'floor':1,'kind':'walk','points':[[1465.0,580.0],[1420.0,580.0],[1420.0,735.0],clean_jct.copy(),clean_pt.copy()]}
   rc['destination']={'aisle':None,'approach':clean_pt.copy(),'department':11,'floor':1,'zone':'1-11-2'}
   rc['alreadyNear']=False
  kc=['cleaning_island:1','','','',start,step];put(kc,hydrate(rc,kc,'1-11-2'))
# Woodcut service ("Распил") -> [1130.0, 705.0] along verified west passage
wood_pt=[1130.0,705.0]
for start in starts:
 for step in ['false','true']:
  if start=='info_desk':
   rw={'alreadyNear':False,'destination':{'aisle':None,'approach':wood_pt.copy(),'department':0,'floor':1},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1907.0,1465.0],[1870.0,1480.0],[1420.0,1480.0],[1420.0,705.0],wood_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif start=='left_entrance_f1':
   rw={'alreadyNear':False,'destination':{'aisle':None,'approach':wood_pt.copy(),'department':0,'floor':1},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1420.0,1525.0],[1420.0,705.0],wood_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif start=='right_entrance_f1':
   rw={'alreadyNear':False,'destination':{'aisle':None,'approach':wood_pt.copy(),'department':0,'floor':1},'elevatorIsShortest':False,'floors':[1],'scope':'service','segments':[{'floor':1,'kind':'walk','points':[[1940.0,1525.0],[1940.0,735.0],[1420.0,735.0],[1420.0,705.0],wood_pt.copy()]}],'status':'ROUTE_AVAILABLE','stepFree':step=='true','transitionKind':None}
  elif step=='false':
   rw=copy.deepcopy(ref['1:1::right_entrance_f2:false'])
   rw['alreadyNear']=False
   rw['destination']={'aisle':None,'approach':wood_pt.copy(),'department':0,'floor':1}
   rw['segments'][-1]={'floor':1,'kind':'walk','points':[[1470.0,705.0],[1420.0,705.0],wood_pt.copy()]}
  else:
   rw=copy.deepcopy(ref['1:1::right_entrance_f2:true'])
   rw['alreadyNear']=False
   rw['destination']={'aisle':None,'approach':wood_pt.copy(),'department':0,'floor':1}
   rw['segments'][-1]={'floor':1,'kind':'walk','points':[[1465.0,580.0],[1420.0,580.0],[1420.0,705.0],wood_pt.copy()]}
  kw=['service_woodcut:1','','','',start,step];put(kw,hydrate(rw,kw,None))
for start in starts:
 for step in ['false','true']:
  rpm=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}']);extend(rpm,p.copy())
  kpm=['stock_podium:PM','','','',start,step];put(kpm,hydrate(rpm,kpm,None))
  if start=='left_entrance_f1':
   rsz=copy.deepcopy(ref[f'1:1::left_entrance_f1:{step}'])
   rsz['segments']=[{'floor':1,'kind':'walk','points':[left_exit.copy(),pro_anchor.copy()]}]
   rsz['destination']={'aisle':None,'approach':pro_anchor.copy(),'department':0,'floor':1}
   rsz['alreadyNear']=False
  else:
   rsz=copy.deepcopy(ref[f'checkouts_bank:1:{start}:{step}'])
   rsz['destination']['department']=0
   extend(rsz,pro_anchor.copy())
  ksz=['stock_podium:SZ','','','',start,step];put(ksz,hydrate(rsz,ksz,None))
# Consultation anchors are explicitly approximate, never a desk or stock address.
# Existing named polygons and passage endpoints are the only geometry inputs.
def dept_approach(dep,fl):
 return ref[f'{dep}:{fl}::info_desk:false']['destination']['approach'].copy()

def center_y(z):
 return (z['rect'][1]+z['rect'][3])/2

tile=zones[2,6][0];bath=zones[2,7][0]
assert tile['rect'][2]==bath['rect'][2] and tile['rect'][3]<=bath['rect'][1]
p_bath=[dept_approach(6,2)[0],776.0]
# The existing public tile approach lies on the shared aisle opposite the
# second-floor door display. Reuse its exact, tested walking traces; it is
# an approximate consultation landmark, not an asserted staff-desk location.
door_dep=next(d for d in floors['2']['departments'] if d['dept']==2)
assert door_dep['shortName']=='Двери' and len(door_dep['zones'])==1
joinery=door_dep['zones'][0];p_joinery=dept_approach(6,2)
assert tile['rect'][2]<p_joinery[0]<joinery['rect'][0]
assert max(tile['rect'][1],joinery['rect'][1])<=p_joinery[1]<=min(tile['rect'][3],joinery['rect'][3])
# Remove superseded services when rebuilding from an older public fixture.
superseded_services={'service_joinery_design:1','service_tile_design:2'}
nav['services']=[s for s in nav['services'] if s['id'] not in superseded_services]
for old_id in superseded_services:
 services.pop(old_id,None)
tile_aliases=['проект плитки','проектирование плитки','дизайн плитки','консультация плитка','проектный отдел плитка','проект напольной плитки','проект настенной плитки','проектирование настенной и напольной плитки','проект ванная комната','проектирование ванной комнаты']
projects=[
 ('service_bath_design:2','Проект ванная комната',6,2,tile['id'],p_bath,'Проектирование ванной комнаты и подбор плитки — в отделе «Плитка» (2 этаж), рядом с отделом «Сантехника».'),
 ('service_kitchen_design:2','Кухни',15,2,nav['directionZones']['2:15'],dept_approach(15,2),'Консультация по проектированию и установке кухонь — в отделе «Кухни» (2 этаж).'),
 ('service_storage_design:2','Хранение',14,2,nav['directionZones']['2:14'],dept_approach(14,2),'Консультация по системам хранения и гардеробным — в отделе «Хранение» (2 этаж).'),
 ('service_joinery_design:2','Столярные изделия',2,2,joinery['id'],p_joinery,'Консультация по столярным изделиям и дверям — на 2 этаже, в начале отдела «Двери» со стороны отдела «Плитка».')]
consult_only=[]
for sid,label,dep,fl,zone,approach,landmark in projects+consult_only:
 is_project=any(p[0]==sid for p in projects)
 if sid not in services:
  meta={
   'service_storage_design:2':('Проектная консультация по хранению',['проект хранения']),
   'service_joinery_design:2':('Проектная консультация по столярным изделиям',['проект столярных изделий']),
  }
  name,aliases=meta[sid]
  services[sid]={'id':sid,'name':name,'aliases':aliases,'deptLink':{'dept':dep,'floor':fl},'floor':fl,'feature':None,'infoOnly':False}
  nav['services'].append(services[sid])
 svc=services[sid];note=landmark
 svc.update(menuLabel=label,project=is_project,consultation=True,approximate=True,approach=approach,note=note,deptLink={'dept':dep,'floor':fl},
            projectPoint=dict(floor=fl,zone=zone,approach=approach,approximate=True,landmark=landmark))
 if sid=='service_bath_design:2':
  svc['name']='Проект ванная комната'
  svc['extraDepts']=[7]
  merged_aliases=list(svc.get('aliases') or [])
  for al in tile_aliases:
   if al not in merged_aliases: merged_aliases.append(al)
  svc['aliases']=merged_aliases
 for start in starts:
  for step in ['false','true']:
   k=[sid,'','','',start,step]
   approach_dep=6 if sid in ('service_joinery_design:2','service_bath_design:2') else dep
   r=copy.deepcopy(ref[f'{approach_dep}:{fl}::{start}:{step}'])
   r['destination']['department']=dep
   extend(r,approach);r=hydrate(r,k,zone);r['precision']='approximate-consultation'
   r['destination'].update(zone=zone,departmentName=names[fl,dep],approximate=True,service=sid)
   t=f'{label}, {fl} этаж. {note}';r['instructions'][-1]=t;r['stepsByFloor'][str(fl)][-1]=t
   put(k,r)
# Small Kitchens block: use the existing F2 south corridor, stopping at its west junction.
kitchen_zone=next(z for z in zones[2,15] if z['id']=='2-15-2')
kitchen_zone.update(label='Кухни · малая зона',hasConfirmedApproach=True)
nav['zoneByAisle']['2:15:C']=kitchen_zone['id']
nav['directionZones']['2:15:C']=kitchen_zone['id']
kitchen_approach=[1420.0,1340.0]
for start in starts:
 for step in ('false','true'):
  main=routes[json.dumps(['','15','2','',start,step],separators=(',',':'))]
  main['destination']['zone']='2-15-1'
  r=copy.deepcopy(main)
  points=r['segments'][-1]['points']
  if points[-2]==kitchen_approach: points.pop()
  else: points[-1]=kitchen_approach.copy()
  r['destination'].update(approach=kitchen_approach.copy(),zone=kitchen_zone['id'],aisle='C')
  note='Малая зона отдела «Кухни» (2 этаж).'
  r['instructions'][-1]=note
  r['stepsByFloor']['2'][-1]=note
  put(['','15','2','C',start,step],r)
cat['mapIndex']['zoneByAisle']=sample_zone
for lk,v in cat['mapIndex']['locations'].items():
 v['sampleOnly']=lk!='6:74'
catbytes=encode(cat);sha=hashlib.sha256(catbytes).hexdigest();version.update(id='demo-'+sha[:16],sha256=sha,planVersion=plan,routeSha256=hashlib.sha256(encode(routes)).hexdigest())
arts={'catalog.json':catbytes,'version.json':encode(version),'navigation.json':encode(nav),'routes.json':encode(routes)}
if __name__=='__main__':
 parser=argparse.ArgumentParser();parser.add_argument('--write',action='store_true');args=parser.parse_args()
 for k,b in arts.items():
  if args.write:(site/k).write_bytes(b)
  else:assert (site/k).read_bytes()==b,k
 print('PASS:',len(routes),'public routes;',len(sample_zone),'sample aisle anchors; reproducible manifest data')
