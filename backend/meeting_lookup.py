import re
from datetime import date, timedelta

from sqlalchemy import select

from forum_db import FIXTURE, Recording, RecordingJob, Session, Workspace

WEEKDAYS = (
    "понедельник", "вторник", "сред", "четверг", "пятниц", "суббот", "воскресен",
)
ROOM_NAMES = {
    "R1": r"альф\w*", "R2": r"бет\w*", "R3": r"гамм\w*", "R4": r"омег\w*",
}


def normalize(text):
    return text.casefold().replace("ё", "е")


def lookup_date(question, today, calendar_date):
    iso = re.search(r"\b\d{4}-\d{2}-\d{2}\b", question)
    numeric = re.search(r"(?<!\d)(\d{1,2})\.(\d{1,2})(?:\.(\d{4}))?(?!\d)", question)
    try:
        if iso:
            return date.fromisoformat(iso.group())
        if numeric:
            return date(int(numeric[3] or calendar_date.year), int(numeric[2]), int(numeric[1]))
    except ValueError:
        raise ValueError("Укажите дату в формате ДД.ММ.ГГГГ.") from None
    if "позавчера" in question:
        return today - timedelta(days=2)
    if "вчера" in question:
        return today - timedelta(days=1)
    if "сегодня" in question:
        return today
    for weekday, word in enumerate(WEEKDAYS):
        if re.search(rf"\b{word}\w*\b", question):
            delta = (today.weekday() - weekday) % 7
            if (not delta and "прошл" in question) or (delta < 7 and "позапрошл" in question):
                delta += 7
            return today - timedelta(days=delta)
    return None


def lookup_meeting(question, today):
    question = normalize(question)
    calendar_date = date.fromisoformat(FIXTURE["workday"]["date"])
    try:
        target = lookup_date(question, today, calendar_date)
    except ValueError as error:
        return {"text": str(error)}
    room_id = next((key for key, name in ROOM_NAMES.items() if re.search(rf"\b(?:{key.lower()}|{name})\b", question)), None)
    time = re.search(r"\b(?:в|на)\s+([01]?\d|2[0-3])(?::([0-5]\d)|(?=\s|$))", question)
    start = f"{int(time[1]):02}:{time[2] or '00'}" if time else None
    titles = re.findall(r"[«\"]([^»\"]+)[»\"]", question)
    fillers = {"можешь", "расскажи", "покажи", "итоги", "резюме", "протокол", "записи", "встречи", "встрече",
               "какие", "были", "решения", "договорились", "обсуждали", "закончилось", "созвона", "созвоне"}
    keywords = set(re.findall(r"[a-zа-я]{4,}", question)) - fillers
    with Session() as db:
        row = db.get(Workspace, calendar_date.isoformat())
        archive = {}
        for record, job in db.execute(select(Recording, RecordingJob).join(RecordingJob).order_by(Recording.created_at.desc())):
            archive.setdefault((record.workday_date, record.meeting_id), (record, job))
        entries = {(calendar_date.isoformat(), meeting["id"]): meeting for meeting in (row.meetings if row else [])}
        for key, (record, _) in archive.items():
            entries.setdefault(key, record.meeting)

        def matching(meeting):
            return (
                (not room_id or meeting.get("room_id") == room_id)
                and (not start or meeting.get("start") == start)
                and (not titles or any(title in normalize(meeting["title"]) for title in titles))
            )

        matches = [(key, meeting) for key, meeting in entries.items() if matching(meeting)]
        if target:
            selected = [(key, meeting) for key, meeting in matches if key[0] == target.isoformat()]
        else:
            selected = matches
        if not (room_id or start or titles):
            by_title = [(key, meeting) for key, meeting in selected
                        if keywords & set(re.findall(r"[a-zа-я]{4,}", normalize(meeting["title"])))]
            if by_title:
                selected = by_title
            elif not target:
                return {"text": "Чтобы найти протокол, укажите название встречи, дату, время или переговорную."}
        if not selected:
            target_label = target.strftime("%d.%m.%Y") if target else "запрошенные условия"
            text = f"В календаре и записях нет совпадения на {target_label}."
            if len(matches) == 1 and target:
                key, meeting = matches[0]
                alternative = date.fromisoformat(key[0]).strftime("%d.%m.%Y")
                text += f" Есть похожая встреча «{meeting['title']}» {alternative} в {meeting.get('start') or 'неуказанное время'}. Если речь о ней, укажите эту дату."
            return {"text": text}
        if len(selected) > 1:
            labels = [f"«{meeting['title']}» {date.fromisoformat(key[0]):%d.%m.%Y}" for key, meeting in selected[:4]]
            return {"text": "Нашёл несколько встреч. Уточните название или время: " + ", ".join(labels) + "."}
        key, meeting = selected[0]
        heading = f"«{meeting['title']}», {date.fromisoformat(key[0]):%d.%m.%Y}"
        if meeting.get("start"):
            heading += f" в {meeting['start']}"
        report = archive.get(key)
        if not report:
            return {"text": f"{heading}. У встречи пока нет записи или протокола."}
        _, job = report
        summary = (job.result or {}).get("summary")
        if job.state == "ready" and summary:
            saved = job.result
            return {"text": f"{heading}.\n\n{summary}", "meetingId": key[1], "analysisContext": {
                "meeting": heading, "summary": summary, "decisions": saved.get("decisions", []),
                "questions": saved.get("questions", []),
                "actions": [{key: value for key, value in item.items() if key in {"title", "due"}}
                            for item in saved.get("actions", [])],
            }}
        return {"text": f"{heading}. Запись найдена, итоговый протокол ещё не готов.", "meetingId": key[1]}
