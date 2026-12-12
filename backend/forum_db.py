import hashlib
import json
import os
import secrets
import time
from pathlib import Path

from argon2 import PasswordHasher
from sqlalchemy import JSON, BigInteger, Boolean, ForeignKey, Integer, String, Text, UniqueConstraint, create_engine, func, select
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, sessionmaker

ROOT = Path(__file__).resolve().parents[1]
DATA = Path(os.getenv("FORUM_DATA_DIR", ROOT / "backend" / ".runtime" / "data")).resolve()
DATA.mkdir(parents=True, exist_ok=True)
MEDIA = DATA / "media"
MEDIA.mkdir(exist_ok=True)
FIXTURE = json.loads((ROOT / "src" / "data" / "schedule_data.json").read_text(encoding="utf-8-sig"))
DATABASE_URL = os.getenv("FORUM_DATABASE_URL", f"sqlite:///{(DATA / 'forum.sqlite3').as_posix()}")
engine = create_engine(
    DATABASE_URL, pool_pre_ping=True,
    connect_args={"check_same_thread": False, "timeout": 15} if DATABASE_URL.startswith("sqlite") else {},
)
Session = sessionmaker(engine, expire_on_commit=False)
passwords = PasswordHasher()
ADMIN_LOGIN = "Alexander.Erpulyov"
ADMIN_NAME = "Alexander Erpulyov"
SESSION_SECONDS = 12 * 60 * 60


class Base(DeclarativeBase):
    pass


class Account(Base):
    __tablename__ = "accounts"
    login_key: Mapped[str] = mapped_column(String(48), primary_key=True)
    login: Mapped[str] = mapped_column(String(48))
    name: Mapped[str] = mapped_column(String(100))
    role: Mapped[str] = mapped_column(String(12))
    password_hash: Mapped[str] = mapped_column(Text)


class LoginSession(Base):
    __tablename__ = "login_sessions"
    digest: Mapped[str] = mapped_column(String(64), primary_key=True)
    account_key: Mapped[str] = mapped_column(ForeignKey("accounts.login_key"), index=True)
    expires_at: Mapped[int] = mapped_column(BigInteger, index=True)


class Workspace(Base):
    __tablename__ = "workspace"
    day: Mapped[str] = mapped_column(String(10), primary_key=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    meetings: Mapped[list] = mapped_column(JSON)
    requests: Mapped[list] = mapped_column(JSON)


class Task(Base):
    __tablename__ = "tasks"
    id: Mapped[str] = mapped_column(String(240), primary_key=True)
    payload: Mapped[dict] = mapped_column(JSON)


class Room(Base):
    __tablename__ = "call_rooms"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    meeting_id: Mapped[str] = mapped_column(String(100), unique=True, index=True)
    host: Mapped[str] = mapped_column(ForeignKey("accounts.login_key"))
    meeting: Mapped[dict] = mapped_column(JSON)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    invitees: Mapped[list] = mapped_column(JSON, default=list)


class Recording(Base):
    __tablename__ = "recordings"
    __table_args__ = (UniqueConstraint("creator", "request_id"),)
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    meeting_id: Mapped[str] = mapped_column(String(100), index=True)
    meeting: Mapped[dict] = mapped_column(JSON)
    workday_date: Mapped[str] = mapped_column(String(10))
    creator: Mapped[str] = mapped_column(ForeignKey("accounts.login_key"))
    request_id: Mapped[str] = mapped_column(String(36))
    name: Mapped[str] = mapped_column(String(240))
    media_type: Mapped[str] = mapped_column(String(80))
    size: Mapped[int] = mapped_column(BigInteger)
    created_at: Mapped[int] = mapped_column(BigInteger, index=True)


class RecordingJob(Base):
    __tablename__ = "recording_jobs"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    recording_id: Mapped[str] = mapped_column(ForeignKey("recordings.id"), unique=True)
    state: Mapped[str] = mapped_column(String(20), index=True)
    attempts: Mapped[int] = mapped_column(Integer, default=0)
    lease_until: Mapped[int] = mapped_column(BigInteger, default=0)
    claim: Mapped[str | None] = mapped_column(String(36))
    transcript: Mapped[list | None] = mapped_column(JSON)
    result: Mapped[dict | None] = mapped_column(JSON)
    error: Mapped[str | None] = mapped_column(Text)


def boot():
    Base.metadata.create_all(engine)
    with Session.begin() as db:
        manager = db.scalar(select(Account).where(Account.role == 'manager').limit(1))
        if not manager:
            password = os.getenv("FORUM_ADMIN_PASSWORD")
            if not password:
                secret_file = DATA / "admin-password.txt"
                if not secret_file.exists():
                    secret_file.write_text(secrets.token_urlsafe(18) + "\n", encoding="utf-8")
                    secret_file.chmod(0o600)
                password = secret_file.read_text(encoding="utf-8").strip()
            db.add(Account(
                login_key=ADMIN_LOGIN.lower(), login=ADMIN_LOGIN, name=ADMIN_NAME,
                role="manager", password_hash=passwords.hash(password),
            ))
        elif manager.login != ADMIN_LOGIN or manager.name != ADMIN_NAME:
            duplicate = db.scalar(select(Account).where(
                func.lower(Account.login) == ADMIN_LOGIN.lower(), Account.login_key != manager.login_key,
            ))
            if duplicate:
                raise RuntimeError("Новый логин руководителя уже занят.")
            manager.login = ADMIN_LOGIN
            manager.name = ADMIN_NAME
        day = FIXTURE["workday"]["date"]
        if not db.get(Workspace, day):
            from forum_planner import calculate
            seed = calculate("variants", FIXTURE["existing_meetings"], FIXTURE["meeting_requests"])
            db.add(Workspace(day=day, version=1, meetings=seed[0]["schedule"], requests=FIXTURE["meeting_requests"]))


def token_digest(token):
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_session(db, account):
    token = secrets.token_urlsafe(32)
    db.add(LoginSession(digest=token_digest(token), account_key=account.login_key, expires_at=int(time.time()) + SESSION_SECONDS))
    return token


def public_account(account):
    return {"login": account.login, "name": account.name, "role": account.role}


def api_key():
    value = os.getenv("DEEPSEEK_API_KEY")
    if value:
        return value
    path = ROOT / "backend" / ".runtime" / "deepseek.env"
    if path.exists():
        for line in path.read_text(encoding="utf-8-sig").splitlines():
            if line.startswith("DEEPSEEK_API_KEY="):
                return line.partition("=")[2].strip()
    return None
