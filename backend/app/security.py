"""Security helpers for per-analysis access control and image validation."""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from datetime import datetime, timedelta, timezone
from fastapi import Header, HTTPException, Query
from jose import JWTError, jwt

from .config import settings

ALGORITHM = "HS256"
SAFE_ID_RE = re.compile(r"^[a-zA-Z0-9_-]{8,64}$")

# Magic byte prefixes for valid medical fundus uploads (JPEG / PNG)
JPEG_MAGIC = b"\xff\xd8\xff"
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"


def validate_safe_id(value: str) -> str:
    """Reject malformed or path-traversal identifiers."""
    if not SAFE_ID_RE.fullmatch(value):
        raise HTTPException(status_code=400, detail="Invalid analysis identifier.")
    return value


def validate_image_upload(raw: bytes, filename: str | None) -> str:
    """Verify image payload bytes are strictly JPEG or PNG under 20 MB."""
    if not raw:
        raise HTTPException(status_code=400, detail="Empty image upload.")
    if len(raw) > settings.max_upload_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds 20 MB limit.")
    if raw.startswith(JPEG_MAGIC):
        return "jpg"
    if raw.startswith(PNG_MAGIC):
        return "png"
    raise HTTPException(
        status_code=400,
        detail=f"Unsupported file format for {filename or 'upload'}. Upload JPEG or PNG.",
    )


def create_analysis_token(analysis_id: str) -> tuple[str, str]:
    """Create a signed JWT token scoped strictly to one analysis_id and return (token, hash)."""
    jti = secrets.token_hex(12)
    payload = {
        "sub": analysis_id,
        "jti": jti,
        "exp": datetime.now(timezone.utc) + timedelta(hours=24),
    }
    token = jwt.encode(payload, settings.secret_key, algorithm=ALGORITHM)
    token_hash = hashlib.sha256(token.encode("utf-8")).hexdigest()
    return token, token_hash


def hash_token(token: str) -> str:
    """Deterministic SHA-256 digest of a bearer/scoped token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def verify_analysis_access(
    analysis_id: str,
    stored_token_hash: str,
    authorization: str | None = Header(default=None),
    x_analysis_token: str | None = Header(default=None),
    token_query: str | None = Query(default=None, alias="token"),
) -> None:
    """Verify caller holds the scoped token associated with this retinal analysis ID."""
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    elif x_analysis_token:
        token = x_analysis_token.strip()
    elif token_query:
        token_query = token_query.strip()
        token = token_query

    if not token:
        raise HTTPException(status_code=401, detail="Missing analysis access token.")

    try:
        claims = jwt.decode(token, settings.secret_key, algorithms=[ALGORITHM])
    except JWTError as exc:
        raise HTTPException(status_code=403, detail="Invalid or expired token.") from exc

    if claims.get("sub") != analysis_id:
        raise HTTPException(status_code=403, detail="Token does not match analysis ID.")

    if not hmac.compare_digest(hash_token(token), stored_token_hash):
        raise HTTPException(status_code=403, detail="Access token revoked or mismatched.")
