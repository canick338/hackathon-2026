import base64
import hashlib
import hmac
import json
import threading
import os
import re
from urllib.parse import urlsplit, urlunsplit
import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from pathlib import Path
from typing import Literal

from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from sqlalchemy import delete, func, select, update
from sqlalchemy.exc import IntegrityError

from forum_db import (
    FIXTURE, MEDIA, ROOT, SESSION_SECONDS, Account, LoginSession, Recording, RecordingJob,
    Room, Session, Task, Workspace, boot, new_session, passwords, public_account, token_digest,
)
from forum_planner import calculate
from forum_ai import AssistantUnavailable, analyze_meeting_summary, parse_meeting, support_answer
from meeting_lookup import lookup_meeting

DATE = FIXTURE["workday"]["date"]
COOKIE = "forum_session"
LOGIN_PATTERN = r"^[A-Za-z0-9_.-]{3,48}$"
MEETING_PATTERN = r"^[A-Za-z0-9_.-]{1,100}$"
MAX_BYTES = int(os.getenv("FORUM_MAX_UPLOAD_BYTES", 512 * 1024 * 1024))
MEDIA_TYPES = {
    ".mp4": "video/mp4", ".webm": "video/webm", ".mov": "video/quicktime",
    ".mkv": "video/x-matroska", ".avi": "video/x-msvideo", ".m4v": "video/mp4",
    ".wav": "audio/wav", ".m4a": "audio/mp4", ".mp3": "audio/mpeg",
    ".ogg": "audio/ogg", ".opus": "audio/ogg", ".aac": "audio/aac",
}
DIST = Path(os.getenv("FORUM_FRONTEND_DIST", ROOT / "dist")).resolve()
LOGIN_LIMIT = defaultdict(deque)


@asynccontextmanager
async def lifespan(_):
    boot()
    stop = threading.Event()
    thread = None
    if os.getenv("FORUM_INLINE_WORKER") == "1":
        from worker import run
        thread = threading.Thread(target=run, args=(stop,), daemon=True)
        thread.start()
    try:
        yield
    finally:
        stop.set()
        if thread:
            thread.join(timeout=3)


app = FastAPI(title="ФОРУМ ERP", lifespan=lifespan)


@app.middleware("http")
async def same_origin(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
        origin = request.headers.get("origin")
        if request.headers.get("sec-fetch-site") == "cross-site" or (origin and origin != str(request.base_url).rstrip("/")):
            return JSONResponse({"detail": "Недопустимый источник запроса."}, status_code=403)
    return await call_next(request)


def require_account(request: Request):
    token = request.cookies.get(COOKIE)
    with Session() as db:
        session = db.get(LoginSession, token_digest(token)) if token else None
        account = db.get(Account, session.account_key) if session and session.expires_at > time.time() else None
        if not account:
            raise HTTPException(401, "Войдите в систему.")
        return account


def require_manager(account: Account = Depends(require_account)):
    if account.role != "manager":
        raise HTTPException(403, "Доступ есть только у руководителя.")
    return account


class LoginBody(BaseModel):
    login: str = Field(max_length=48)
    password: str = Field(max_length=128)


class AccountBody(LoginBody):
    name: str = Field(min_length=1, max_length=100)


class MeetingRequest(BaseModel):
    id: str = Field(pattern=MEETING_PATTERN)
    title: str = Field(min_length=1, max_length=500)
    priority: int = Field(ge=1, le=4)
    duration_min: int = Field(gt=0, le=600)
    format: Literal["online", "in_person", "hybrid"]
    required_participants: list[str] = Field(min_length=1, max_length=128)
    optional_participants: list[str] = Field(default_factory=list, max_length=128)
    required_equipment: list[str] = Field(default_factory=list, max_length=32)
    preferred_window: tuple[str, str] | None = None


class ImportBody(BaseModel):
    requests: list[dict] = Field(min_length=1, max_length=100)


class AssistantBody(BaseModel):
    text: str = Field(min_length=1, max_length=600)
    today: date | None = None


class ApplyBody(BaseModel):
    version: int
    mode: Literal["priority", "max_count", "compactness", "heavy_first"] | None = None
    pending_only: bool = False
    request_id: str | None = Field(default=None, max_length=100)
    option_id: str | None = Field(default=None, max_length=700)


class TaskBody(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)
    id: str = Field(min_length=1, max_length=240)
    title: str = Field(min_length=1, max_length=140)
    priority: int = Field(ge=1, le=4)
    assignee: str = Field(default="", max_length=24)
    meetingId: str = Field(default="", max_length=100)
    due: str = Field(default="", pattern=r"^(\d{4}-\d{2}-\d{2})?$")
    done: bool = False


class NewRoom(BaseModel):
    id: str = Field(pattern=MEETING_PATTERN)
    title: str = Field(min_length=1, max_length=140)
    date: str | None = Field(default=None, pattern=r"^\d{4}-\d{2}-\d{2}$")


@app.get("/api/health")
def health():
    with Session() as db:
        db.execute(select(Workspace.day).limit(1)).first()
    return {"ok": True, "date": DATE}


@app.post("/api/auth/login")
def login(body: LoginBody, request: Request, response: Response):
    age = int(time.time())
    key = request.client.host if request.client else "local"
    recent = LOGIN_LIMIT[key]
    while recent and age - recent[0] >= 60:
        recent.popleft()
    if len(recent) >= 25:
        raise HTTPException(429, "Слишком много попыток. Попробуйте через минуту.")
    recent.append(age)
    with Session.begin() as db:
        account = db.scalar(select(Account).where(func.lower(Account.login) == body.login.strip().lower()))
        try:
            valid = account and passwords.verify(account.password_hash, body.password)
        except (VerificationError, InvalidHashError):
            valid = False
        if not valid:
            raise HTTPException(401, "Неверный логин или пароль.")
        if old := request.cookies.get(COOKIE):
            db.execute(delete(LoginSession).where(LoginSession.digest == token_digest(old)))
        token = new_session(db, account)
        response.set_cookie(
            COOKIE, token, max_age=SESSION_SECONDS, httponly=True, samesite="lax",
            secure=request.url.scheme == "https", path="/",
        )
        return public_account(account)


@app.get("/api/auth/me")
def me(account: Account = Depends(require_account)):
    return public_account(account)


@app.post("/api/auth/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        with Session.begin() as db:
            db.execute(delete(LoginSession).where(LoginSession.digest == token_digest(token)))
    response.delete_cookie(COOKIE, path="/")
    return {"ok": True}


@app.get("/api/users")
def users(_=Depends(require_manager)):
    with Session() as db:
        return [public_account(account) for account in db.scalars(select(Account).order_by(Account.role, Account.login))]


@app.post("/api/users", status_code=201)
def create_user(body: AccountBody, _=Depends(require_manager)):
    login = body.login.strip()
    name = body.name.strip()
    if not re.fullmatch(LOGIN_PATTERN, login) or not name or len(body.password) < 8 or not body.password.strip():
        raise HTTPException(422, "Укажите имя, латинский логин и пароль от 8 символов.")
    account = Account(login_key=login.lower(), login=login, name=name, role="user", password_hash=passwords.hash(body.password))
    try:
        with Session.begin() as db:
            if db.scalar(select(Account.login_key).where(func.lower(Account.login) == login.lower())):
                raise HTTPException(409, "Этот логин уже занят.")
            db.add(account)
    except IntegrityError:
        raise HTTPException(409, "Этот логин уже занят.") from None
    return public_account(account)


def workspace_data(item):
    return {"day": item.day, "version": item.version, "meetings": item.meetings, "requests": item.requests,
            "workday": FIXTURE["workday"], "employees": FIXTURE["employees"], "rooms": FIXTURE["rooms"]}


@app.get("/api/schedule")
def schedule(date: str = DATE, _=Depends(require_account)):
    with Session() as db:
        item = db.get(Workspace, date)
        if not item:
            raise HTTPException(404, "На выбранную дату нет расписания.")
        return workspace_data(item)


def update_workspace(db, current, *, meetings=None, requests=None):
    values = {"version": current.version + 1}
    if meetings is not None:
        values["meetings"] = meetings
    if requests is not None:
        values["requests"] = requests
    result = db.execute(
        update(Workspace).where(Workspace.day == DATE, Workspace.version == current.version).values(**values),
        execution_options={"synchronize_session": False},
    )
    if result.rowcount != 1:
        raise HTTPException(409, "Календарь изменился. Обновите варианты.")
    db.refresh(current)
    return workspace_data(current)


def validate_meeting_request(body):
    if not body.title.strip():
        raise HTTPException(422, "Укажите название встречи.")
    employee_ids = {person["id"] for person in FIXTURE["employees"]}
    if not set(body.required_participants + body.optional_participants) <= employee_ids:
        raise HTTPException(422, "В заявке есть неизвестные участники.")
    if body.preferred_window and (
        any(not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", value) for value in body.preferred_window)
        or body.preferred_window[0] >= body.preferred_window[1]
    ):
        raise HTTPException(422, "Проверьте желаемое окно встречи.")
    known_equipment = {item for room in FIXTURE["rooms"] for item in room["equipment"]}
    if not set(body.required_equipment) <= known_equipment:
        raise HTTPException(422, "В заявке указано неизвестное оборудование.")
    if body.format == "online" and body.required_equipment:
        raise HTTPException(422, "Оборудование переговорных доступно очным и гибридным встречам.")


@app.post("/api/meeting-requests", status_code=201)
def add_request(body: MeetingRequest, _=Depends(require_account)):
    validate_meeting_request(body)
    with Session.begin() as db:
        row = db.get(Workspace, DATE)
        if any(item["id"] == body.id for item in row.requests):
            return workspace_data(row)
        return update_workspace(db, row, requests=[body.model_dump(mode="json"), *row.requests])


@app.post("/api/meeting-requests/import")
def import_requests(body: ImportBody, _=Depends(require_account)):
    imported = {}
    for index, raw in enumerate(body.requests, 1):
        try:
            request = MeetingRequest.model_validate(raw)
            validate_meeting_request(request)
        except ValidationError as error:
            name = ".".join(str(item) for item in error.errors()[0]["loc"])
            raise HTTPException(422, f"Заявка №{index}: проверьте поле «{name}».") from None
        except HTTPException as error:
            raise HTTPException(422, f"Заявка №{index}: {error.detail}") from None
        value = request.model_dump(mode="json")
        if request.id in imported and imported[request.id] != value:
            raise HTTPException(409, f"Заявка {request.id} повторяется с разными условиями.")
        imported[request.id] = value

    with Session.begin() as db:
        row = db.get(Workspace, DATE)
        existing = {item["id"]: item for item in row.requests}
        new = []
        for key, request in imported.items():
            if key not in existing:
                new.append(request)
            elif MeetingRequest.model_validate(existing[key]).model_dump(mode="json") != request:
                raise HTTPException(409, f"Заявка {key} уже существует с другими условиями.")
        workspace = update_workspace(db, row, requests=[*new, *row.requests]) if new else workspace_data(row)
        return {"workspace": workspace, "added": len(new), "skipped": len(body.requests) - len(new)}


def analyze_lookup(body):
    result = lookup_meeting(body.text, body.today or date.today())
    saved = result.pop("analysisContext", None)
    if saved:
        try:
            result["text"] = saved["meeting"] + "\n\n" + analyze_meeting_summary(body.text, saved)
            result["source"] = "deepseek"
        except AssistantUnavailable:
            result["note"] = "Показаны сохранённые итоги. DeepSeek временно недоступен."
    return result


@app.post("/api/support/ask")
def ask_support(body: AssistantBody, account: Account = Depends(require_account)):
    question = body.text.lower().replace("ё", "е")
    asks_how = re.search(r"\bкак\s+(?:добав|загруз|выгруз|скача|получ|созда)|\bгде\s+(?:найти|открыть|находится)", question)
    asks_about_outcome = re.search(r"что (?:было|обсуждал|решил|согласовал)|о чем говор|чем законч|кто был|договорил|какие решения", question)
    asks_for_report = re.search(r"итог|резюме|протокол|расшифровк|проанализируй", question) and re.search(r"встреч|созвон", question)
    if not asks_how and (asks_about_outcome or asks_for_report):
        return analyze_lookup(body)
    context = None
    if re.search(r"расписан|стратег|приоритет|планиров|переговор|задач|заявк|конфликт|сегодня|календар|сравни|анализ|поручен", question):
        with Session() as db:
            row = db.get(Workspace, DATE)
            bookings, requests = row.meetings, row.requests
            task_items = [task.payload for task in db.scalars(select(Task))]
        plans = calculate("variants", bookings, requests)
        strategy_labels = {
            "priority": "Важные встречи", "max_count": "Больше встреч",
            "compactness": "Плотный график", "heavy_first": "Сложные встречи",
        }
        today = (body.today or date.today()).isoformat()
        active_tasks = [item for item in task_items if not item.get("done")]
        active_tasks.sort(key=lambda item: (item.get("priority", 4), item.get("due") or "9999-12-31"))
        context = {
            "calendarDate": DATE,
            "bookedMeetings": len(bookings),
            "requests": len(requests),
            "tasks": {
                "total": len(task_items), "open": len(active_tasks),
                "overdue": sum(bool(item.get("due")) and item["due"] < today for item in active_tasks),
                "topPriority": [{"title": item["title"], "priority": item.get("priority"), "due": item.get("due") or None}
                                for item in active_tasks[:8]],
            },
            "variants": [{"strategy": strategy_labels[plan["mode"]], **plan["metrics"],
                          "unplaced": [{"code": item["request"]["id"], "reason": item["reason"]}
                                       for item in plan["report"] if not item["meeting"]][:6]}
                         for plan in plans],
        }
    try:
        return {"text": support_answer(body.text, account.role == "manager", context), "source": "deepseek"}
    except AssistantUnavailable as error:
        if context:
            comparison = "\n".join(f"• {plan['strategy']} — {plan['placed']} из {plan['total']}" for plan in context["variants"])
            text = f"Планировщик на {DATE}\n{comparison}"
            if re.search(r"задач|поручен|просроч", question):
                tasks = context["tasks"]
                text = f"Открытых задач {tasks['open']}, просроченных {tasks['overdue']}.\n\n{text}"
            return {"text": text, "note": str(error)}
        raise HTTPException(503, str(error)) from None


@app.post("/api/meetings/lookup")
def meeting_lookup(body: AssistantBody, _=Depends(require_account)):
    return analyze_lookup(body)


@app.post("/api/parse")
def parse_request(body: AssistantBody, _=Depends(require_account)):
    try:
        fields = parse_meeting(body.text)
    except AssistantUnavailable as error:
        raise HTTPException(503, str(error)) from None
    fields["id"] = f"AI-{uuid.uuid4()}"
    if not fields.get("required_participants"):
        raise HTTPException(422, "В запросе не удалось определить обязательных участников. Укажите имена или ID, например E1 и E2.")
    try:
        parsed = MeetingRequest.model_validate(fields)
    except ValidationError:
        raise HTTPException(422, "ИИ не смог определить условия встречи. Уточните запрос или заполните заявку вручную.") from None
    validate_meeting_request(parsed)
    return {**parsed.model_dump(mode="json"), "ai_comment": "Условия извлечены из текста запроса"}


@app.get("/api/schedule/variants")
def variants(pending_only: bool = False, _=Depends(require_account)):
    with Session() as db:
        row = db.get(Workspace, DATE)
        plans = calculate("variants", row.meetings, row.requests, pending_only=pending_only)
        return {"version": row.version, "plans": plans}


@app.post("/api/schedule/apply")
def apply_schedule(body: ApplyBody, _=Depends(require_account)):
    with Session.begin() as db:
        row = db.get(Workspace, DATE)
        if row.version != body.version:
            raise HTTPException(409, "Календарь изменился. Обновите варианты.")
        existing = row.meetings
        proposed = existing
        placement = None
        if body.mode:
            plan = calculate("plan", existing, row.requests, pending_only=body.pending_only, mode=body.mode)
            proposed = plan["schedule"]
            placement = next((item["meeting"] for item in plan["report"] if item["request"]["id"] == body.request_id), None)
        if body.option_id or body.request_id:
            if not body.option_id or not body.request_id:
                raise HTTPException(422, "Вариант заявки не указан.")
            options = calculate("options", existing, row.requests, mode=body.mode or "priority", request_id=body.request_id,
                                forecast=proposed, exclude_placement=placement)
            option = next((item for item in options if item["id"] == body.option_id), None)
            if not option:
                raise HTTPException(409, "Предложенный вариант больше недоступен.")
            updates = [option["meeting"], *(item["meeting"] for item in option["moves"])]
            ids = {item["id"] for item in updates}
            proposed = [item for item in proposed if item["id"] not in ids] + updates
        elif not body.mode:
            raise HTTPException(422, "Стратегия не указана.")
        if not {item["id"] for item in existing} <= {item["id"] for item in proposed}:
            raise HTTPException(409, "В этом варианте теряется уже размещённая встреча.")
        return update_workspace(db, row, meetings=proposed)


@app.get("/api/tasks")
def tasks(_=Depends(require_account)):
    with Session() as db:
        return [task.payload for task in db.scalars(select(Task).order_by(Task.id))]


@app.post("/api/tasks", status_code=201)
def add_task(body: TaskBody, _=Depends(require_account)):
    with Session.begin() as db:
        current = db.get(Task, body.id)
        if current:
            return current.payload
        task = Task(id=body.id, payload=body.model_dump())
        try:
            with db.begin_nested():
                db.add(task)
                db.flush()
        except IntegrityError:
            return db.get(Task, body.id).payload
        return task.payload


@app.patch("/api/tasks/{task_id:path}")
def change_task(task_id: str, done: bool, _=Depends(require_account)):
    with Session.begin() as db:
        task = db.get(Task, task_id)
        if not task:
            raise HTTPException(404, "Задача не найдена.")
        task.payload = {**task.payload, "done": done}
        return task.payload


def public_room(room, account):
    configured_url = os.getenv("FORUM_INVITE_BASE_URL")
    rtc = os.getenv("LIVEKIT_URL")
    if not configured_url and rtc:
        parts = urlsplit(rtc)
        if parts.scheme == "wss":
            configured_url = urlunsplit(("https", parts.netloc, "", "", ""))
    return {"id": room.id, "meeting": room.meeting, "isHost": room.host == account.login_key,
            "invitees": room.invitees if room.host == account.login_key else [], "active": room.active,
            "rtcAvailable": bool(rtc and os.getenv('LIVEKIT_API_KEY') and os.getenv('LIVEKIT_API_SECRET')),
            "inviteBaseUrl": configured_url}


@app.get("/api/rooms")
def own_rooms(account: Account = Depends(require_account)):
    with Session() as db:
        return [room.meeting for room in db.scalars(select(Room).where(Room.host == account.login_key))
                if room.meeting.get("date") and not room.meeting.get("start")]


@app.post("/api/rooms")
def open_room(body: NewRoom, account: Account = Depends(require_account)):
    with Session.begin() as db:
        existing = db.scalar(select(Room).where(Room.meeting_id == body.id))
        if existing:
            return public_room(existing, account)
        meeting = next((item for item in db.get(Workspace, DATE).meetings if item["id"] == body.id), None)
        if not meeting:
            if not body.id.startswith("CALL-"):
                raise HTTPException(404, "Встреча не найдена.")
            meeting = {"id": body.id, "title": body.title.strip(), "date": body.date or DATE,
                       "priority": 3, "format": "online", "start": "", "end": "", "participants": []}
        room = Room(id=str(uuid.uuid4()), meeting_id=body.id, host=account.login_key,
                    meeting=meeting, invitees=meeting["participants"], active=True)
        try:
            with db.begin_nested():
                db.add(room)
                db.flush()
        except IntegrityError:
            room = db.scalar(select(Room).where(Room.meeting_id == body.id))
        return public_room(room, account)


@app.get("/api/rooms/{room_id}")
def join_room(room_id: uuid.UUID, account: Account = Depends(require_account)):
    with Session() as db:
        room = db.get(Room, str(room_id))
        if not room:
            raise HTTPException(404, "Комната не найдена.")
        return public_room(room, account)


def encode_token(secret, claims):
    def compact(data):
        return base64.urlsafe_b64encode(json.dumps(data, separators=(",", ":")).encode()).rstrip(b"=")
    message = compact({"alg": "HS256", "typ": "JWT"}) + b"." + compact(claims)
    signature = base64.urlsafe_b64encode(hmac.new(secret.encode(), message, hashlib.sha256).digest()).rstrip(b"=")
    return (message + b"." + signature).decode()


@app.post("/api/rooms/{room_id}/connect")
def connect_room(room_id: uuid.UUID, request: Request, account: Account = Depends(require_account)):
    url = os.getenv("LIVEKIT_URL")
    key = os.getenv("LIVEKIT_API_KEY")
    secret = os.getenv("LIVEKIT_API_SECRET")
    if not (url and key and secret):
        raise HTTPException(503, "Сервер созвонов не настроен.")
    with Session() as db:
        room = db.get(Room, str(room_id))
        if not room or not room.active:
            raise HTTPException(404, "Комната не найдена.")
    if request.url.scheme == "http" and request.url.hostname in {"127.0.0.1", "localhost", "::1"}:
        url = os.getenv("LIVEKIT_LOCAL_URL") or url
    now = int(time.time())
    token = encode_token(secret, {
        "iss": key, "sub": account.login_key + "-" + secrets_id(), "name": account.name,
        "nbf": now - 5, "exp": now + 900,
        "video": {"roomJoin": True, "room": str(room_id), "canPublish": True, "canSubscribe": True},
    })
    return {"url": url, "token": token}


def secrets_id():
    return uuid.uuid4().hex[:12]


@app.put("/api/rooms/{room_id}/invitees")
def save_invitees(room_id: uuid.UUID, invitees: list[str], account: Account = Depends(require_account)):
    with Session.begin() as db:
        room = db.get(Room, str(room_id))
        if not room or room.host != account.login_key:
            raise HTTPException(403, "Изменить список может организатор.")
        if not set(invitees) <= {person["id"] for person in FIXTURE["employees"]}:
            raise HTTPException(422, "Укажите сотрудников из списка.")
        room.invitees = sorted(set(invitees))
        return public_room(room, account)


def recording_info(recording):
    return {"name": recording.name, "size": recording.size, "type": recording.media_type,
            "storageId": recording.id, "url": f"/api/recordings/{recording.id}/media"}


def get_report(recording, job):
    return {
        "meetingId": recording.meeting_id, "meeting": recording.meeting, "workdayDate": recording.workday_date,
        "recording": recording_info(recording), "status": job.state, "jobId": job.id,
        "updatedAt": datetime.fromtimestamp(recording.created_at / 1_000_000_000, timezone.utc).isoformat(), "isDemo": False,
        "error": job.error, "transcript": job.transcript or [], **(job.result or {}),
    }


@app.get("/api/recordings")
def reports(_=Depends(require_account)):
    groups = {}
    with Session() as db:
        rows = db.execute(select(Recording, RecordingJob).join(RecordingJob).order_by(Recording.created_at.desc(), Recording.id.desc()))
        for recording, job in rows:
            prior = groups.get(recording.meeting_id)
            if prior:
                prior["recordingHistory"].append(recording_info(recording))
            else:
                groups[recording.meeting_id] = {**get_report(recording, job), "recordingHistory": []}
    return groups


@app.post("/api/meetings/{meeting_id}/recordings", status_code=202)
def upload(meeting_id: str, file: UploadFile = File(...), request_id: uuid.UUID = Form(...), account: Account = Depends(require_account)):
    with Session() as db:
        previous = db.scalar(select(Recording).where(Recording.creator == account.login_key, Recording.request_id == str(request_id)))
        if previous:
            if previous.meeting_id != meeting_id:
                raise HTTPException(409, "Этот номер загрузки уже используется.")
            return get_report(previous, db.scalar(select(RecordingJob).where(RecordingJob.recording_id == previous.id)))
        room = db.scalar(select(Room).where(Room.meeting_id == meeting_id))
        meeting = next((item for item in db.get(Workspace, DATE).meetings if item["id"] == meeting_id), None)
        if not meeting and room:
            meeting = room.meeting
        if not meeting:
            raise HTTPException(404, "Встреча не найдена.")

    name = Path((file.filename or "").replace("\\", "/")).name[:240]
    fallback_type = MEDIA_TYPES.get(Path(name).suffix.lower())
    if not fallback_type:
        raise HTTPException(415, "Формат аудио или видео не поддерживается.")
    upload_type = (file.content_type or "").split(";", 1)[0]
    media_type = upload_type if upload_type.startswith(("video/", "audio/")) else fallback_type
    recording_id = str(uuid.uuid4())
    temporary = MEDIA / (recording_id + ".part")
    destination = MEDIA / recording_id
    size = 0
    committed = False
    try:
        with temporary.open("xb") as output:
            while chunk := file.file.read(1024 * 1024):
                size += len(chunk)
                if size > MAX_BYTES:
                    raise HTTPException(413, "Файл превышает допустимый размер.")
                output.write(chunk)
        if not size:
            raise HTTPException(422, "Файл пуст.")
        temporary.replace(destination)
        recording = Recording(id=recording_id, meeting_id=meeting_id, meeting=meeting, workday_date=meeting.get("date") or DATE,
                              creator=account.login_key, request_id=str(request_id), name=name, media_type=media_type,
                              size=size, created_at=time.time_ns())
        job = RecordingJob(id=str(uuid.uuid4()), recording_id=recording_id, state="queued")
        try:
            with Session.begin() as db:
                db.add(recording)
                db.flush()
                db.add(job)
        except IntegrityError:
            with Session() as db:
                prior = db.scalar(select(Recording).where(Recording.creator == account.login_key, Recording.request_id == str(request_id)))
                if not prior or prior.meeting_id != meeting_id:
                    raise HTTPException(409, "Этот номер загрузки уже используется.") from None
                return get_report(prior, db.scalar(select(RecordingJob).where(RecordingJob.recording_id == prior.id)))
        committed = True
        return get_report(recording, job)
    finally:
        temporary.unlink(missing_ok=True)
        if not committed:
            destination.unlink(missing_ok=True)


@app.get("/api/recordings/{recording_id}/media")
def media(recording_id: uuid.UUID, download: bool = False, _=Depends(require_account)):
    with Session() as db:
        recording = db.get(Recording, str(recording_id))
        path = MEDIA / str(recording_id)
        if not recording or not path.is_file():
            raise HTTPException(404, "Запись не найдена.")
        return FileResponse(path, media_type=recording.media_type, filename=recording.name, headers={"X-Content-Type-Options": "nosniff"},
                            content_disposition_type="attachment" if download else "inline")


@app.get("/api/jobs/{job_id}")
def job_detail(job_id: uuid.UUID, _=Depends(require_account)):
    with Session() as db:
        job = db.get(RecordingJob, str(job_id))
        if not job:
            raise HTTPException(404, "Задание не найдено.")
        return get_report(db.get(Recording, job.recording_id), job)


@app.post("/api/jobs/{job_id}/retry", status_code=202)
def retry_job(job_id: uuid.UUID, account: Account = Depends(require_account)):
    with Session.begin() as db:
        job = db.get(RecordingJob, str(job_id))
        recording = db.get(Recording, job.recording_id) if job else None
        if not recording or (recording.creator != account.login_key and account.role != "manager"):
            raise HTTPException(404, "Задание не найдено.")
        if job.state == "failed":
            job.state = "queued"
            job.error = None
            job.lease_until = 0
            job.claim = None
        return get_report(recording, job)


@app.get("/{relative:path}", include_in_schema=False)
def frontend(relative: str):
    if relative == "api" or relative.startswith("api/"):
        raise HTTPException(404)
    requested = (DIST / relative).resolve()
    if requested.is_relative_to(DIST) and requested.is_file():
        return FileResponse(requested)
    index = DIST / "index.html"
    if not index.is_file():
        raise HTTPException(503, "Соберите фронтенд в серверном режиме.")
    return FileResponse(index, headers={"Cache-Control": "no-store"})
