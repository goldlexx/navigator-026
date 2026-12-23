"""Reproduce the synthetic routes from public-only inputs with no real store geometry."""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[1]
nav=json.loads((root/'site/navigation.json').read_text())
points=json.loads((root/'scripts/route-points.json').read_text())
names={str(d['dept']):d['shortName'] for f in nav['floors'].values() for d in f['departments']}
services={s['id']:s for s in nav['services']}
def unique(points):
 out=[]
 for p in points:
  p=list(p)
  if not out or p!=out[-1]: out.append(p)
 return out
def walk(a,b):
 def to_spine(p):
  x,y=p
  if y==450:return [p]
  via=min([350,950],key=lambda v:abs(v-x))
  return unique([p,[via,y],[via,450]])
 if a[1]==b[1]==875:return unique([a,b])
 return unique(to_spine(a)+list(reversed(to_spine(b))))
def build(q):
 st=next(s for s in nav['starts'] if s['id']==q['start'])
 if q.get('service'):
  floor,x,y=points['service'][q['service']];dest=[x,y];destname=services[q['service']].get('label',q['service'])
 else:
  dep,fl=q['department'],q['floor'];t=nav['departmentDestinations'][f'{dep}:{fl}'];floor=t['floor']
  dest=points['aisle'].get(f'{dep}:{fl}:{q.get("aisle","")}',t['approach']);destname=names[dep]
 a=[st['x'],st['y']];first=st['floor'];lift=q['stepFree']=='true';segs=[]
 if floor==first:
  if a!=dest:segs.append({'kind':'walk','floor':floor,'points':walk(a,dest)})
 else:
  connector=[1240,450] if lift else [60,450]
  if a!=connector:segs.append({'kind':'walk','floor':first,'points':walk(a,connector)})
  kind='elevator' if lift else ('travelator_up' if floor>first else 'travelator_down')
  segs.append({'kind':kind,'floor':first,'toFloor':floor,'from':connector,'to':connector,'label':'Лифт' if lift else 'Траволатор'})
  if connector!=dest:segs.append({'kind':'walk','floor':floor,'points':walk(connector,dest)})
 r={'status':'ROUTE_AVAILABLE','floors':[first] if first==floor else [first,floor], 'alreadyNear':first==floor and a==dest,'elevatorIsShortest':False,'destination':{'floor':floor,'approach':dest},'segments':segs,'start':st['id'],'startLabel':st['label'],'stepFree':lift}
 if q.get('service'):r['scope']='service'
 else:
  r['scope']='department';r['destination'].update(department=int(q['department']),departmentName=destname)
  if q.get('aisle'):r['destination']['aisle']=int(q['aisle']);r['precision']='aisle'
  else:r['precision']='department'
 steps=[]; by={}
 for seg in segs:
  fl=str(seg['floor'])
  if seg['kind']=='walk':t='Следуйте по линии на демонстрационной карте.'
  else:
   r['transitionKind']=seg['kind'];t=f'Перейдите на {seg["toFloor"]} этаж: '+('лифт.' if seg['kind']=='elevator' else 'траволатор.')
  steps.append(t);by.setdefault(fl,[]).append(t)
 t=f'Цель: {destname}, {floor} этаж.'
 if q.get('aisle'):t+=f' Аллея {q["aisle"]}.'
 steps.append(t);by.setdefault(str(floor),[]).append(t);r['instructions']=steps;r['stepsByFloor']=by
 return r
routes={}
targets=[dict(zip(('department','floor'),k.split(':'))) for k in nav['departmentDestinations']]+[dict(zip(('department','floor','aisle'),k.split(':'))) for k in points['aisle']]+[{'service':k} for k in points['service']]
for t in targets:
 for s in nav['starts']:
  for stepfree in ['true','false']:
   q={**t,'start':s['id'],'stepFree':stepfree}
   key=json.dumps([q.get(k,'') for k in ('service','department','floor','aisle','start','stepFree')],ensure_ascii=False,separators=(',',':'))
   routes[key]=build(q)
expected=json.loads((root/'site/routes.json').read_text())
assert routes==expected, 'Generated synthetic routes differ'
print('PASS: independently reproduced',len(routes),'public routes')
