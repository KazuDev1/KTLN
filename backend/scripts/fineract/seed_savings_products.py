import argparse
import os
import requests
from dotenv import load_dotenv
from savings_products import SIMULATED_BANK_SAVINGS_PRODUCTS


def setup():
    load_dotenv(os.path.join(os.path.dirname(__file__), '..', '..', '.env'))
    values = [os.getenv(k) for k in ('FINERACT_BASE_URL', 'FINERACT_USERNAME', 'FINERACT_PASSWORD')]
    if not all(values):
        raise SystemExit('Missing Fineract environment configuration')
    return values[0].rstrip('/'), os.getenv('FINERACT_TENANT_ID', 'default'), values[1], values[2]


def main():
    parser = argparse.ArgumentParser(description='Seed simulated HD Bank savings products')
    parser.add_argument('--dry-run', action='store_true')
    parser.add_argument('--reconcile', action='store_true')
    args = parser.parse_args()
    base, tenant, username, password = setup()
    headers = {'Fineract-Platform-TenantId': tenant, 'Content-Type': 'application/json'}
    params = {'tenantIdentifier': tenant}
    response = requests.get(f'{base}/savingsproducts', headers=headers, params=params, auth=(username, password))
    response.raise_for_status()
    data = response.json()
    existing = data if isinstance(data, list) else data.get('pageItems', [])
    for definition in SIMULATED_BANK_SAVINGS_PRODUCTS:
        found = next((item for item in existing if item.get('shortName') == definition['shortName']), None)
        if found:
            drift = found.get('currency', {}).get('code') not in (None, definition['currencyCode'])
            print(f"FOUND {definition['shortName']} id={found['id']}")
            if drift and args.reconcile:
                if args.dry_run:
                    print(f"DRY-RUN RECONCILE {definition['shortName']}")
                else:
                    update = requests.put(f"{base}/savingsproducts/{found['id']}", params=params, headers=headers, json=definition, auth=(username, password))
                    update.raise_for_status()
                    print(f"RECONCILED {definition['shortName']} id={found['id']}")
            continue
        if args.dry_run:
            print(f"DRY-RUN CREATE {definition['shortName']} {definition['currencyCode']}")
            continue
        created = requests.post(f'{base}/savingsproducts', params=params, headers=headers, json=definition, auth=(username, password))
        created.raise_for_status()
        print(f"CREATED {definition['shortName']} id={created.json().get('resourceId')}")


if __name__ == '__main__':
    main()
