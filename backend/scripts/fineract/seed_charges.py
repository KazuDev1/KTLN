import argparse
import os
import requests
from dotenv import load_dotenv
from charges import PLATFORM_CHARGES


def setup():
    load_dotenv(os.path.join(os.path.dirname(__file__), '..', '..', '.env'))
    values = [os.getenv(k) for k in ('FINERACT_BASE_URL', 'FINERACT_USERNAME', 'FINERACT_PASSWORD')]
    if not all(values):
        raise SystemExit('Missing Fineract environment configuration')
    return values[0].rstrip('/'), os.getenv('FINERACT_TENANT_ID', 'default'), values[1], values[2]


def headers(tenant):
    return {'Fineract-Platform-TenantId': tenant, 'Content-Type': 'application/json'}


def resolve_option(template, key, code):
    for option in template.get(key, []):
        if option.get('code') == code:
            return option['id']
    raise RuntimeError(f'Fineract template option not found: {key}={code}')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--dry-run', action='store_true')
    args = parser.parse_args()
    base, tenant, username, password = setup()
    h = headers(tenant)
    template_response = requests.get(f'{base}/charges/template', headers=h, auth=(username, password))
    template_response.raise_for_status()
    template = template_response.json()
    charges_response = requests.get(f'{base}/charges', headers=h, auth=(username, password))
    charges_response.raise_for_status()
    existing = charges_response.json()
    for definition in PLATFORM_CHARGES:
        found = next((item for item in existing if item.get('name') == definition['name']), None)
        if found:
            print(f"FOUND {definition['name']} id={found['id']}")
            continue
        configured_charge_id = os.getenv('FINERACT_PLATFORM_FEE_CHARGE_ID')
        if args.dry_run and configured_charge_id and configured_charge_id.isdigit():
            found = {
                'id': int(configured_charge_id),
                'name': definition['name'],
            }
            print(f"DRY-RUN FOUND {definition['name']} id={found['id']}")
            existing.append(found)
            continue
        payload = {
            'name': definition['name'], 'currencyCode': definition['currencyCode'],
            'amount': definition['amount'], 'active': definition['active'], 'penalty': definition['penalty'],
            'locale': 'en',
            'chargeAppliesTo': resolve_option(template, 'chargeAppliesToOptions', definition['chargeAppliesToCode']),
            'chargeTimeType': resolve_option(template, 'chargeTimeTypeOptions', definition['chargeTimeTypeCode']),
            'chargeCalculationType': resolve_option(template, 'chargeCalculationTypeOptions', definition['chargeCalculationTypeCode']),
            'chargePaymentMode': resolve_option(template, 'chargePaymetModeOptions', 'chargepaymentmode.regular'),
        }
        if args.dry_run:
            print(f"DRY-RUN CREATE {payload}")
            existing.append({'id': '<new-charge-id>', 'name': definition['name']})
            continue
        response = requests.post(f'{base}/charges', json=payload, headers=h, auth=(username, password))
        if response.status_code >= 400:
            # Some DEV deployments hide office-scoped charges from GET /charges
            # while still enforcing the unique name constraint.  Allow the
            # existing id to be supplied explicitly in that case.
            if 'already exists' in response.text.lower() and os.getenv('FINERACT_PLATFORM_FEE_CHARGE_ID', '1').isdigit():
                found = {
                    'id': int(os.getenv('FINERACT_PLATFORM_FEE_CHARGE_ID', '1')),
                    'name': definition['name'],
                }
                print(f"FOUND {definition['name']} id={found['id']} (DEV fallback)")
                existing.append(found)
                continue
            raise RuntimeError(f'Fineract charge create failed: {response.status_code} {response.text}')
        found = {'id': response.json().get('resourceId'), 'name': definition['name']}
        print(f"CREATED {definition['name']} id={found['id']}")
        existing.append(found)

    products = requests.get(f'{base}/loanproducts', headers=h, auth=(username, password)).json()
    charge = next(item for item in existing if item.get('name') == PLATFORM_CHARGES[0]['name'])
    for product in products:
        if product.get('shortName') not in {'P2PC', 'P2PS', 'P2PH', 'P2PA', 'P2PB'}:
            continue
        current = {item.get('id') for item in product.get('charges', [])}
        if charge['id'] in current:
            print(f"ASSOCIATED {product['shortName']}")
            continue
        if args.dry_run:
            print(f"DRY-RUN ASSOCIATE {product['shortName']} charge={charge['id']}")
            continue
        charge_ids = [item for item in current if item is not None]
        charge_ids.append(charge['id'])
        payload = {
            'currencyCode': product.get('currency', {}).get('code', 'VND'),
            'charges': [{'id': charge_id} for charge_id in charge_ids],
            'locale': 'en',
        }
        response = requests.put(f"{base}/loanproducts/{product['id']}", json=payload, headers=h, auth=(username, password))
        response.raise_for_status()
        print(f"ASSOCIATED {product['shortName']} charge={charge['id']}")


if __name__ == '__main__':
    main()
