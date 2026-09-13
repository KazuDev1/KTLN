import os
import sys
import argparse
import requests
from dotenv import load_dotenv
from loan_products import LOAN_PRODUCTS
from fineract_auth import fineract_headers

def log(tag, message):
    colors = {
        'CREATED': '\033[92m',
        'FOUND': '\033[93m',
        'DRIFT': '\033[91m',
        'ERROR': '\033[91m',
        'PASS': '\033[92m',
        'FAIL': '\033[91m',
        'DRY-RUN': '\033[96m',
        'SKIP': '\033[90m'
    }
    color = colors.get(tag, '\033[0m')
    reset = '\033[0m'
    print(f"{color}[{tag}]{reset} {message}")

def setup_env():
    env_path = os.path.join(os.path.dirname(__file__), '..', '..', '.env')
    load_dotenv(dotenv_path=env_path)

    base_url = os.environ.get('FINERACT_BASE_URL')
    tenant = os.environ.get('FINERACT_TENANT_ID', 'default')
    username = os.environ.get('FINERACT_USERNAME')
    password = os.environ.get('FINERACT_PASSWORD')

    if not all([base_url, username, password]):
        log("ERROR", "Missing required Fineract environment variables (FINERACT_BASE_URL, FINERACT_USERNAME, FINERACT_PASSWORD)")
        sys.exit(1)

    return base_url.rstrip('/'), tenant, username, password

def check_drift(existing, expected):
    drifts = []
    existing_currency = existing.get('currency', {})
    if existing_currency.get('code') != expected.get('currencyCode'):
        drifts.append(f"currency: {existing_currency.get('code')} != {expected.get('currencyCode')}")
    if existing_currency.get('decimalPlaces') != expected.get('digitsAfterDecimal'):
        drifts.append(f"digitsAfterDecimal: {existing_currency.get('decimalPlaces')} != {expected.get('digitsAfterDecimal')}")
    existing_multiple = existing.get('inMultiplesOf')
    if existing_multiple is None:
        existing_multiple = existing_currency.get('inMultiplesOf')
    if existing_multiple != expected.get('inMultiplesOf'):
        drifts.append(f"inMultiplesOf: {existing_multiple} != {expected.get('inMultiplesOf')}")
    if existing.get('principal') != expected.get('principal'):
        drifts.append(f"principal: {existing.get('principal')} != {expected.get('principal')}")
    if existing.get('minPrincipal') != expected.get('minPrincipal'):
        drifts.append(f"minPrincipal: {existing.get('minPrincipal')} != {expected.get('minPrincipal')}")
    if existing.get('maxPrincipal') != expected.get('maxPrincipal'):
        drifts.append(f"maxPrincipal: {existing.get('maxPrincipal')} != {expected.get('maxPrincipal')}")
    if existing.get('numberOfRepayments') != expected.get('numberOfRepayments'):
        drifts.append(f"numberOfRepayments: {existing.get('numberOfRepayments')} != {expected.get('numberOfRepayments')}")
    if existing.get('minNumberOfRepayments') != expected.get('minNumberOfRepayments'):
        drifts.append(f"minNumberOfRepayments: {existing.get('minNumberOfRepayments')} != {expected.get('minNumberOfRepayments')}")
    if existing.get('maxNumberOfRepayments') != expected.get('maxNumberOfRepayments'):
        drifts.append(f"maxNumberOfRepayments: {existing.get('maxNumberOfRepayments')} != {expected.get('maxNumberOfRepayments')}")
    if existing.get('repaymentEvery') != expected.get('repaymentEvery'):
        drifts.append(f"repaymentEvery: {existing.get('repaymentEvery')} != {expected.get('repaymentEvery')}")
    if existing.get('repaymentFrequencyType', {}).get('id') != expected.get('repaymentFrequencyType'):
        drifts.append(f"repaymentFrequencyType: {existing.get('repaymentFrequencyType', {}).get('id')} != {expected.get('repaymentFrequencyType')}")
    if existing.get('interestRatePerPeriod') != expected.get('interestRatePerPeriod'):
        drifts.append(f"interestRatePerPeriod: {existing.get('interestRatePerPeriod')} != {expected.get('interestRatePerPeriod')}")
    if existing.get('minInterestRatePerPeriod') != expected.get('minInterestRatePerPeriod'):
        drifts.append(f"minInterestRatePerPeriod: {existing.get('minInterestRatePerPeriod')} != {expected.get('minInterestRatePerPeriod')}")
    if existing.get('maxInterestRatePerPeriod') != expected.get('maxInterestRatePerPeriod'):
        drifts.append(f"maxInterestRatePerPeriod: {existing.get('maxInterestRatePerPeriod')} != {expected.get('maxInterestRatePerPeriod')}")
    return drifts

def fetch_existing_products(base_url, h):
    url = f"{base_url}/loanproducts"
    response = requests.get(url, headers=h)
    if response.status_code == 200:
        return response.json()
    else:
        log("ERROR", f"Failed to fetch existing products: {response.status_code} {response.text}")
        sys.exit(1)

def seed_products(args, base_url, tenant, username, password):
    h = fineract_headers(tenant, username, password)
    existing_products = fetch_existing_products(base_url, h)

    summary = {'CREATED': 0, 'FOUND': 0, 'DRIFT': 0, 'FAILED': 0}
    report_data = []

    for def_prod in LOAN_PRODUCTS:
        existing = next((p for p in existing_products if p.get('shortName') == def_prod['shortName']), None)

        if existing:
            drifts = check_drift(existing, def_prod)
            if drifts:
                log("DRIFT", f"{def_prod['name']} (ID: {existing['id']})")
                for d in drifts:
                    log("DRIFT", f"  - {d}")

                if args.reconcile and not args.dry_run:
                    log("INFO", f"Reconciling {def_prod['name']}...")
                    url = f"{base_url}/loanproducts/{existing['id']}"
                    res = requests.put(url, json=def_prod, headers=h)
                    if res.status_code == 200:
                        log("CREATED", f"{def_prod['name']} reconciled (ID: {existing['id']})")
                        summary['CREATED'] += 1
                        report_data.append((def_prod['name'], def_prod['minPrincipal'], def_prod['maxPrincipal'], f"{def_prod['minNumberOfRepayments']}-{def_prod['maxNumberOfRepayments']}", f"{def_prod['minInterestRatePerPeriod']}-{def_prod['maxInterestRatePerPeriod']}%"))
                    else:
                        log("ERROR", f"Failed to reconcile {def_prod['name']}: {res.text}")
                        summary['FAILED'] += 1
                elif args.reconcile and args.dry_run:
                    log("DRY-RUN", f"Would reconcile {def_prod['name']}")
                    summary['DRIFT'] += 1
                else:
                    log("DRIFT", "Use --reconcile flag to update. Skipping.")
                    summary['DRIFT'] += 1
            else:
                log("FOUND", f"{def_prod['name']} (ID: {existing['id']})")
                summary['FOUND'] += 1
                report_data.append((def_prod['name'], def_prod['minPrincipal'], def_prod['maxPrincipal'], f"{def_prod['minNumberOfRepayments']}-{def_prod['maxNumberOfRepayments']}", f"{def_prod['minInterestRatePerPeriod']}-{def_prod['maxInterestRatePerPeriod']}%"))
        else:
            if args.dry_run:
                log("DRY-RUN", f"Would create {def_prod['name']}")
                summary['CREATED'] += 1
                report_data.append((def_prod['name'], def_prod['minPrincipal'], def_prod['maxPrincipal'], f"{def_prod['minNumberOfRepayments']}-{def_prod['maxNumberOfRepayments']}", f"{def_prod['minInterestRatePerPeriod']}-{def_prod['maxInterestRatePerPeriod']}%"))
            else:
                url = f"{base_url}/loanproducts"
                res = requests.post(url, json=def_prod, headers=h)
                if res.status_code == 200:
                    created_id = res.json().get('resourceId')
                    log("CREATED", f"{def_prod['name']} (ID: {created_id})")
                    summary['CREATED'] += 1
                    report_data.append((def_prod['name'], def_prod['minPrincipal'], def_prod['maxPrincipal'], f"{def_prod['minNumberOfRepayments']}-{def_prod['maxNumberOfRepayments']}", f"{def_prod['minInterestRatePerPeriod']}-{def_prod['maxInterestRatePerPeriod']}%"))
                else:
                    log("ERROR", f"Failed to create {def_prod['name']}: {res.text}")
                    summary['FAILED'] += 1

    return summary, report_data

def main():
    parser = argparse.ArgumentParser(description="Seed Fineract Loan Products for P2P Lending")
    parser.add_argument('--dry-run', action='store_true', help="Run without mutating data")
    parser.add_argument('--reconcile', action='store_true', help="Update existing drifted products safely")
    args = parser.parse_args()

    base_url, tenant, username, password = setup_env()

    if args.dry_run:
        log("DRY-RUN", "Running in dry-run mode. No changes will be made.")

    summary, report_data = seed_products(args, base_url, tenant, username, password)

    print("\nSummary:")
    print(f"Created/Reconciled: {summary['CREATED']}")
    print(f"Existing (OK): {summary['FOUND']}")
    print(f"Drifted: {summary['DRIFT']}")
    print(f"Failed: {summary['FAILED']}")

    print("\n| Product | Min Principal | Max Principal | Term | Interest Range |")
    print("|---|---:|---:|---:|---:|")
    for row in report_data:
        print(f"| {row[0]} | {row[1]:,} | {row[2]:,} | {row[3]} | {row[4]} |")

if __name__ == "__main__":
    main()
