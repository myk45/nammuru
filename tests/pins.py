"""Photo thumbnails on the map: they shrink, join and turn into numbers when zooming out, and open places when tapped."""
from ui import *
a = App(PHONE)
pins = lambda: a.js("return [...document.querySelectorAll('.pin')].map(p=>[p.className.match(/large|small|number/)[0],+(p.innerText||1),Math.round(p.getBoundingClientRect().x),Math.round(p.getBoundingClientRect().y)])")
def zoom(z, lon=ROAD[0], lat=ROAD[1]): a.page("__sk.map.jumpTo({center:[%f,%f],zoom:%f});0" % (lon, lat, z)); time.sleep(.6)
sizes = lambda: {p[0] for p in pins()}
try:
    ok("no photos, no pins", pins() == [])
    a.tap_road(); a.press("Own this"); a.has("You own this"); a.report("Pothole"); a.has("Current issues (1)")
    ok("a report puts its photo on the map", a.until("document.querySelector('.pin.large img')?.naturalWidth>0", 10), pins()); a.report("Garbage"); a.has("Current issues (2)"); ok("two problems in one place share a pin", a.until("document.querySelector('.pin .count')?.textContent==='2'", 5) and len(pins()) == 1, pins())
    # Twelve more places, 60 m to 5 km away, all showing the photo that was just uploaded.
    a.page("""(()=>{const T=NostrTools,ns='streetkeeper-%s',img=[...__sk.records.values()].find(r=>r.img).img,sk=T.generateSecretKey(),now=Math.floor(Date.now()/1000);
      const at=[[.0006,0],[.0012,.0004],[.002,-.001],[-.003,.002],[.005,.004],[-.006,-.003],[.01,.01],[.0104,.0102],[-.012,.011],[.02,-.02],[-.03,.02],[.04,.03]];
      const all=at.map(([x,y],i)=>T.finalizeEvent(JSON.parse(JSON.stringify({kind:30078,created_at:now-60-i,tags:[['d',ns+':upd:way/'+(900+i)+':1'],['t',ns],['g',__sk.core.geohash(%f+y,%f+x,4)]],
        content:JSON.stringify({v:2,type:'update',place:'way/'+(900+i),title:'Test '+i,lat:%f+y,lon:%f+x,issues:['Garbage'],text:'',img})})),sk));
      for(const u of %s){const w=new WebSocket(u);w.onopen=()=>all.forEach(e=>w.send(JSON.stringify(['EVENT',e])))}})();0""" % (NS, ROAD[1], ROAD[0], ROAD[1], ROAD[0], str([r.url for r in RELAYS])))
    a.js("document.querySelector('#sheet button[aria-label=Close],#sheet .close')?.click()"); zoom(12); a.until("[...document.querySelectorAll('.pin')].reduce((n,p)=>n+(+p.innerText||1),0)===14", 15)
    total = lambda: sum(p[1] for p in pins()); far = len(pins())
    ok("zoomed out they are small and joined", sizes() == {"small"} and far < 13 and total() == 14, pins()); a.shoot("m12")
    zoom(16.5); near = pins(); a.shoot("m16"); ok("zoomed in they are large", sizes() == {"large"}, near)
    apart = lambda ps, d: all(max(abs(p[2] - q[2]), abs(p[3] - q[3])) >= d for i, p in enumerate(ps) for q in ps[:i])
    zoom(14); ok("photos never cover each other", sizes() == {"small"} and apart(pins(), 38), pins()); a.shoot("m14")
    zoom(10); ok("far out only numbers are left", sizes() == {"number"} and total() == 14 and not a.js("return document.querySelectorAll('.pin img').length"), pins()); a.shoot("m10"); zoom(7); ok("and then nothing", pins() == [])
    zoom(12); before = len(pins()); a.page("__sk.map.panBy([15,10],{duration:0});0"); time.sleep(.5); ok("dragging does not regroup them", len(pins()) == before and total() == 14)
    a.js("[...document.querySelectorAll('.pin')].find(p=>+p.innerText>1).click()"); ok("tapping a group zooms in", a.page_until("__sk.map.getZoom()>12.5", 5) and a.js("return document.getElementById('sheet').hidden"))
    zoom(16.5); a.js("[...document.querySelectorAll('.pin')].find(p=>p.innerText==='2').click()"); ok("tapping a photo opens its place", a.has("Current issues (2)"))
    a.resolve(); a.has("Resolved (1)"); a.resolve(); a.has("No current issues"); ok("a fixed place loses its photo", a.until("![...document.querySelectorAll('.pin')].some(p=>/Main|2/.test(p.innerText))", 5) and a.js("return ![...document.querySelectorAll('.pin')].some(p=>!/Test/.test(p.title)&&!/problem/.test(p.title))"), a.js("return [...document.querySelectorAll('.pin')].map(p=>p.title)"))
    SERVER.photos.clear(); a.js("caches.keys().then(k=>k.forEach(n=>caches.delete(n)))"); fresh = App(PHONE); zoom_ = fresh.page("__sk.map.jumpTo({center:[%f,%f],zoom:14});0" % (ROAD[0], ROAD[1]))
    ok("a photo that will not load becomes a number", fresh.until("document.querySelectorAll('.pin.number').length>0&&!document.querySelector('.pin img')", 15)); fresh.quit()
finally: finish("PINS", a)
sys.exit(bool(failures))
