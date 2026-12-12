import json
import time
from copy import deepcopy
from typing import Dict, List, Optional, Tuple


def time_to_idx(t: str) -> int:
    h, m = map(int, t.split(":"))
    return (h - 9) * 2 + (m // 30)


def idx_to_time(idx: int) -> str:
    total_min = 9 * 60 + idx * 30
    return f"{total_min // 60:02d}:{total_min % 60:02d}"


def calc_dur_slots(duration_min: int) -> int:
    """Округляет длительность вверх до целого числа 30-минутных слотов (минимум 1)."""
    if duration_min <= 0:
        return 1
    return (duration_min + 29) // 30


class HeuristicScheduler:
    def __init__(self, data: dict, mode: str = "priority"):
        self.raw_data = data
        self.mode = mode
        self.workday = data["workday"]
        self.total_slots = time_to_idx(self.workday["end"]) - time_to_idx(self.workday["start"])
        self.employees = {e["id"]: deepcopy(e) for e in data["employees"]}
        self.rooms = {r["id"]: deepcopy(r) for r in data["rooms"]}
        self.scheduled = deepcopy(data["existing_meetings"])
        self.requests = deepcopy(data["meeting_requests"])

        self.emp_busy = {eid: [False] * self.total_slots for eid in self.employees}
        self.room_busy = {rid: [False] * self.total_slots for rid in self.rooms}
        self.slot_meetings: Dict[int, List[dict]] = {i: [] for i in range(self.total_slots)}

        self._init_occupancy()

    def _init_occupancy(self):
        for eid, emp in self.employees.items():
            if emp["mode"] == "day_off" or not emp.get("work_hours"):
                self.emp_busy[eid] = [True] * self.total_slots
                continue

            w_start = max(0, time_to_idx(emp["work_hours"][0]))
            w_end = min(self.total_slots, time_to_idx(emp["work_hours"][1]))
            for i in range(self.total_slots):
                if i < w_start or i >= w_end:
                    self.emp_busy[eid][i] = True

            if emp.get("lunch_break"):
                l_start = max(0, time_to_idx(emp["lunch_break"][0]))
                l_end = min(self.total_slots, time_to_idx(emp["lunch_break"][1]))
                for i in range(l_start, l_end):
                    self.emp_busy[eid][i] = True

            for b in emp.get("busy_slots", []):
                b_start = max(0, time_to_idx(b["start"]))
                b_end = min(self.total_slots, time_to_idx(b["end"]))
                for i in range(b_start, b_end):
                    self.emp_busy[eid][i] = True

        for rid, room in self.rooms.items():
            for b in room.get("busy_slots", []):
                b_start = max(0, time_to_idx(b["start"]))
                b_end = min(self.total_slots, time_to_idx(b["end"]))
                for i in range(b_start, b_end):
                    self.room_busy[rid][i] = True

        for m in self.scheduled:
            m_start = max(0, time_to_idx(m["start"]))
            m_end = min(self.total_slots, time_to_idx(m["end"]))
            for i in range(m_start, m_end):
                self.slot_meetings[i].append(m)

    def _validate_request(self, req: dict) -> Tuple[bool, str]:
        """Проверяет крайние случаи заявки: 0 участников, неизвестные ID, невалидная длительность."""
        req_parts = req.get("required_participants", [])
        if not req_parts:
            return False, "Не указаны обязательные участники (0 человек в заявке)."

        unknown_req = [pid for pid in req_parts if pid not in self.employees]
        if unknown_req:
            return False, f"Неизвестные ID обязательных участников: {', '.join(unknown_req)}."

        dur_min = req.get("duration_min", 0)
        if dur_min <= 0:
            return False, f"Некорректная длительность встречи ({dur_min} мин)."

        dur_slots = calc_dur_slots(dur_min)
        if dur_slots > self.total_slots:
            return False, f"Длительность встречи ({dur_min} мин) превышает весь рабочий день ({self.total_slots * 30} мин)."

        fmt = req.get("format", "online")
        if fmt not in ("in_person", "hybrid", "online"):
            return False, f"Неизвестный формат встречи: '{fmt}'."

        if req.get("preferred_window"):
            win = req["preferred_window"]
            if len(win) != 2 or time_to_idx(win[0]) >= time_to_idx(win[1]):
                return False, f"Некорректное желаемое окно времени: {win}."

        return True, ""

    def _filter_valid_optional(self, opt_parts: List[str]) -> List[str]:
        """Отсеивает несуществующие ID из необязательных участников."""
        return [oid for oid in opt_parts if oid in self.employees]

    def _count_available_slots(self, req: dict) -> int:
        valid, _ = self._validate_request(req)
        if not valid:
            return 0

        dur_slots = calc_dur_slots(req["duration_min"])
        count = 0
        for start_idx in range(self.total_slots - dur_slots + 1):
            if req.get("preferred_window"):
                p_start = time_to_idx(req["preferred_window"][0])
                p_end = time_to_idx(req["preferred_window"][1])
                if start_idx < p_start or (start_idx + dur_slots) > p_end:
                    continue
            if all(
                not self.emp_busy[pid][i]
                for pid in req["required_participants"]
                for i in range(start_idx, start_idx + dur_slots)
            ):
                count += 1
        return count

    def _check_format(self, fmt: str, participants: List[str]) -> Tuple[bool, List[str]]:
        reasons = []
        for pid in participants:
            if pid not in self.employees:
                reasons.append(f"Сотрудник {pid} не найден в базе")
                continue
            emp = self.employees[pid]
            if emp["mode"] == "day_off":
                reasons.append(f"{emp['name']} ({pid}) в отпуске (day_off)")
            elif fmt == "in_person" and emp["mode"] == "remote":
                reasons.append(f"{emp['name']} ({pid}) на удалёнке (remote), не может очно")
        return len(reasons) == 0, reasons

    def _find_rooms(
        self, start_idx: int, dur_slots: int, fmt: str, req_eq: List[str], participants: List[str]
    ) -> Tuple[List[Optional[str]], str]:
        """Возвращает (список подходящих комнат, итоговый формат)."""
        if fmt == "online":
            return [None], "online"

        offline_cnt = sum(1 for pid in participants if self.employees[pid]["mode"] == "office")
        # Крайний случай: гибрид, где все участники на удалёнке -> переводим в online без комнаты
        if fmt == "hybrid" and offline_cnt == 0:
            return [None], "online"

        valid = []
        for rid, room in self.rooms.items():
            if room["capacity"] < offline_cnt:
                continue
            if not set(req_eq).issubset(set(room["equipment"])):
                continue
            if all(not self.room_busy[rid][i] for i in range(start_idx, start_idx + dur_slots)):
                valid.append(rid)

        valid.sort(key=lambda r: self.rooms[r]["capacity"])
        return valid, fmt

    def _score_slot(self, start_idx: int, dur_slots: int, req: dict, opt_avail: List[str]) -> int:
        score = 100
        if req.get("preferred_window"):
            p_start = time_to_idx(req["preferred_window"][0])
            p_end = time_to_idx(req["preferred_window"][1])
            if start_idx >= p_start and (start_idx + dur_slots) <= p_end:
                score += 50
            else:
                score -= 30

        score += len(opt_avail) * 15

        adj_bonus = 35 if self.mode == "compactness" else 5
        for pid in req["required_participants"]:
            if start_idx > 0 and self.emp_busy[pid][start_idx - 1]:
                score += adj_bonus
            if (start_idx + dur_slots) < self.total_slots and self.emp_busy[pid][start_idx + dur_slots]:
                score += adj_bonus
        return score

    def find_best_slot(
        self,
        req: dict,
        override_fmt: str = None,
        override_parts: List[str] = None,
        ignore_window: bool = False,
    ) -> Optional[dict]:
        fmt = override_fmt or req["format"]
        parts = override_parts if override_parts is not None else req["required_participants"]
        if not parts:
            return None

        dur_slots = calc_dur_slots(req["duration_min"])
        if dur_slots > self.total_slots:
            return None

        ok, _ = self._check_format(fmt, parts)
        if not ok:
            return None

        valid_opt = self._filter_valid_optional(req.get("optional_participants", []))
        best = None
        best_score = -(10**9)

        for start_idx in range(self.total_slots - dur_slots + 1):
            if req.get("preferred_window") and not ignore_window:
                p_start = time_to_idx(req["preferred_window"][0])
                p_end = time_to_idx(req["preferred_window"][1])
                if start_idx < p_start or (start_idx + dur_slots) > p_end:
                    continue

            if any(
                self.emp_busy[pid][i]
                for pid in parts
                for i in range(start_idx, start_idx + dur_slots)
            ):
                continue

            rooms, effective_fmt = self._find_rooms(
                start_idx, dur_slots, fmt, req.get("required_equipment", []), parts
            )
            if not rooms:
                continue

            opt_avail = [
                oid
                for oid in valid_opt
                if all(not self.emp_busy[oid][i] for i in range(start_idx, start_idx + dur_slots))
            ]

            score = self._score_slot(start_idx, dur_slots, req, opt_avail)
            if score > best_score:
                best_score = score
                best = {
                    "start": idx_to_time(start_idx),
                    "end": idx_to_time(start_idx + dur_slots),
                    "format": effective_fmt,
                    "room_id": rooms[0],
                    "participants": parts + opt_avail,
                    "score": score,
                }
        return best

    def _can_preempt_at(self, req: dict, start_idx: int, dur_slots: int) -> Tuple[bool, List[dict], Optional[str]]:
        """Проверяет, можно ли вытеснить встречи в интервале и хватит ли ресурсов для текущей заявки."""
        victims = []
        for i in range(start_idx, start_idx + dur_slots):
            for m in self.slot_meetings[i]:
                if m not in victims:
                    victims.append(m)

        if not victims or not all(v["priority"] > req["priority"] for v in victims):
            return False, [], None

        victim_ids = {v["id"] for v in victims}
        parts = req["required_participants"]

        ok_fmt, _ = self._check_format(req["format"], parts)
        if not ok_fmt:
            return False, [], None

        # Проверяем, что все участники свободны от обедов/нерабочих часов и других НЕвытесняемых встреч
        for pid in parts:
            emp = self.employees[pid]
            if emp["mode"] == "day_off" or not emp.get("work_hours"):
                return False, [], None
            w_start = time_to_idx(emp["work_hours"][0])
            w_end = time_to_idx(emp["work_hours"][1])
            if start_idx < w_start or (start_idx + dur_slots) > w_end:
                return False, [], None
            if emp.get("lunch_break"):
                l_start = time_to_idx(emp["lunch_break"][0])
                l_end = time_to_idx(emp["lunch_break"][1])
                if not (start_idx + dur_slots <= l_start or start_idx >= l_end):
                    return False, [], None

            for i in range(start_idx, start_idx + dur_slots):
                if self.emp_busy[pid][i]:
                    # Занят, но не вытесняемой встречей -> нельзя
                    if not any(pid in m["participants"] and m["id"] in victim_ids for m in self.slot_meetings[i]):
                        return False, [], None

        # Проверяем наличие подходящей комнаты (учитывая комнаты, освобождающиеся от жертв)
        if req["format"] == "online":
            return True, victims, None

        offline_cnt = sum(1 for pid in parts if self.employees[pid]["mode"] == "office")
        if req["format"] == "hybrid" and offline_cnt == 0:
            return True, victims, None

        freed_rooms = {v["room_id"] for v in victims if v.get("room_id")}
        for rid, room in sorted(self.rooms.items(), key=lambda x: x[1]["capacity"]):
            if room["capacity"] < offline_cnt:
                continue
            if not set(req.get("required_equipment", [])).issubset(set(room["equipment"])):
                continue
            room_ok = True
            for i in range(start_idx, start_idx + dur_slots):
                if self.room_busy[rid][i]:
                    if not (rid in freed_rooms and any(m.get("room_id") == rid and m["id"] in victim_ids for m in self.slot_meetings[i])):
                        room_ok = False
                        break
            if room_ok:
                return True, victims, rid

        return False, [], None

    def get_compromises(self, req: dict) -> List[str]:
        options = []

        # 1. Сдвиг времени за пределы preferred_window
        if req.get("preferred_window"):
            alt = self.find_best_slot(req, ignore_window=True)
            if alt:
                options.append(f"Сдвинуть время на {alt['start']}–{alt['end']} (вне желаемого окна).")

        # 2. Смена формата (in_person -> hybrid -> online)
        if req["format"] in ["in_person", "hybrid"]:
            for afmt in (["hybrid", "online"] if req["format"] == "in_person" else ["online"]):
                alt = self.find_best_slot(req, override_fmt=afmt, ignore_window=True)
                if alt:
                    r_name = self.rooms[alt["room_id"]]["name"] if alt["room_id"] else "без переговорки"
                    options.append(f"Сменить формат на '{afmt}' ({alt['start']}–{alt['end']}, {r_name}).")
                    break

        # 3. Проведение без одного из участников
        for pid in req["required_participants"]:
            reduced = [p for p in req["required_participants"] if p != pid]
            if not reduced:
                continue
            alt = self.find_best_slot(req, override_parts=reduced, ignore_window=True)
            if alt:
                emp = self.employees[pid]
                options.append(f"Провести без {emp['name']} ({pid}) в {alt['start']}–{alt['end']}.")

        # 4. Безопасное вытеснение менее приоритетной встречи
        dur_slots = calc_dur_slots(req["duration_min"])
        if dur_slots <= self.total_slots:
            for start_idx in range(self.total_slots - dur_slots + 1):
                can_do, victims, room_id = self._can_preempt_at(req, start_idx, dur_slots)
                if can_do:
                    v_names = ", ".join(f"{v['id']} («{v['title']}», приор. {v['priority']})" for v in victims)
                    r_txt = f", комната {self.rooms[room_id]['name']}" if room_id else ""
                    options.append(
                        f"Вытеснить {v_names} и занять слот {idx_to_time(start_idx)}–{idx_to_time(start_idx + dur_slots)}{r_txt}."
                    )
                    break

        return options[:3]

    def _get_sort_key(self, req: dict):
        if self.mode == "priority":
            return (req.get("priority", 4), self._count_available_slots(req), -req.get("duration_min", 0))
        elif self.mode == "max_count":
            return (req.get("duration_min", 0), len(req.get("required_participants", [])), req.get("priority", 4))
        elif self.mode == "compactness":
            return (self._count_available_slots(req), req.get("priority", 4), -req.get("duration_min", 0))
        elif self.mode == "heavy_first":
            return (-req.get("duration_min", 0), -len(req.get("required_participants", [])), req.get("priority", 4))
        return (req.get("priority", 4),)

    def build_schedule(self) -> dict:
        t0 = time.perf_counter()
        sorted_reqs = sorted(self.requests, key=self._get_sort_key)
        report = []

        for req in sorted_reqs:
            is_valid, err_msg = self._validate_request(req)
            if not is_valid:
                report.append({
                    "status": "invalid",
                    "id": req.get("id", "UNKNOWN"),
                    "title": req.get("title", "Без названия"),
                    "priority": req.get("priority", 4),
                    "reason": f"Некорректная заявка: {err_msg}",
                    "compromises": []
                })
                continue

            slot = self.find_best_slot(req)
            if slot:
                room_name = self.rooms[slot["room_id"]]["name"] if slot["room_id"] else "Онлайн"
                report.append({
                    "status": "scheduled",
                    "id": req["id"],
                    "title": req["title"],
                    "priority": req["priority"],
                    "info": f"{slot['start']}–{slot['end']} | {slot['format']} | {room_name} | Участники: {', '.join(slot['participants'])}"
                })
                meeting_obj = {
                    "id": req["id"],
                    "title": req["title"],
                    "priority": req["priority"],
                    "start": slot["start"],
                    "end": slot["end"],
                    "format": slot["format"],
                    "room_id": slot["room_id"],
                    "participants": slot["participants"],
                }
                self.scheduled.append(meeting_obj)
                for i in range(time_to_idx(slot["start"]), time_to_idx(slot["end"])):
                    self.slot_meetings[i].append(meeting_obj)
                    for pid in slot["participants"]:
                        self.emp_busy[pid][i] = True
                    if slot["room_id"]:
                        self.room_busy[slot["room_id"]][i] = True
            else:
                _, reasons = self._check_format(req["format"], req["required_participants"])
                reason_str = "; ".join(reasons) if reasons else "Нет свободного окна для всех участников и переговорки"
                report.append({
                    "status": "conflict",
                    "id": req["id"],
                    "title": req["title"],
                    "priority": req["priority"],
                    "reason": reason_str,
                    "compromises": self.get_compromises(req)
                })

        elapsed_ms = (time.perf_counter() - t0) * 1000
        metrics = self._calculate_metrics(elapsed_ms)
        return {
            "report": report,
            "schedule": sorted(self.scheduled, key=lambda x: x["start"]),
            "metrics": metrics
        }

    def _calculate_metrics(self, elapsed_ms: float) -> dict:
        total_reqs = len(self.requests)
        placed_reqs = len(self.scheduled) - len(self.raw_data["existing_meetings"])
        success_rate = (placed_reqs / total_reqs * 100) if total_reqs else 0

        high_prio_total = sum(1 for r in self.requests if r.get("priority") in (1, 2))
        existing_ids = {m["id"] for m in self.raw_data["existing_meetings"]}
        high_prio_placed = sum(
            1 for m in self.scheduled if m["id"] not in existing_ids and m.get("priority") in (1, 2)
        )
        high_prio_rate = (high_prio_placed / high_prio_total * 100) if high_prio_total else 100

        gaps = 0
        for eid, busy_list in self.emp_busy.items():
            if self.employees[eid]["mode"] == "day_off":
                continue
            for i in range(1, self.total_slots - 1):
                if not busy_list[i] and busy_list[i - 1] and busy_list[i + 1]:
                    gaps += 1

        total_room_slots = len(self.rooms) * self.total_slots
        busy_room_slots = sum(sum(slots) for slots in self.room_busy.values())
        room_util = (busy_room_slots / total_room_slots * 100) if total_room_slots else 0

        return {
            "placed": placed_reqs,
            "total": total_reqs,
            "success_rate": success_rate,
            "high_prio_placed": high_prio_placed,
            "high_prio_total": high_prio_total,
            "high_prio_rate": high_prio_rate,
            "gaps": gaps,
            "room_util": room_util,
            "elapsed_ms": elapsed_ms
        }


def run_all_optima(data: dict):
    optima_configs = [
        (
            "priority",
            "ОПТИМУМ №1: УПОР НА МАКСИМАЛЬНЫЙ ПРИОРИТЕТ (Priority + MRV)",
            "Защищает критически важные встречи (приоритет 1-2) и людей с самым узким окном."
        ),
        (
            "max_count",
            "ОПТИМУМ №2: УПОР НА МАКСИМАЛЬНОЕ КОЛИЧЕСТВО ВСТРЕЧ (Max Count)",
            "Сначала ставит короткие и лёгкие созвоны, чтобы забить максимум заявок по количеству."
        ),
        (
            "compactness",
            "ОПТИМУМ №3: УПОР НА ПЛОТНОСТЬ ГРАФИКА БЕЗ ДЫР (Compactness Focus)",
            "Минимизирует пустые 30-минутные разрывы между встречами у сотрудников."
        ),
        (
            "heavy_first",
            "ОПТИМУМ №4: УПОР НА СЛОЖНЫЕ И МАССОВЫЕ ВСТРЕЧИ (Heavy First)",
            "В первую очередь бронирует комнаты под самые длинные встречи с большим числом людей."
        ),
    ]

    summary = []
    print("\n" + "#" * 80)
    print(f"ГЕНЕРАЦИЯ НЕСКОЛЬКИХ ОПТИМУМОВ РАСПИСАНИЯ (Дата: {data['workday']['date']})")
    print("#" * 80)

    for mode, title, desc in optima_configs:
        scheduler = HeuristicScheduler(data, mode=mode)
        res = scheduler.build_schedule()
        m = res["metrics"]
        summary.append((title, m))

        print("\n" + "=" * 80)
        print(title)
        print(f"За что отвечает: {desc}")
        print("=" * 80)

        print("МЕТРИКИ ЭТОГО ВАРИАНТА:")
        print(f"  • Размещено заявок:        {m['placed']} из {m['total']} ({m['success_rate']:.1f}%)")
        print(f"  • Важные (приоритет 1-2):  {m['high_prio_placed']} из {m['high_prio_total']} ({m['high_prio_rate']:.1f}%)")
        print(f"  • Дыры в графике (30 мин): {m['gaps']} шт.")
        print(f"  • Загрузка переговорок:    {m['room_util']:.1f}%")
        print(f"  • Время расчёта:           {m['elapsed_ms']:.2f} мс\n")

        print("РАЗБОР ЗАЯВОК:")
        for item in res["report"]:
            if item["status"] == "scheduled":
                print(f"  [УСПЕХ]    {item['id']} ({item['title']}, приор. {item['priority']}) -> {item['info']}")
            elif item["status"] == "invalid":
                print(f"  [ОШИБКА]   {item['id']} ({item['title']}) -> {item['reason']}")
            else:
                print(f"  [КОНФЛИКТ] {item['id']} ({item['title']}, приор. {item['priority']}) -> {item['reason']}")
                for idx, comp in enumerate(item["compromises"], 1):
                    print(f"             Компромисс {idx}: {comp}")

        print("\nИТОГОВАЯ СЕТКА ДНЯ ДЛЯ ЭТОГО ОПТИМУМА:")
        for s in res["schedule"]:
            r_name = scheduler.rooms[s["room_id"]]["name"] if s["room_id"] else "Онлайн"
            print(f"  {s['start']}–{s['end']} | [{s['id']}] {s['title']:<32} | {r_name:<22} | {', '.join(s['participants'])}")

    print("\n" + "#" * 80)
    print("СВОДНАЯ ТАБЛИЦА СРАВНЕНИЯ ВСЕХ ОПТИМУМОВ")
    print("#" * 80)
    for title, m in summary:
        short_name = title.split(":")[0]
        print(
            f"{short_name:<12} | Всего: {m['placed']}/{m['total']} ({m['success_rate']:>5.1f}%) | "
            f"Важные (1-2): {m['high_prio_placed']}/{m['high_prio_total']} | "
            f"Дыры: {m['gaps']} | Комнаты: {m['room_util']:>4.1f}%"
        )


def input_new_request(next_num: int) -> dict:
    print("\n--- ДОБАВЛЕНИЕ НОВОЙ ЗАЯВКИ ---")
    title = input("1. Название встречи: ").strip() or f"Новая встреча {next_num}"
    prio_raw = input("2. Приоритет (1 - критический .. 4 - низкий) [2]: ").strip()
    priority = int(prio_raw) if prio_raw.isdigit() and 1 <= int(prio_raw) <= 4 else 2

    dur_raw = input("3. Длительность в минутах (30, 60, 90...) [60]: ").strip()
    try:
        duration_min = int(dur_raw) if dur_raw else 60
    except ValueError:
        duration_min = 60

    fmt = input("4. Формат (in_person / hybrid / online) [online]: ").strip() or "online"
    eq_raw = input("5. Оборудование через запятую (vcs, screen, projector, board или Enter): ").strip()
    required_equipment = [x.strip() for x in eq_raw.split(",") if x.strip()]

    req_raw = input("6. Обязательные участники через запятую (например, E1, E2): ").strip()
    required_participants = [x.strip() for x in req_raw.split(",") if x.strip()]

    opt_raw = input("7. Необязательные участники через запятую (или Enter): ").strip()
    optional_participants = [x.strip() for x in opt_raw.split(",") if x.strip()]

    win_raw = input("8. Желаемое окно времени (например, 10:00-12:00 или Enter): ").strip()
    preferred_window = None
    if "-" in win_raw:
        parts = [x.strip() for x in win_raw.split("-")]
        if len(parts) == 2 and ":" in parts[0] and ":" in parts[1]:
            preferred_window = parts

    return {
        "id": f"REQ-{next_num}",
        "title": title,
        "priority": priority,
        "duration_min": duration_min,
        "format": fmt,
        "required_equipment": required_equipment,
        "required_participants": required_participants,
        "optional_participants": optional_participants,
        "preferred_window": preferred_window,
    }


if __name__ == "__main__":
    with open("schedule_data.json", "r", encoding="utf-8") as f:
        schedule_data = json.load(f)

    run_all_optima(schedule_data)

    while True:
        ans = input("\nДобавить новую заявку и пересчитать все оптимумы? (y/n): ").strip().lower()
        if ans != "y":
            break
        next_id = len(schedule_data["meeting_requests"]) + 1
        new_req = input_new_request(next_id)
        schedule_data["meeting_requests"].append(new_req)
        run_all_optima(schedule_data)
