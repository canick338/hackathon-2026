import json
import logging
import os
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from forum_db import FIXTURE, api_key

log = logging.getLogger("forum.ai")


class AssistantUnavailable(RuntimeError):
    pass


def complete_json(prompt, question, max_tokens):
    key = api_key()
    if not key:
        raise AssistantUnavailable("DeepSeek не настроен.")
    payload = {
        "model": os.getenv("DEEPSEEK_MODEL", "deepseek-flash"),
        "messages": [{"role": "system", "content": prompt}, {"role": "user", "content": question}],
        "response_format": {"type": "json_object"}, "thinking": {"type": "disabled"}, "max_tokens": max_tokens,
    }
    request = Request(
        "https://api.deepseek.com/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode(),
        headers={"Authorization": f"Bearer {key}", "Content-Type": "application/json; charset=utf-8"},
    )
    try:
        with urlopen(request, timeout=12) as response:
            content = json.load(response)["choices"][0]["message"]["content"]
        result = json.loads(content)
        if not isinstance(result, dict):
            raise ValueError("Expected JSON object")
        return result
    except HTTPError as error:
        log.warning("DeepSeek returned HTTP %s", error.code)
    except (OSError, URLError, ValueError, KeyError, TypeError, IndexError) as error:
        log.warning("DeepSeek assistant request failed: %s", type(error).__name__)
    raise AssistantUnavailable("DeepSeek временно недоступен. Попробуйте ещё раз.")


def support_answer(question, manager, context=None):
    role_context = (
        "Руководитель выдаёт аккаунты через «Управление доступом»."
        if manager else "Сотрудник получает логин и пароль у руководителя."
    )
    prompt = (
        "Ты аналитический помощник ФОРУМ ERP. Отвечай на русском. При сравнении приводи числа, объясняй компромиссы "
        "и предлагай конкретное следующее действие. Если метрики совпадают, скажи об этом. "
        "Верни JSON {\"answer\":\"ответ обычным текстом без Markdown\"}. Используй только справку и данные запроса. "
        "Не выдумывай факты, встречи или решения. Перечисляй только доступные факты. "
        "В «Умном планировщике» можно добавить заявку или импортировать JSON, сравнить стратегии и применить вариант. "
        "В «Записях встреч» можно открыть комнату, показать приглашение ссылкой или QR, "
        "загрузить запись, открыть протокол и выгрузить HTML-отчёт. "
        "Чтобы открыть разговор на телефоне, нужна одна Wi-Fi сеть и HTTPS с доверенным сертификатом. "
        "Задачи и приоритеты доступны в «Аналитике». " + role_context
    )
    payload = json.dumps({"question": question, "workspace": context}, ensure_ascii=False)
    answer = complete_json(prompt, payload, 750).get("answer")
    if not isinstance(answer, str) or not answer.strip():
        raise AssistantUnavailable("DeepSeek вернул пустой ответ.")
    return answer.strip()[:2400]


def analyze_meeting_summary(question, summary):
    result = complete_json(
        "Ответь по приведённым итогам встречи. Верни JSON {\"answer\":\"ответ\"}. "
        "Выдели важные решения, открытые вопросы и следующий шаг, если они есть в данных. "
        "Не выдумывай детали, сроки и ответственных. Если ответ отсутствует в данных, скажи об этом.",
        json.dumps({"question": question, "meeting_context": summary}, ensure_ascii=False),
        650,
    ).get("answer")
    if not isinstance(result, str) or not result.strip():
        raise AssistantUnavailable("DeepSeek вернул пустой анализ.")
    return result.strip()[:3000]


def parse_meeting(text):
    people = [{"id": person["id"], "name": person["name"], "role": person["role"]} for person in FIXTURE["employees"]]
    prompt = (
        "Извлеки условия встречи. Верни JSON с полями title, priority (1–4, по умолчанию 3), duration_min "
        "(целое число, по умолчанию 30), format (online, hybrid или in_person, по умолчанию online), "
        "required_participants (массив ID), optional_participants (массив ID), preferred_window "
        "(два времени HH:MM или null). Добавляй только участников, явно названных по имени, роли или ID. "
        "Если участники не названы, верни пустой массив. Не добавляй неизвестные ID. Список сотрудников: "
        + json.dumps(people, ensure_ascii=False)
    )
    return complete_json(prompt, text, 480)
