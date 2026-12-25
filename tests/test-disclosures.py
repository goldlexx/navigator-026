"""Run: CHROMIUM=/path/to/chrome python tests/test-disclosures.py. Optional DISCLOSURE_SHOTS output directory."""
import os,pathlib,threading,functools,json
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
out = pathlib.Path(os.environ['DISCLOSURE_SHOTS']) if os.environ.get('DISCLOSURE_SHOTS') else None
if out: out.mkdir(parents=True, exist_ok=True)
root = pathlib.Path(__file__).resolve().parents[1] / 'site'
class Q(SimpleHTTPRequestHandler):
 def log_message(self,*a):pass
server=ThreadingHTTPServer(('127.0.0.1',0),functools.partial(Q,directory=root))
threading.Thread(target=server.serve_forever,daemon=True).start()
def state(p,selector):
 return p.locator(selector).evaluate("""e=>{const r=e.getBoundingClientRect(), l=e.closest('#service-list')?.getBoundingClientRect();const hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return {visible:(!l||(r.top>=l.top&&r.bottom<=l.bottom))&&r.top>=0&&r.bottom<=innerHeight,hit:e===hit||e.contains(hit),rect:[r.top,r.bottom],surface:l&&[l.top,l.bottom],hitNode:hit?.outerHTML.slice(0,100)}}""")
results=[]
with sync_playwright() as pw:
 br=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader','--no-proxy-server'])
 for w,h in [(390,844),(320,568),(568,320),(1440,900)]:
  p=br.new_page(viewport={'width':w,'height':h},has_touch=True); errs=[];p.on('pageerror',lambda e:errs.append(str(e)))
  p.goto(f'http://127.0.0.1:{server.server_port}/?fallback=1')
  p.wait_for_function("!document.getElementById('zoom-in').disabled")
  p.locator('#services-menu > summary').tap()
  p.locator('#service-list [data-service="customer_service:1"]').tap()
  p.locator('#result').wait_for()
  p.locator('#services-menu > summary').tap()
  p.locator('#project-group > summary').tap()
  p.wait_for_timeout(150)
  checks=[state(p,f'#project-group button:nth-child({i})') for i in range(1,5)]
  if out: p.screenshot(path=str(out/f'{w}-project.png'))
  row={'size':[w,h],'project':checks}
  choices=p.locator('#project-group button').all_inner_texts();assert choices==['Проект ванная комната','Кухни','Хранение','Столярные изделия']
  assert all(i['visible'] and i['hit'] for i in checks), checks
  box=p.locator('#service-list'); tree=box.locator('details > summary').all_inner_texts()
  assert tree==['Проектные отделы и консультации','Кассы','Лифт и траволаторы','Справочно (без маршрута)'],tree
  # Target last disclosure with touch after scrolling down; options have to be hit-testable above result.
  # Drag up within the native scroll container, and release on a target.
  cdp=p.context.new_cdp_session(p)
  def touch(kind, xy=None):
   points=[] if xy is None else [dict(x=xy[0],y=xy[1],id=81,radiusX=4,radiusY=4,force=1)]
   cdp.send('Input.dispatchTouchEvent',dict(type=kind,touchPoints=points))
  if (w,h)==(568,320):
   bounds=box.bounding_box();x=bounds['x']+bounds['width']/2;y=bounds['y']+bounds['height']-22
   before=box.evaluate('e=>e.scrollTop');touch('touchStart',(x,y))
   for j in range(1,11):
    touch('touchMove',(x,y-j*13));p.wait_for_timeout(24)
   touch('touchEnd');p.wait_for_timeout(260)
   after=box.evaluate('e=>e.scrollTop');assert after>before+45 and p.evaluate('scrollY')==0,(before,after)
   row['touchScroll']={'before':before,'after':after,'window':p.evaluate('scrollY')}
   # Scroll to the bottommost group with a second thumb flick if necessary.
   for _ in range(2):
    if state(p,'#services-travelators > summary')['hit']: break
    touch('touchStart',(x,y))
    for j in range(1,11):
     touch('touchMove',(x,y-j*13));p.wait_for_timeout(24)
    touch('touchEnd');p.wait_for_timeout(180)
   assert state(p,'#services-travelators > summary')['hit']
  s=p.locator('#group-transfers > summary');s.tap();p.wait_for_timeout(120)
  last=[state(p,f'#services-travelators button:nth-child({i})') for i in [1,2]];assert all(i['visible'] and i['hit'] for i in last),last
  row['lower']=last;assert not p.locator('#project-group').evaluate('e=>e.open')
  p.locator('#services-checkouts_bank > summary').tap();p.wait_for_timeout(100)
  bank=[state(p,f'#services-checkouts_bank button:nth-child({i})') for i in [1,2]];assert all(i['visible'] and i['hit'] for i in bank),bank
  if out: p.screenshot(path=str(out/f'{w}-cashiers.png'))
  p.locator('#services-checkouts_bank button:nth-child(2)').tap()
  p.wait_for_function("document.querySelector('#result').innerText.includes('2 этаж') && !document.querySelector('#services-menu').open")
  row['cashiers']=bank
  p.locator('#services-menu > summary').focus();p.keyboard.press('Enter')
  proj=p.locator('#project-group > summary');proj.focus();p.keyboard.press('Space');p.wait_for_timeout(100)
  p.keyboard.press('Escape');assert not p.locator('#project-group').evaluate('e=>e.open') and proj.evaluate('e=>e===document.activeElement')
  p.keyboard.press('Escape');assert not p.locator('#services-menu').evaluate('e=>e.open') and p.locator('#services-menu > summary').evaluate('e=>e===document.activeElement')
  # Lower result-card disclosure must reveal useful text, not expand behind the fold.
  steps=p.locator('#result .v9-route-steps > summary')
  steps.wait_for(state='attached')
  steps.scroll_into_view_if_needed();steps.tap();p.wait_for_timeout(170)
  reveal=p.locator('#result .v9-route-steps').evaluate("""d=>{
    const f=d.closest('#result').getBoundingClientRect(), a=d.firstElementChild.getBoundingClientRect(),
      b=d.querySelector('li').getBoundingClientRect(), y=Math.min(b.bottom-1,f.bottom-4);
    return {open:d.open, summaryVisible:a.top>=f.top-1 && a.bottom<=f.bottom+1,
      firstItemVisible:y>b.top && d.contains(document.elementFromPoint((b.left+b.right)/2,y)), pageScroll:scrollY};
  }""")
  assert reveal==dict(open=True,summaryVisible=True,firstItemVisible=True,pageScroll=0),reveal
  row['resultDisclosure']=reveal
  p.locator('#restart-session').click()
  p.wait_for_timeout(100)
  anchor=p.locator('#map-svg-v9 g[aria-label="Центр обслуживания клиентов, 1 этаж"] text').evaluate('e=>[+e.getAttribute("x"),+e.getAttribute("y")]')
  assert anchor==[2126,1533],anchor
  row['center2D']=anchor
  if w in (390,1440):
   p.goto(f'http://127.0.0.1:{server.server_port}/')
   p.wait_for_function("window.__nav3d?.active && window.__nav3d?.visibleLabels > 0", timeout=60000)
   p.wait_for_timeout(450)
   # Re-project the centre from the public pavilion footprint, not the label's chosen DOM coordinates.
   center_error=p.evaluate("""async() => {
    const THREE=await import('./vendor/three/three.module.js'), n=await (await fetch('./navigation.json')).json();
    const [l,t,r,b]=n.floors['1'].features.customer_service.rect, d=window.__nav3d;
    const host=document.querySelector('#map-3d-host').getBoundingClientRect();
    const camera=new THREE.PerspectiveCamera(36,host.width/host.height,0.5,570);
    camera.position.fromArray(d.cameraPos); camera.lookAt(...d.cameraTarget); camera.updateMatrixWorld();
    const anchor=new THREE.Vector3(((l+r)/2-1715)*.05,3.1,((t+b)/2-1035)*.05).project(camera);
    const el=document.querySelector('button[aria-label="Центр обслуживания клиентов"]');
    if(getComputedStyle(el).visibility!=='visible') throw Error('COK label not visible');
    const box=el.getBoundingClientRect();
    return Math.hypot(box.x+box.width/2-(host.x+(anchor.x+1)*host.width/2),
       box.y+box.height/2-(host.y+(1-anchor.y)*host.height/2));
   }""")
   assert center_error<1,center_error
   row['center3DErrorPx']=round(center_error,3);
   if out: p.screenshot(path=str(out/f'{w}-3d-center.png'))

  assert not errs,errs
  results.append(row); print(json.dumps(row,ensure_ascii=False),flush=True);p.close()
 br.close()
server.shutdown()
