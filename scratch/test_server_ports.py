import urllib.request
import urllib.error
import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

host = "118.69.41.95"
ports = [
    (8686, "eKYC Service"),
    (8080, "Fineract Core Banking"),
    (9000, "Keycloak Auth"),
    (3000, "P2P Platform"),
    (80, "HTTP"),
    (443, "HTTPS")
]

print(f"=== KIỂM TRA TOÀN BỘ SERVICES TRÊN SERVER {host} ===")
for port, name in ports:
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(3)
    try:
        start = time.time()
        s.connect((host, port))
        elapsed = time.time() - start
        print(f"[+] Cổng {port} ({name}): [OPEN] (kết nối trong {elapsed:.2f}s)")
        s.close()
    except socket.timeout:
        print(f"[-] Cổng {port} ({name}): [TIMEOUT] (không phản hồi trong 3s)")
    except ConnectionRefusedError:
        print(f"[-] Cổng {port} ({name}): [REFUSED] (từ chối kết nối)")
    except Exception as e:
        print(f"[-] Cổng {port} ({name}): [ERROR] ({e})")
