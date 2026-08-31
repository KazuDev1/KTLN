import urllib.request
import urllib.error
import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

host = "http://118.69.41.95:8686"
print(f"=== KIỂM TRA SERVER EKYC: {host} ===")

# 1. Test TCP Port Connection
print("\n1. Kiểm tra cổng mạng TCP (118.69.41.95:8686)...")
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(5)
try:
    start_tcp = time.time()
    s.connect(('118.69.41.95', 8686))
    elapsed_tcp = time.time() - start_tcp
    print(f"   --> [OK] TCP Connection THÀNH CÔNG! (Thời gian kết nối: {elapsed_tcp:.2f}s) - Server đang MỞ cổng 8686.")
    s.close()
except socket.timeout:
    print("   --> [FAIL] TIMEOUT: Cổng 8686 không phản hồi trong 5s.")
except ConnectionRefusedError:
    print("   --> [FAIL] CONNECTION REFUSED: Máy chủ từ chối kết nối cổng 8686.")
except Exception as e:
    print(f"   --> [FAIL] Lỗi TCP: {e}")

# 2. Test HTTP Requests
endpoints = [
    ("GET", "/api/health-check"),
    ("GET", "/"),
    ("GET", "/health"),
    ("GET", "/docs"),
    ("POST", "/api/ekyc/frontID"),
    ("POST", "/api/ekyc/detection"),
]

print("\n2. Kiểm tra các HTTP Endpoints (Timeout 20s)...")
for method, ep in endpoints:
    url = f"{host}{ep}"
    print(f"\n[+] {method} {url} ...")
    start = time.time()
    try:
        req = urllib.request.Request(
            url,
            method=method,
            headers={
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
                'Accept': '*/*',
                'Connection': 'close'
            }
        )
        if method == "POST":
            req.data = b""  # Empty post body to test API routing
            req.add_header('Content-Type', 'application/x-www-form-urlencoded')

        with urllib.request.urlopen(req, timeout=20) as resp:
            elapsed = time.time() - start
            body = resp.read().decode('utf-8', errors='ignore')
            print(f"    --> [OK] HTTP Status: {resp.status} (Phản hồi sau: {elapsed:.2f}s)")
            print(f"    --> Response Body: {body[:300]}")
    except urllib.error.HTTPError as e:
        elapsed = time.time() - start
        body = e.read().decode('utf-8', errors='ignore') if hasattr(e, 'read') else ''
        print(f"    --> [HTTP {e.code}] ({e.reason}) (Phản hồi sau: {elapsed:.2f}s)")
        print(f"    --> Response Body: {body[:300]}")
    except urllib.error.URLError as e:
        elapsed = time.time() - start
        print(f"    --> [URL ERROR] Lỗi: {e.reason} (sau {elapsed:.2f}s)")
    except socket.timeout:
        print(f"    --> [TIMEOUT] Quá 20s không nhận được phản hồi HTTP từ server.")
    except Exception as e:
        print(f"    --> [ERROR] {e}")
