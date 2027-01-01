import hashlib
import secrets


def create_guest_token() -> str:
    """Create a cryptographically secure opaque guest token."""
    return secrets.token_urlsafe(32)


def hash_guest_token(token: str) -> str:
    """Persist only a one-way digest; never store the raw bearer token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
