import urllib.request
import urllib.error
import socket
import sys

sys.stdout.reconfigure(encoding='utf-8')

urls = [
    'http://127.0.0.1:8686/api/health-check',
    'http://10.10.13.33:8686/api/health-check',
    'http://118.69.41.95:8686/api/health-check',
    'http://127.0.0.1:5000/api/health-check',
    'http://localhost:8686/api/health-check'
]

print("=== CHECKING EKYC SERVER STATUS ===")
for url in urls:
    print(f"\n[+] Connecting to: {url}")
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'Antigravity-Diagnostic'})
        with urllib.request.urlopen(req, timeout=4) as resp:
            data = resp.read().decode('utf-8')
            print(f"    --> SUCCESS (Status {resp.status})")
            print(f"    --> Response: {data}")
    except urllib.error.HTTPError as e:
        print(f"    --> HTTP ERROR: {e.code} - {e.reason}")
    except urllib.error.URLError as e:
        print(f"    --> URL ERROR: {e.reason}")
    except socket.timeout:
        print("    --> TIMEOUT: Server did not respond within 4s")
    except Exception as e:
        print(f"    --> ERROR: {e}")
