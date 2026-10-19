"""
Shared Basic/OAuth authentication helper for Fineract seed scripts.

FINERACT_AUTH_MODE follows Backend's setting and defaults to Basic. Configure
OAuth only when the target Fineract instance requires a Keycloak Bearer token.

Environment variables read (from backend/.env via dotenv):
  FINERACT_AUTH_MODE          "basic" (default) or "oauth"
  KEYCLOAK_BASE_URL          e.g. http://127.0.0.1:9002
  FINERACT_KEYCLOAK_REALM    override realm name (default: "fineract")
  FINERACT_KEYCLOAK_CLIENT_ID override client_id (default: "community-app")
"""

import base64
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
    """Return headers using Backend's auth mode (Basic by default)."""
    headers = {
        'Fineract-Platform-TenantId': tenant,
        'Content-Type': 'application/json',
    }
    mode = os.getenv('FINERACT_AUTH_MODE', 'basic').strip().lower()
    if mode == 'oauth':
        token = get_bearer_token(username, password)
        headers['Authorization'] = f'Bearer {token}'
    elif mode == 'basic':
        token = base64.b64encode(f'{username}:{password}'.encode()).decode()
        headers['Authorization'] = f'Basic {token}'
    else:
        raise ValueError('FINERACT_AUTH_MODE must be either "basic" or "oauth"')
    return headers
