"""The rules in web/js/core.js."""
import os, sys
os.environ["PHOTO_CHECK"] = "true"      # its rules are tested even while it is switched off
from ui import ROOT
from ff import FF
b = FF()
try:
    b.go(ROOT + "/tests/test.html"); b.wait("document.title==='PASS'||document.title==='FAIL'", 15)
    print(b.js("return document.getElementById('out').textContent")); sys.exit(b.js("return document.title") != "PASS")
finally: b.quit()
