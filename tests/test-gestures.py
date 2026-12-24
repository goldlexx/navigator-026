"""Public-fixture touchscreen regression; optional CHROMIUM executable, GESTURE_SITE baseline override.
CDP input is browser-native synthetic touch, not a physical digitizer or a frame-rate benchmark.
"""
import functools, json, math, os, pathlib, threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright
site = os.environ.get("GESTURE_SITE", str(pathlib.Path(__file__).resolve().parents[1] / "site"))
class Quiet(SimpleHTTPRequestHandler):
    def log_message(self, *args): pass
server = ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=site))
threading.Thread(target=server.serve_forever, daemon=True).start()
def run():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM"),args=[
            "--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-angle=swiftshader"])
        page=browser.new_page(viewport={"width":390,"height":844},is_mobile=True,has_touch=True,reduced_motion="reduce")
        errors=[];page.on("pageerror",lambda e: errors.append(str(e)))
        page.goto(f"http://127.0.0.1:{server.server_port}/")
        page.wait_for_function("window.__nav3d?.active && window.__nav3d?.visibleLabels > 0",timeout=60000)
        cdp=page.context.new_cdp_session(page)
        def touch(kind, pts):
            cdp.send("Input.dispatchTouchEvent",{"type":kind,"touchPoints":[
                {"x":x,"y":y,"id":n,"radiusX":2,"radiusY":2} for n,x,y in pts]})
        def state():
            page.wait_for_timeout(250)
            a=page.evaluate("window.__nav3d")
            return math.dist(a["cameraPos"],a["cameraTarget"]),a
        def screen():
            return page.evaluate("() => [visualViewport.scale,scrollX,scrollY,document.querySelector('#result').hidden]")
        # The old test checked distance only. Check the floor feature originally
        # under an off-axis pinch, including alternating pointer updates and wobble.
        anchorJs="""async ([cx,cy,xyz])=>{
          const T=await import('./vendor/three/three.module.js'), v=window.__nav3d;
          const r=document.querySelector('canvas').getBoundingClientRect();
          let p={left:0,top:0,width:r.width,height:r.height};
          if(v.floorMode==='both') p=Object.values(v.splitPanes).find(p=>cx>=r.x+p.left&&cx<=r.x+p.left+p.width&&cy>=r.y+p.top&&cy<=r.y+p.top+p.height);
          const cam=new T.PerspectiveCamera(36,p.width/p.height,.5,570);
          cam.position.fromArray(v.cameraPos);cam.lookAt(new T.Vector3(...v.cameraTarget));cam.updateMatrixWorld(true);
          if(xyz){const q=new T.Vector3(...xyz).project(cam);return [r.x+p.left+(1+q.x)*p.width/2,r.y+p.top+(1-q.y)*p.height/2]}
          const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2((cx-r.x-p.left)*2/p.width-1,1-(cy-r.y-p.top)*2/p.height),cam);
          return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),0),new T.Vector3()).toArray();
        }"""
        cx,cy=page.evaluate("""()=>{const r=document.querySelector('canvas').getBoundingClientRect();return [Math.round(r.x+r.width*.65),Math.round(r.y+r.height*.54)]}""")
        _,base=state()
        xyz=page.evaluate(anchorJs,[cx,cy,None]);errors_px=[]
        touch("touchStart",[(1,cx-25,cy),(2,cx+25,cy)])
        for k in range(1,9):
            wobble=1 if k%2 else -1
            touch("touchMove",[(1,cx-25-3*k,cy-wobble),(2,cx+25+3*k,cy+wobble)])
            _,a=state()
            projected=page.evaluate(anchorJs,[cx,cy,xyz])
            errors_px.append(round(math.dist(projected,[cx,cy]),2))
        touch("touchEnd",[])
        page.wait_for_timeout(450)
        tail=math.dist(page.evaluate(anchorJs,[cx,cy,xyz]),[cx,cy])
        print(json.dumps({"offAxisPinchDriftPx":errors_px,"settledDriftPx":round(tail,2)}),flush=True)
        assert max(errors_px+[tail])<2.0, "stationary pinch midpoint must hold chosen ground landmark within 2 CSS px"
        # Mouse and touch share a camera but must not share a pending transform.
        beforewheel,_=state();page.mouse.move(cx,cy);page.mouse.wheel(0,-120);page.wait_for_timeout(200)
        afterwheel,_=state()
        if afterwheel>=beforewheel*.99:
            page.mouse.wheel(0,-240);page.wait_for_timeout(200)
            afterwheel,_=state()
        assert afterwheel<beforewheel*.99, f"wheel did not zoom: {beforewheel} -> {afterwheel}"
        # Independent native pointer events, not one perfectly synchronized batch.
        xyz=page.evaluate(anchorJs,[cx,cy,None]);asym=[]
        touch("touchStart",[(1,cx-30,cy),(2,cx+30,cy)])
        for k in range(1,5):
            for left,right in [(30+4*k,30+4*(k-1)),(30+4*k,30+4*k)]:
                touch("touchMove",[(1,cx-left,cy),(2,cx+right,cy)])
                state();projected=page.evaluate(anchorJs,[cx,cy,xyz])
                asym.append(math.dist(projected,[cx+(right-left)/2,cy]))
        assert max(asym)<2, "staggered pointer updates broke midpoint anchoring"
        # End only the right finger; move the survivor, then land a new second finger.
        d0,p0=state();touch("touchEnd",[(2,cx+46,cy)]);d1,p1=state()
        assert math.dist(p0["cameraTarget"],p1["cameraTarget"])<.05 and abs(d1-d0)<.1
        touch("touchMove",[(1,cx-40,cy+4)]);d2,p2=state()
        touch("touchStart",[(3,cx+40,cy+4)]);d3,p3=state()
        assert math.dist(p2["cameraTarget"],p3["cameraTarget"])<.05 and abs(d2-d3)<.1
        ref=page.evaluate(anchorJs,[cx,cy+4,None])
        touch("touchMove",[(1,cx-44,cy+4),(3,cx+44,cy+4)]);state()
        transition=math.dist(page.evaluate(anchorJs,[cx,cy+4,ref]),[cx,cy+4])
        assert transition<2
        print(json.dumps({"twoOneTwoDriftPx":round(transition,2)}),flush=True)
        # Native CDP handles cancellation of both contacts and subsequent input.
        cancelled,_=state();touch("touchCancel",[])
        touch("touchStart",[(1,cx,cy)]);touch("touchMove",[(1,cx+12,cy)])
        touch("touchEnd",[]);aftercancel,post=state()
        assert abs(cancelled-aftercancel)/cancelled<.025 and screen()==[1,0,0,True]
        print(json.dumps({"staggeredMaxPx":round(max(asym),2),"wheelDistance":[beforewheel,afterwheel],"zoomAfterCancelPan":[cancelled,aftercancel]}),flush=True)
        page.reload();page.wait_for_function("window.__nav3d?.visibleLabels > 0 && window.__nav3d?.active")
        x,y,direction=page.evaluate("""() => {
          for (const el of document.querySelectorAll('.map3d-label')) {
            let r=el.getBoundingClientRect(), x=Math.round(r.x+r.width/2),y=Math.round(r.y+r.height/2);
            if(y<170||y>650||document.elementFromPoint(x,y)!==el) continue;
            for(let s of [1,-1]) if(x+90*s>10&&x+90*s<380&&document.elementFromPoint(x+44*s,y)?.tagName==='CANVAS') return [x,y,s];
          } throw Error('No visible label with adjacent open map');
        }""")
        before,a=state();initial=screen()
        touch("touchStart",[(1,x,y),(2,x+44*direction,y)])
        distances=[]
        for k in range(1,9):
            touch("touchMove",[(1,x,y),(2,x+(44+5*k)*direction,y)])
            distances.append(state()[0])
        touch("touchEnd",[]);after,b=state()
        report={"touchStartOnLabel":True,"initialDistance":before,"pinchedDistance":after,"viewportBefore":initial,"viewportAfter":screen()}
        # Keep the second contact down at a fixed location while moving the first (no accidental tap).
        report["spreadSamples"]=[round(d,2) for d in distances]
        page.set_viewport_size({"width":390,"height":819})
        resized,_=state();report["afterHeightOnlyResize"]=resized
        center=(196,410)
        def twist(theta):
            dx,dy=50*math.cos(theta),50*math.sin(theta)
            return [(1,center[0]-dx,center[1]-dy),(2,center[0]+dx,center[1]+dy)]
        def azimuth(diag):
            return math.atan2(diag["cameraPos"][0]-diag["cameraTarget"][0],diag["cameraPos"][2]-diag["cameraTarget"][2])
        touch("touchStart",twist(0))
        for k in range(1,11):touch("touchMove",twist(-k*.032))
        touch("touchEnd",[]);_,rotated=state()
        report["twistRadians"]=abs(azimuth(rotated)-azimuth(b))
        touch("touchStart",[(1,170,400)])
        for k in range(1,7):touch("touchMove",[(1,170+5*k,400)])
        touch("touchEnd",[]);_,panned=state()
        report["panDistance"]=math.dist(rotated["cameraTarget"],panned["cameraTarget"])
        # Reverse pinch; browser zoom and document scroll must not change.
        touch("touchStart",[(1,145,410),(2,240,410)])
        for k in range(1,9):touch("touchMove",[(1,145+3*k,410),(2,240-3*k,410)])
        touch("touchEnd",[]);out,_=state()
        report["zoomOutDistance"]=out
        page.locator("#toggle-view").click()
        svg=page.locator("#map-svg-v9")
        def width():return float(svg.get_attribute("viewBox").split()[2])
        w=width();touch("touchStart",[(1,145,420),(2,240,420)])
        for k in range(1,9):touch("touchMove",[(1,145-3*k,420),(2,240+3*k,420)])
        touch("touchEnd",[]);report["svgWidthBeforeAfter"]=[w,width()]
        def svgpt(x,y,world=None):
            return svg.evaluate("""(el,[x,y,p])=>{let m=el.getScreenCTM();let q=p?new DOMPoint(...p).matrixTransform(m):new DOMPoint(x,y).matrixTransform(m.inverse());return [q.x,q.y]}""",[x,y,world])
        anchor=svgpt(cx,cy);drift2=[]
        touch("touchStart",[(1,cx-24,cy),(2,cx+24,cy)])
        for k in range(1,6):
            touch("touchMove",[(1,cx-24-3*k,cy),(2,cx+24+3*k,cy)])
            drift2.append(math.dist(svgpt(cx,cy,anchor),[cx,cy]))
        touch("touchEnd",[]);report["svgMaxAnchorDriftPx"]=round(max(drift2),2)
        assert max(drift2)<1, "2D pinch must preserve off-centre anchor"
        fallback_screen=screen()
        page.reload();page.wait_for_function("window.__nav3d?.visibleLabels > 0 && window.__nav3d?.active")
        tap=page.evaluate("""() => {
          for(const el of document.querySelectorAll('.label-dept-v9')) {
            const r=el.getBoundingClientRect(), x=r.x+r.width/2,y=r.y+r.height/2;
            if(document.elementFromPoint(x,y)===el) return [x,y,el.textContent];
          } throw Error('No visible department for tap');
        }""")
        touch("touchStart",[(1,tap[0],tap[1])]);touch("touchEnd",[])
        page.wait_for_function("!document.querySelector('#result').hidden")
        report["departmentTap"]=tap[2]
        report["errors"]=errors;print(json.dumps(report),flush=True)
        assert abs(resized-after)/after<.03, "height-only resize reset the camera"
        assert all(.75 < q/p <= 1.015 for p,q in zip([before]+distances,distances)), "non-smooth pinch"
        assert after<before*.85 and out>after*1.1, "touch pinch failed to zoom"
        assert report["twistRadians"]>.12 and report["panDistance"]>.5, "rotation or pan failed"
        assert w>report["svgWidthBeforeAfter"][1]*1.1 and fallback_screen==initial and report["viewportAfter"]==initial and not errors
        browser.close()
try:run()
finally:server.shutdown()
