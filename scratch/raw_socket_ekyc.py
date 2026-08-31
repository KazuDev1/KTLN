import socket
import sys
import time

sys.stdout.reconfigure(encoding='utf-8')

host = "118.69.41.95"
port = 8686

print(f"=== RAW SOCKET HTTP TEST TO {host}:{port} ===")

requests_to_test = [
    ("GET /api/health-check HTTP/1.1\r\nHost: 118.69.41.95:8686\r\nUser-Agent: curl/7.68.0\r\nAccept: */*\r\nConnection: close\r\n\r\n", "GET /api/health-check"),
    ("GET /health HTTP/1.1\r\nHost: 118.69.41.95:8686\r\nUser-Agent: curl/7.68.0\r\nAccept: */*\r\nConnection: close\r\n\r\n", "GET /health"),
    ("GET / HTTP/1.1\r\nHost: 118.69.41.95:8686\r\nUser-Agent: curl/7.68.0\r\nAccept: */*\r\nConnection: close\r\n\r\n", "GET /")
]

for raw_req, label in requests_to_test:
    print(f"\n[+] Testing: {label}")
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(6)
    try:
        s.connect((host, port))
        print("    -> TCP Connected! Sending raw HTTP request...")
        s.sendall(raw_req.encode('utf-8'))
        
        response_bytes = b""
        start = time.time()
        while True:
            try:
                chunk = s.recv(4096)
                if not chunk:
                    break
                response_bytes += chunk
                if len(response_bytes) > 2000:
                    break
            except socket.timeout:
                break
        
        elapsed = time.time() - start
        if response_bytes:
            print(f"    -> [RECEIVED DATA] (sau {elapsed:.2f}s):\n{response_bytes.decode('utf-8', errors='ignore')[:500]}")
        else:
            print(f"    -> [NO DATA] Server kết nối được nhưng không gửi lại phản hồi nào (Socket EOF / Hang) sau {elapsed:.2f}s.")
    except socket.timeout:
        print("    -> [TIMEOUT] Server không trả lời trong 6s.")
    except Exception as e:
        print(f"    -> [ERROR] {e}")
    finally:
        s.close()
