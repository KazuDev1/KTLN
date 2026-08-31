import urllib.request
import urllib.error
import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

url = 'http://10.10.13.33:8686/api/health-check'
print(f"=== TEST KẾT NỐI SERVER EKYC: {url} ===")

# 1. Test socket TCP connection
print("\n1. Đang kiểm tra cổng mạng TCP (10.10.13.33:8686)...")
s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
s.settimeout(5)
try:
    s.connect(('10.10.13.33', 8686))
    print("   --> [OK] TCP Connection THÀNH CÔNG! Cổng 8686 đang MỞ.")
    s.close()
except socket.timeout:
    print("   --> [FAIL] TIMEOUT: Không thể kết nối tới IP 10.10.13.33 cổng 8686 (quá 5s).")
except ConnectionRefusedError:
    print("   --> [FAIL] CONNECTION REFUSED: Máy chủ 10.10.13.33 từ chối kết nối cổng 8686 (server chưa bật service).")
except Exception as e:
    print(f"   --> [FAIL] Lỗi kết nối mạng: {e}")

# 2. Test HTTP GET Request
print("\n2. Đang gửi HTTP GET request tới /api/health-check...")
start = time.time()
try:
    req = urllib.request.Request(
        url,
        headers={
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
            'Accept': 'application/json, text/plain, */*'
        }
    )
    with urllib.request.urlopen(req, timeout=10) as response:
        elapsed = time.time() - start
        status_code = response.status
        content = response.read().decode('utf-8', errors='ignore')
        print(f"   --> [OK] HTTP Status: {status_code} (Thời gian phản hồi: {elapsed:.2f}s)")
        print(f"   --> Nội dung phản hồi (Body):\n{content}")
except urllib.error.HTTPError as e:
    elapsed = time.time() - start
    body = e.read().decode('utf-8', errors='ignore') if hasattr(e, 'read') else ''
    print(f"   --> [HTTP ERROR] Mã lỗi: {e.code} - {e.reason} (sau {elapsed:.2f}s)")
    print(f"   --> Body: {body}")
except urllib.error.URLError as e:
    elapsed = time.time() - start
    print(f"   --> [URL ERROR] Lỗi: {e.reason} (sau {elapsed:.2f}s)")
except socket.timeout:
    print("   --> [TIMEOUT] Server không phản hồi trong vòng 10s.")
except Exception as e:
    print(f"   --> [ERROR] Lỗi ngoại lệ: {e}")
