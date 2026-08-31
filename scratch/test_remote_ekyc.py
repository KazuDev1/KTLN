import urllib.request
import urllib.error
import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

host = "http://118.69.41.95:8686"
endpoints = [
    "/",
    "/api",
    "/api/health-check",
    "/health",
    "/docs"
]

print(f"=== TESTING REMOTE EKYC SERVER ({host}) ===")
for ep in endpoints:
    url = f"{host}{ep}"
    print(f"\n[+] Testing GET {url} ...")
    start = time.time()
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
        with urllib.request.urlopen(req, timeout=15) as resp:
            elapsed = time.time() - start
            body = resp.read().decode('utf-8', errors='ignore')
            print(f"    --> SUCCESS {resp.status} (in {elapsed:.2f}s)")
            print(f"    --> Response: {body[:300]}")
    except urllib.error.HTTPError as e:
        elapsed = time.time() - start
        body = e.read().decode('utf-8', errors='ignore') if hasattr(e, 'read') else ''
        print(f"    --> HTTP {e.code} ({e.reason}) (in {elapsed:.2f}s): {body[:200]}")
    except urllib.error.URLError as e:
        elapsed = time.time() - start
        print(f"    --> URL Error: {e.reason} (in {elapsed:.2f}s)")
    except socket.timeout:
        print(f"    --> TIMEOUT (>15s)")
    except Exception as e:
        print(f"    --> Error: {e}")
