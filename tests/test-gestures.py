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
