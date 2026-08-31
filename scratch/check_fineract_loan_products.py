import urllib.request
import urllib.error
import base64
import json
import ssl
import sys

sys.stdout.reconfigure(encoding='utf-8')

urls = [
    ("Local Port 8082", "http://127.0.0.1:8082/fineract-provider/api/v1"),
    ("Local Port 8080", "http://127.0.0.1:8080/fineract-provider/api/v1"),
    ("Remote 118.69.41.95 Port 8080", "http://118.69.41.95:8080/fineract-provider/api/v1"),
    ("Remote 118.69.41.95 Port 8082", "http://118.69.41.95:8082/fineract-provider/api/v1"),
]

tenant = "default"
username = "mifos"
password = "password"

auth_str = f"{username}:{password}"
auth_b64 = base64.b64encode(auth_str.encode('utf-8')).decode('utf-8')

headers = {
    "Fineract-Platform-TenantId": tenant,
    "Authorization": f"Basic {auth_b64}",
    "Accept": "application/json",
    "User-Agent": "Mozilla/5.0"
}

ctx = ssl.create_default_context()
ctx.check_hostname = False
ctx.verify_mode = ssl.CERT_NONE

print("=== KIỂM TRA LOAN PRODUCTS TRONG FINERACT DATABASE ===")

for label, base_url in urls:
    full_url = f"{base_url}/loanproducts?tenantIdentifier={tenant}"
    print(f"\n[+] Đang kiểm tra: {label} ({full_url}) ...")
    try:
        req = urllib.request.Request(full_url, headers=headers)
        with urllib.request.urlopen(req, timeout=5, context=ctx) as resp:
            data_text = resp.read().decode('utf-8')
            products = json.loads(data_text)
            print(f"    --> [KẾT NỐI THÀNH CÔNG] HTTP {resp.status}")
            print(f"    --> Số lượng Loan Products tìm thấy: {len(products)}")
            if len(products) > 0:
                print("    --> Danh sách Loan Products:")
                for p in products:
                    p_id = p.get('id')
                    p_name = p.get('name')
                    p_short_name = p.get('shortName')
                    p_principal = p.get('principal')
                    p_rate = p.get('annualNominalInterestRate') or p.get('nominalInterestRatePerPeriod')
                    p_curr = p.get('currency', {}).get('code')
                    print(f"        * ID: {p_id} | Tên: {p_name} ({p_short_name}) | Vốn: {p_principal} {p_curr} | Lãi suất: {p_rate}%")
            else:
                print("    --> Database Fineract CHƯA CÓ loan product nào (danh sách rỗng []).")
    except urllib.error.HTTPError as e:
        print(f"    --> [HTTP ERROR] {e.code} - {e.reason}")
        try:
            print(f"        Body: {e.read().decode('utf-8')[:300]}")
        except:
            pass
    except urllib.error.URLError as e:
        print(f"    --> [URL ERROR / KHÔNG KẾT NỐI ĐƯỢC]: {e.reason}")
    except Exception as e:
        print(f"    --> [LỖI]: {e}")
