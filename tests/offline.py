"""The website opens without a connection, and never keeps a private link."""
from ui import *
b = App()
try:
    ok("the service worker starts", b.until("navigator.serviceWorker.controller", 15))
    link = b.link(); b.go("about:blank"); b.go(link); b.wait("document.body.dataset.ready==='1'", 30); time.sleep(1)
    b.page("(async()=>{const out=[];for(const n of await caches.keys())for(const r of await (await caches.open(n)).keys())out.push(r.url);window.urls=out.join(' ')})();0"); urls = b.wait("(window.wrappedJSObject||window).urls", 10)
    ok("files are stored, the private link is not", "js/app.js" in urls and "nsec" not in urls and "ns=" not in urls, urls)
    SERVER.shutdown(); SERVER.server_close(); b.go("about:blank"); b.go(URL); ok("the app opens with the server gone", b.until("document.body.dataset.ready==='1'", 30)); ok("no code was refused", b.js("return document.getElementById('me').textContent").startswith("My places"))
finally: finish("OFFLINE", b)
sys.exit(bool(failures))
