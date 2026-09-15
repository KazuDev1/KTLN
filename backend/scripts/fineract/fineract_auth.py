"""
fineract_auth.py - OAuth2 Bearer Token helper for Fineract seed scripts.

Fineract is configured with FINERACT_SECURITY_BASICAUTH_ENABLED=false and
FINERACT_SECURITY_OAUTH_ENABLED=true, so every API call must carry a
Bearer token issued by the Keycloak 'fineract' realm.

Environment variables read (from backend/.env via dotenv):
  KEYCLOAK_BASE_URL          e.g. http://127.0.0.1:9002
  FINERACT_KEYCLOAK_REALM    override realm name (default: "fineract")
  FINERACT_KEYCLOAK_CLIENT_ID override client_id (default: "community-app")
"""

import os
import requests


def get_bearer_token(username: str, password: str) -> str:
    """Obtain an access token from the Keycloak 'fineract' realm."""
    keycloak_base = os.getenv('KEYCLOAK_BASE_URL', 'http://127.0.0.1:9002').rstrip('/')
    realm = os.getenv('FINERACT_KEYCLOAK_REALM', 'fineract')
    client_id = os.getenv('FINERACT_KEYCLOAK_CLIENT_ID', 'community-app')

    token_url = f"{keycloak_base}/realms/{realm}/protocol/openid-connect/token"
    resp = requests.post(token_url, data={
        'grant_type': 'password',
        'client_id': client_id,
        'username': username,
        'password': password,
    }, timeout=10)

    if not resp.ok:
        raise RuntimeError(
            f'[fineract_auth] Failed to get Keycloak token from {token_url}: '
            f'{resp.status_code} {resp.text}'
        )
    return resp.json()['access_token']


def fineract_headers(tenant: str, username: str, password: str) -> dict:
    """Return HTTP headers with a valid Bearer token for Fineract API calls."""
    token = get_bearer_token(username, password)
    return {
        'Fineract-Platform-TenantId': tenant,
        'Content-Type': 'application/json',
        'Authorization': f'Bearer {token}',
    }
