"""Local account provisioning and revocable browser sessions."""
import hashlib
import hmac
import os
import secrets
import sqlite3
import time
from getpass import getpass
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from . import database

Role = Literal["student", "faculty", "admin"]
COOKIE = "episteme_session"
SESSION_SECONDS = 12 * 3600
router = APIRouter(prefix="/api/auth")


class Account(BaseModel):
    username: str = Field(pattern=r"^[a-zA-Z0-9][a-zA-Z0-9_.@-]{2,79}$")
    password: str = Field(min_length=12, max_length=256)
    role: Role


class Credentials(BaseModel):
    username: str = Field(min_length=1, max_length=80)
    password: str = Field(min_length=1, max_length=256)
    role: Role


class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=256)
    new_password: str = Field(min_length=12, max_length=256)


def password_hash(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=32768, r=8, p=1, maxmem=64 * 1024 * 1024)


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def create_account(account, *, skip_existing=False):
    name = account.username.lower()
    salt = secrets.token_bytes(16)
    try:
        with database.connect() as db:
            statement = "INSERT OR IGNORE" if skip_existing else "INSERT"
            db.execute(f"{statement} INTO accounts(username, role, salt, password_hash) VALUES(?,?,?,?)",
                       (name, account.role, salt, password_hash(account.password, salt)))
    except sqlite3.IntegrityError as exc:
        raise HTTPException(409, "That username is already in use.") from exc
    return {"username": name, "role": account.role}


def seed_demo_accounts():
    if os.getenv("EPISTEME_DEMO_LOGINS") == "1":
        for role in ("student", "faculty", "admin"):
            create_account(Account(username=f"demo-{role}", password=f"Episteme-{role}-2026", role=role),
                           skip_existing=True)


def current_user(request: Request):
    token = request.cookies.get(COOKIE)
    if token:
        with database.connect() as db:
            account = db.execute("""SELECT a.id, a.username, a.role FROM accounts a
                JOIN sessions s ON s.account_id=a.id WHERE s.token=? AND s.expires>?""",
                                 (token_hash(token), int(time.time()))).fetchone()
        if account:
            return dict(account)
    raise HTTPException(401, "Sign in to open this workspace.")


def require(*roles):
    def check(user=Depends(current_user)):
        if user["role"] not in roles:
            raise HTTPException(403, "Your account does not have access to this action.")
        return user
    return check


staff = require("faculty", "admin")
admin = require("admin")


def limit_sign_in(request):
    source = request.client.host if request.client else "unknown"
    now = int(time.time())
    with database.connect() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM sign_in_limits WHERE expires<=?", (now,))
        row = db.execute("SELECT attempts,expires FROM sign_in_limits WHERE source=?", (source,)).fetchone()
        if row and row["attempts"] >= 20:
            raise HTTPException(429, "Too many sign-in attempts. Try again shortly.",
                                headers={"Retry-After": str(row["expires"] - now)})
        db.execute("""INSERT INTO sign_in_limits VALUES(?,1,?)
            ON CONFLICT(source) DO UPDATE SET attempts=attempts+1""", (source, now + 300))


@router.post("/login")
def login(credentials: Credentials, request: Request, response: Response):
    limit_sign_in(request)
    with database.connect() as db:
        account = db.execute("SELECT * FROM accounts WHERE username=?",
                             (credentials.username.strip().lower(),)).fetchone()
        actual = password_hash(credentials.password, account["salt"] if account else b"\0" * 16)
        expected = account["password_hash"] if account else b"\0" * 64
        if not hmac.compare_digest(actual, expected) or account is None or account["role"] != credentials.role:
            raise HTTPException(401, "The username, password, or sign-in role is incorrect.")
        now = int(time.time())
        db.execute("BEGIN IMMEDIATE")
        if db.execute("SELECT password_hash FROM accounts WHERE id=?", (account["id"],)).fetchone()[0] != expected:
            raise HTTPException(401, "The password changed. Sign in again.")
        db.execute("DELETE FROM sessions WHERE expires<=?", (now,))
        if old_token := request.cookies.get(COOKIE):
            db.execute("DELETE FROM sessions WHERE token=?", (token_hash(old_token),))
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO sessions VALUES(?,?,?)", (token_hash(token), account["id"], now + SESSION_SECONDS))
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax",
                        secure=request.url.scheme == "https" or os.getenv("EPISTEME_SECURE_COOKIE") == "1")
    return {key: account[key] for key in ("id", "username", "role")}


@router.get("/me")
def me(user=Depends(current_user)):
    return user


@router.post("/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        with database.connect() as db:
            db.execute("DELETE FROM sessions WHERE token=?", (token_hash(token),))
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.post("/password")
def change_password(values: PasswordChange, response: Response, user=Depends(current_user)):
    with database.connect() as db:
        row = db.execute("SELECT salt,password_hash FROM accounts WHERE id=?", (user["id"],)).fetchone()
        if not hmac.compare_digest(password_hash(values.current_password, row["salt"]), row["password_hash"]):
            raise HTTPException(422, "The current password is incorrect.")
        salt = secrets.token_bytes(16)
        updated = db.execute("UPDATE accounts SET salt=?,password_hash=? WHERE id=? AND password_hash=?",
                             (salt, password_hash(values.new_password, salt), user["id"], row["password_hash"]))
        if not updated.rowcount:
            raise HTTPException(409, "The password was changed in another session.")
        db.execute("DELETE FROM sessions WHERE account_id=?", (user["id"],))
    response.delete_cookie(COOKIE)
    return {"ok": True}


@router.get("/accounts", dependencies=[Depends(admin)])
def accounts():
    with database.connect() as db:
        return [dict(row) for row in db.execute("SELECT id,username,role FROM accounts ORDER BY username")]


@router.post("/accounts", status_code=201, dependencies=[Depends(admin)])
def provision(account: Account):
    return create_account(account)


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Provision an Episteme account.")
    parser.add_argument("username")
    parser.add_argument("role", choices=("student", "faculty", "admin"))
    args = parser.parse_args()
    password = getpass("Password (12+ characters): ")
    if password != getpass("Repeat password: "):
        parser.error("Passwords differ.")
    database.initialize()
    try:
        print(create_account(Account(username=args.username, role=args.role, password=password)))
    except (HTTPException, ValueError) as exc:
        parser.error(str(exc))
