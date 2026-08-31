import urllib.request
import urllib.error
import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

host = "http://118.69.41.95:8686"
endpoints = [
    "/api/health-check",
    "/health",
    "/",
    "/api/ekyc/frontID"
]

print(f"=== KIỂM TRA STATUS HTTP 200 TRÊN SERVER: {host} ===")

for ep in endpoints:
    url = f"{host}{ep}"
    print(f"\n[+] Testing GET {url} (timeout 5s)...")
    start = time.time()
    try:
        req = urllib.request.Request(
            url,
            headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Accept': 'application/json, text/plain, */*'
            }
        )
        with urllib.request.urlopen(req, timeout=5) as resp:
            elapsed = time.time() - start
            body = resp.read().decode('utf-8', errors='ignore')
            print(f"    --> [OK] HTTP STATUS: {resp.status} (Thành công trong {elapsed:.2f}s)")
            print(f"    --> Response Body: {body[:300]}")
    except urllib.error.HTTPError as e:
        elapsed = time.time() - start
        body = e.read().decode('utf-8', errors='ignore') if hasattr(e, 'read') else ''
        print(f"    --> [HTTP ERROR]: Status {e.code} ({e.reason}) (sau {elapsed:.2f}s)")
        print(f"    --> Body: {body[:300]}")
    except urllib.error.URLError as e:
        elapsed = time.time() - start
        print(f"    --> [URL ERROR]: {e.reason} (sau {elapsed:.2f}s)")
    except socket.timeout:
        print("    --> [TIMEOUT]: Server không phản hồi trong 5s (Bị treo)")
    except Exception as e:
        print(f"    --> [ERROR]: {e}")
