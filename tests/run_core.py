import sys; from ff import FF
b = FF(2836)
try:
    b.go("http://127.0.0.1:8377/tests/test.html"); print(b.js("return document.getElementById('out').textContent"))
    sys.exit(0 if b.js("return document.title") == "PASS" else 1)
finally: b.quit()
