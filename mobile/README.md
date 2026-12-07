# P2P Lending Mobile Application

A cross-platform mobile application for the KLTN P2P Lending platform, built with **React Native** and **Expo**. It provides tailored experiences for both **Borrowers** (loan application, contract signing, repayment scheduling, and eKYC verification) and **Investors** (marketplace exploration, investment execution, portfolio tracking, secondary market exits, and automated investing).

---

## 1. Project Overview

The Mobile client serves as the primary end-user interface in the P2P Lending ecosystem. It connects directly to the core [NestJS Backend](../backend/README.md) to orchestrate financial and identity workflows, including:

- **Customer Identity & eKYC**: Automated card capture, OCR verification, and facial liveness matching.
- **Credit Assessment Support**: Collection of borrower financial risk profiles feeding into the AI risk scoring engine.
- **Borrower Loan Lifecycle**: Product selection, schedule preview calculation, contract signing (handwritten or VNPT SmartCA digital signature), and installment/payoff settlements.
- **Investor Marketplace**: Real-time loan funding, Smart OTP-secured investment commitments, auto-invest strategies, and secondary market transfers.

---

## 2. Features

### Authentication & Account Security
- **Phone Number Authentication**: Registration and login using phone number and password with Vietnamese mobile number validation.
- **Session Management**: Dual storage model with secure runtime vs. persistent sessions (`expo-secure-store`), supporting "Remember Me".
- **Biometric Authentication**: Fingerprint and Face Unlock support via `expo-local-authentication`.
- **Token Rotation**: Automatic, transparent JWT access token refresh on HTTP 401 with in-flight request de-duplication.
- **Two-Step Transaction Authorization**: High-value financial actions require a 6-digit Transaction PIN paired with Smart OTP (TOTP via `otpauth`).

### eKYC Verification
- **Identity Document Capture**: Front and back Vietnamese Citizen ID (CCCD) capture via camera or photo library, with automatic base64 fallback for native Android HTTP transport resilience.
- **OCR Extraction**: Automated extraction and manual user verification of citizen ID, full name, date of birth, and address.
- **Facial Liveness & Matching**: Multi-frame selfie capture using `expo-camera` with server-side MiniFASNet anti-spoofing and face comparison against the ID photo.
- **Session Recovery**: Automatic renewal and recovery of expired eKYC onboarding sessions.

### Borrower Workflows
- **Eligibility Checking**: Real-time evaluation against platform borrowing criteria, outstanding exposure, and active loan limits.
- **Repayment Preview**: Stateless calculation of prospective installment schedules, platform service fees, and interest obligations directly from Core Banking before submission.
- **Document Evidence**: Multipart upload of supporting documents verifying loan purpose.
- **Digital Contract Signing**: Dual-mode contract execution supporting on-screen handwritten signature pad capture or VNPT SmartCA remote digital certificate signing.
- **Financial Profile**: Declaration of monthly income, housing ownership status, and employment length to provide accurate inputs for AI credit risk evaluation.
- **Official Schedule & Repayments**: Tracking of official Core Banking repayment schedules with classified obligations (`normalInterest`, `overduePrincipal`, `unpaidDueInterest`, etc.) and installment payment via Smart OTP.
- **Early Settlement (Payoff)**: Time-limited payoff quote generation and full loan settlement execution.

### Investor Workflows
- **Loan Marketplace**: Filtered discovery of active funding opportunities with progress tracking, risk ratings, and repayment terms.
- **Investment Execution**: Atomic investment commitment with anti-overfunding reservation guards, debiting from investor savings accounts to platform settlement escrow.
- **Auto-Invest Engine**: Rule-based automated lending configuration (mandates, interest rate boundaries, per-borrower exposure limits, auto-reinvestment, pause/resume).
- **Portfolio Management**: Portfolio analytics covering committed capital, outstanding principal, returned principal, and earned interest.
- **Secondary Market (Investor Exit)**: Listing active investments for transfer, interest waiver handling, and peer-to-peer investment purchase.
- **Debt Restructuring Settlement**: Negotiation and voting mechanism for defaulted loan restructuring between borrowers and investors.

### Banking & Notifications
- **Linked Bank Accounts**: Management and simulation of linked commercial bank accounts for funding and withdrawals.
- **Transaction History**: Centralized log of disbursements, repayments, investments, and wallet movements.
- **Notification Center**: In-app notifications with read status tracking.

---

## 3. Tech Stack

| Category | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Core Framework** | [Expo](https://expo.dev/) | `~57.0.20` | Application runtime and tooling |
| **Native Runtime** | [React Native](https://reactnative.dev/) | `0.86.3` | Mobile platform primitives |
| **UI Library** | [React](https://react.dev/) | `19.2.3` | Declarative component framework |
| **Language** | [TypeScript](https://www.typescriptlang.org/) | `~6.0.3` | Type safety and static analysis |
| **Routing** | [Expo Router](https://docs.expo.dev/router/introduction/) | `~57.0.19` | File-based typed routing |
| **Server State** | [TanStack React Query](https://tanstack.com/query/latest) | `^5.101.2` | Data fetching, caching, and synchronization |
| **Client State** | [Zustand](https://github.com/pmndrs/zustand) | `^5.0.14` | Global state stores (auth, eKYC) |
| **Forms & Validation** | [React Hook Form](https://react-hook-form.com/) & [Zod](https://zod.dev/) | `^7.81.0` / `^4.4.3` | Form control and schema validation |
| **Security & Crypto** | `expo-secure-store` / `otpauth` | `~57.0.3` / `^9.5.1` | Encrypted storage & TOTP Smart OTP engine |
| **Hardware & Media** | `expo-camera`, `expo-image-picker` | `~57.0.4` / `~57.0.16` | Document capture and selfie liveness |
| **Styling & Animation** | `react-native-reanimated`, Lucide | `4.5.1` / `^1.24.0` | High-performance animations and iconography |

---

## 4. Project Structure

```text
mobile/
├── assets/                     # App icon, adaptive launcher assets, splash screen
├── plugins/                    # Custom Expo config plugins
│   └── with-android-cleartext.js # Cleartext HTTP configuration for local backend access
├── scripts/                    # Test scripts for financial logic & calculations
│   ├── early-settlement.test.mjs
│   ├── investor-exit.test.mjs
│   ├── investor-settlement.test.mjs
│   ├── terminology.test.mjs
│   └── transaction-auth-modal.test.mjs
├── src/
│   ├── app/                    # File-based navigation hierarchy (Expo Router)
│   │   ├── _layout.tsx         # Root layout: theme, query client, i18n, and AuthGate
│   │   ├── index.tsx           # Entry redirect
│   │   ├── (auth)/             # Authentication routes (login, register, reset password)
│   │   ├── (ekyc)/             # eKYC onboarding steps (capture, OCR, selfie, consent)
│   │   └── (app)/              # Authenticated screens
│   │       ├── (tabs)/         # Bottom tab navigator (home, loans, marketplace, portfolio, profile)
│   │       ├── loans/          # Loan application, review, contracts, repayment, and payoff
│   │       ├── investments/    # Investment details, confirmation, and auto-invest setup
│   │       ├── investor-exits/ # Secondary market listings and transfer creation
│   │       ├── investor-settlements/ # Debt restructuring voting and settlement
│   │       ├── wallet/         # Bank account linking and wallet simulation
│   │       └── profile/        # Financial risk profile declaration
│   ├── components/             # Reusable UI primitives and design system elements
│   │   ├── common/             # App logo and placeholders
│   │   ├── finance/            # Financial cards, action forms, and breakdown sheets
│   │   └── ui/                 # Buttons, inputs, modals, toasts, action sheets
│   ├── constants/              # Palette tokens, themes, and validation limits
│   ├── features/               # Domain-driven modules (API, components, stores, types)
│   │   ├── auth/               # Authentication, token lifecycle, biometric & OTP services
│   │   ├── credit-score/       # Credit score gauge, band models, and explanations
│   │   ├── ekyc/               # eKYC camera flows, OCR verification, liveness capture
│   │   ├── finance/            # Loan application, contract viewer, schedules, repayments
│   │   ├── home/               # Dashboard summary, quick actions, role-based banners
│   │   ├── investor/           # Marketplace listings, investment flow, auto-invest, exits
│   │   ├── profile/            # Borrower financial risk profile management
│   │   └── transactions/       # Transaction history and breakdown views
│   ├── hooks/                  # Common custom hooks (theme, color scheme)
│   ├── i18n/                   # Multi-language dictionary and context (Vietnamese / English)
│   ├── services/               # Foundation services
│   │   ├── api/                # Base authenticated HTTP client with token refresh
│   │   ├── query/              # TanStack Query client configuration
│   │   └── storage/            # SecureStore-backed credential and token repository
│   └── theme/                  # ThemeProvider, light/dark mode resolution
├── app.json                    # Expo project configuration and native permissions
├── eas.json                    # EAS build profiles (development, preview, production)
├── package.json                # Dependencies and npm scripts
└── tsconfig.json               # TypeScript path aliases (@/* -> ./src/*)
```

---

## 5. Prerequisites

Before running the mobile application, ensure your environment meets the following requirements:

- **Node.js**: `v20.x` or `v22.x` recommended (minimum `v18.x`).
- **Package Manager**: `npm` (uses `package-lock.json`).
- **Expo Go App**: Installed on an Android or iOS physical device for development testing.
- **Android Studio & SDK** *(Optional, for native Android builds)*: Android SDK Platform 34+, Android Virtual Device (AVD), and JDK 17.
- **Backend API**: The [NestJS Backend](../backend/README.md) must be running and network-accessible from the mobile device.

---

## 6. Getting Started

### 1. Navigate to Mobile Directory
```bash
cd mobile
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy the sample environment file to create your local `.env`:
```bash
cp .env.example .env
```
Update `EXPO_PUBLIC_API_BASE_URL` with your backend server address (see [Environment Configuration](#7-environment-configuration)).

### 4. Start the Application
Run the Expo development server:
```bash
npm start
```

### 5. Launch on Target Device
- **Physical Device**: Open the **Expo Go** app and scan the QR code displayed in your terminal.
- **Android Emulator**: Press `a` in the terminal (ensure emulator is booted).
- **Web Preview**: Press `w` or run `npm run web`.

---

## 7. Environment Configuration

The application reads its configuration from `.env` via Expo's built-in public environment mechanism:

| Variable | Required | Description | Example |
| :--- | :---: | :--- | :--- |
| `EXPO_PUBLIC_API_BASE_URL` | **Yes** | Base URL of the backend API gateway | `http://192.168.1.100:3000` |
| `EXPO_PUBLIC_SMART_CA_ORIGIN` | If separate from the API | Exact origin of the backend SmartCA launch URL | `https://sign.example.com` |
| `EXPO_PUBLIC_DOCUMENT_ORIGIN` | If separate from the API | Exact origin of the document storage or reverse proxy | `https://documents.example.com` |

### Platform-Specific Connection Notes:
- **Physical Device (Expo Go)**: Set `EXPO_PUBLIC_API_BASE_URL` to your development machine's local IP address (e.g., `http://192.168.x.x:3000`). Both phone and computer must be on the same Wi-Fi network.
- **Android Emulator**: Use `http://10.0.2.2:3000` to alias the host machine's loopback address.
- **Cleartext HTTP**: Cleartext (HTTP) communication is enabled for local development through the custom plugin `plugins/with-android-cleartext.js`.

---

## 8. Architecture and Data Flow

### Application Bootstrapping & Route Protection
The root layout (`src/app/_layout.tsx`) initializes providers in hierarchical order:
1. `GestureHandlerRootView` & `AppThemeProvider` (UI root and color scheme).
2. `QueryClientProvider` & `I18nProvider` (Data fetching cache and localization).
3. `ToastProvider` (In-app feedback alerts).
4. `AuthGate` (`src/features/auth/components/auth-gate.tsx`):
   - Restores existing session tokens from `secureTokenStorage`.
   - Hydrates customer eKYC status.
   - Redirects unauthenticated users to `/(auth)/login`.
   - Redirects authenticated users to `/(app)/(tabs)/home`.

### API Transport & Automatic Token Refresh
All secure backend calls pass through `authenticatedRequest()` (`src/services/api/authenticated-request.ts`):
1. Attaches the current Bearer access token to request headers.
2. If the backend responds with `401 Unauthorized`:
   - Initiates a shared in-flight refresh request (`POST /api/v1/auth/refresh`) using the refresh token stored in `expo-secure-store`.
   - Re-persists new token pairs upon success and replays the original request.
   - Clears the session and forces re-authentication if token refresh fails.

### Financial Transactions & Smart OTP
High-assurance operations (investing in a loan, repaying an installment, full payoff, or voting on a restructuring settlement) invoke an atomic authentication step:
- The user provides their secret 6-digit **Transaction PIN**.
- The client derives a time-synchronized 6-digit **Smart OTP** using the enrolled user secret via `otpauth`.
- Both factors are sent in the request payload alongside an idempotent UUID key to prevent duplicate ledger transactions.

---

## 9. Development Guidelines

- **Colocation of Feature Logic**: Keep routes in `src/app/` thin. Delegate screens and business workflows to `src/features/<domain>/components/`.
- **API Requests**: Always use `authenticatedRequest()` or domain API objects (`financeApi`, `ekycService`, `borrowerProfileApi`). Never issue raw `fetch()` calls that bypass session refresh handling.
- **Design System & Styling**:
  - Consume palette colors through `useTheme()` or `useAppTheme()` to guarantee consistent Dark and Light mode rendering.
  - Avoid hardcoding hex color literals inside components.
- **Amounts and Financial Data**: Always format currency using `formatVnd()` and parse dates using `formatLocaleDateTime()` (`src/features/finance/utils/formatters.ts`).
- **Form State**: Combine `react-hook-form` with `zod` schemas located under `src/features/<domain>/schemas/`.

---

## 10. Available Scripts

| Script | Command | Purpose |
| :--- | :--- | :--- |
| `start` | `expo start --go` | Starts the Metro bundler configured for Expo Go |
| `android` | `expo run:android` | Builds and launches native Android development build |
| `ios` | `expo run:ios` | Builds and launches native iOS app (requires macOS) |
| `web` | `expo start --web` | Starts Metro development server for web browser preview |
| `lint` | `expo lint` | Runs ESLint analysis across the project |
| `test:early-settlement` | `node --test scripts/early-settlement.test.mjs` | Tests early settlement calculation logic |
| `test:investor-settlement` | `node --test scripts/investor-settlement.test.mjs` | Tests investor restructuring voting logic |
| `test:investor-exit` | `node --test scripts/investor-exit.test.mjs` | Tests secondary market investment exit logic |
| `test:transaction-auth` | `node --test scripts/transaction-auth-modal.test.mjs` | Tests transaction PIN and Smart OTP verification logic |
| `test:terminology` | `node --test scripts/terminology.test.mjs` | Verifies financial terminology compliance |

---

## 11. Build and Deployment

The project is pre-configured with **EAS Build** (`eas.json`):

- **Development Build**:
  ```bash
  eas build --profile development --platform android
  ```
  Produces an internal debug APK containing the Expo Dev Client.
- **Preview APK**:
  ```bash
  eas build --profile preview --platform android
  ```
  Generates a standalone installable APK (`buildType: apk`) for distribution and QA testing.
- **Production Bundle**:
  ```bash
  eas build --profile production --platform android
  ```
  Builds the production Android App Bundle (AAB) with version auto-incrementing.
  Set `EXPO_PUBLIC_API_BASE_URL` in the EAS `production` environment to the deployed HTTPS API base URL. The production profile disables Android cleartext traffic and uses the release credentials managed by EAS. Verify the signing certificate on the resulting AAB before distributing it.

*Note: iOS native builds require an Apple Developer account and macOS or EAS cloud build infrastructure.*

---

## 12. Troubleshooting

### 1. `API_BASE_URL_MISSING` or `NETWORK_ERROR`
- **Cause**: `EXPO_PUBLIC_API_BASE_URL` is either undefined in `.env` or pointing to an unreachable host.
- **Resolution**: Verify `.env` exists in `mobile/`. Ensure the URL includes the protocol (e.g., `http://`) and the correct LAN IP. When running on an Android emulator, use `http://10.0.2.2:3000`.

### 2. Android Native Multipart Upload Failures in eKYC
- **Cause**: React Native's Android fetch implementation can reject raw `file://` URI parts in multipart forms under certain conditions.
- **Resolution**: Handled automatically. The `ekycService` transparently falls back to sending JSON-encoded base64 payloads to `/api/v1/ekyc/documents/{side}/base64` and `/api/v1/ekyc/selfie/base64`.

### 3. Metro Cache Invalidation
- **Cause**: Stale bundle cache after editing configuration plugins, package upgrades, or `.env` modifications.
- **Resolution**: Restart the bundler with clear cache:
  ```bash
  npx expo start -c
  ```

### 4. Token Invalidation & Stale Session
- **Cause**: JWT secret modified on the backend or database wiped.
- **Resolution**: Use the in-app logout option or reinstall the app to clear tokens stored in `expo-secure-store`.

---

## 13. Related Modules

- [Root Monorepo Overview](../README.md)
- [NestJS Backend Engine](../backend/README.md)
- [Admin Portal](../admin-portal/README.md)
- [Domain Flows & Specifications](../docs/flows/01-loan-application-and-contract-flow.md)
- [Loan Lifecycle Specifications](../docs/loan-lifecycle/00-overview.md)
- [Terminology Standards](../docs/terminology-standard.md)
