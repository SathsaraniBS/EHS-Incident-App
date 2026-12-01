# server/app/routers/auth.py
import re

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import (
    DUMMY_HASH,
    create_access_token,
    decode_access_token,
    verify_password,
)

# The password-hashing helper has a different name in different projects.
# Whichever one your app/core/security.py defines will be picked up here.
try:
    from app.core.security import hash_password
except ImportError:  # pragma: no cover
    from app.core.security import get_password_hash as hash_password

from app.models.user import User

router = APIRouter(prefix="/api/v1/auth", tags=["Auth"])
bearer_scheme = HTTPBearer(auto_error=False)


# ---------- Schemas ----------
class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)
    remember_me: bool = False


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    email: str
    full_name: str
    role: str


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class ChangePasswordRequest(BaseModel):
    # Only basic length limits here. The password rules are checked in the
    # endpoint so the user gets a readable { "detail": "..." } message
    # instead of a 422 validation list.
    old_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=1, max_length=128)


class MessageResponse(BaseModel):
    message: str


# ---------- Helpers ----------
def validate_new_password(password: str) -> str | None:
    """Return an error message if the password breaks a rule, else None.

    Keep these rules in sync with RULES in the My Profile page.
    """
    if len(password) < 8:
        return "New password must be at least 8 characters"
    if not re.search(r"[A-Z]", password):
        return "New password must contain an uppercase letter"
    if not re.search(r"[a-z]", password):
        return "New password must contain a lowercase letter"
    if not re.search(r"\d", password):
        return "New password must contain a number"
    return None


# ---------- Endpoints ----------
@router.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()

    hashed = user.hashed_password if user else DUMMY_HASH
    password_ok = verify_password(payload.password, hashed)

    if not user or not password_ok or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
        )

    token, expires_in = create_access_token(
        user_id=user.id, role=user.role, remember_me=payload.remember_me
    )
    return TokenResponse(
        access_token=token,
        expires_in=expires_in,
        user=UserOut.model_validate(user),
    )


def get_current_user(
    creds: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    if creds is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    try:
        payload = decode_access_token(creds.credentials)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, ValueError):
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid or expired token")

    user = db.query(User).filter(User.id == user_id).first()
    if not user or not user.is_active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "User not found or inactive")
    return user


def require_role(*roles: str):

    def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status.HTTP_403_FORBIDDEN, "Insufficient permissions")
        return user

    return checker


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user


@router.post("/change-password", response_model=MessageResponse)
def change_password(
    payload: ChangePasswordRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # Status codes matter to the My Profile page:
    #   401 -> login token expired ("Sign in again")  (raised by get_current_user)
    #   400 -> anything the user can fix (wrong old password, weak new password)

    # 1. The old password must be correct.
    if not verify_password(payload.old_password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Old password is incorrect",
        )

    # 2. The new password must follow the rules (same as the client side).
    error = validate_new_password(payload.new_password)
    if error:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=error)

    # 3. The new password must be different from the old one.
    if payload.new_password == payload.old_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from the old password",
        )

    # 4. Save the new hash.
    user.hashed_password = hash_password(payload.new_password)
    db.add(user)
    db.commit()

    return MessageResponse(message="Password updated successfully")