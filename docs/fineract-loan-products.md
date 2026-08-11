# Fineract Loan Products (DEV)

This document describes the loan products seeded into Fineract for the P2P Lending System development environment.

## Product Set

The system supports the following 5 base products:

| Product | Short Name | Min Principal | Max Principal | Term (Months) | Interest Range |
|---|---|---:|---:|---:|---:|
| P2P Consumer Loan | P2PC | 5,000,000 | 100,000,000 | 3 - 60 | 0.5% - 3.0% / month |
| P2P Salary Loan | P2PS | 5,000,000 | 200,000,000 | 3 - 84 | 0.4% - 2.5% / month |
| P2P Home Loan | P2PH | 100,000,000 | 5,000,000,000 | 12 - 360 | 0.4% - 1.2% / month |
| P2P Auto Loan | P2PA | 50,000,000 | 3,000,000,000 | 6 - 96 | 0.5% - 1.5% / month |
| P2P Business Loan | P2PB | 20,000,000 | 500,000,000 | 6 - 60 | 0.8% - 4.0% / month |

## Purpose vs Product

The purpose of a loan (e.g., Education, Medical, Shopping, Debt Repayment) is stored in the P2P Backend `purpose` field of the Borrower's Loan Request, not as separate products in Fineract. Fineract products only govern the financial rules (Principal, Term, Interest).

## Interest Semantics

> [!WARNING]
> **DEV BUSINESS CONFIG ONLY**
> Các sản phẩm được mô phỏng dựa trên cấu trúc phổ biến của các khoản vay ngân hàng, nhưng hạn mức/lãi suất cụ thể là DEV BUSINESS CONFIG phục vụ hệ thống P2P và không phải bảng lãi suất chính thức của ngân hàng thương mại.

In the P2P system, the borrower selects their desired interest rate during the loan request. 
Therefore, the `minInterestRatePerPeriod` and `maxInterestRatePerPeriod` defined in these products act as boundaries. 
The backend will validate the borrower's requested rate against these bounds before creating the loan account.

## Setup and Seeding

Loan Products are maintained exclusively by a Python script, not by the NestJS runtime. Fineract is the single source of truth.

**1. Install dependencies:**
```bash
python -m pip install -r scripts/fineract/requirements.txt
```

**2. Dry Run:**
```bash
npm run fineract:seed:loans:dry
```

**3. Seed Products:**
```bash
npm run fineract:seed:loans
```

### Idempotency and Clean Reset
The script is idempotent. It looks up existing products by `shortName`. If you run it multiple times, it will not create duplicate products.
If you reset your Fineract database, you can recreate all products simply by running the seed script again.

### Reconcile
If you modify the Python configuration, the script will detect drifts on existing products. To update them safely, use:
```bash
python scripts/fineract/seed_loan_products.py --reconcile
```
