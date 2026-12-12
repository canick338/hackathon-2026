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
            if emp["mode"] == "day_off" or not emp["work_hours"]:
                self.emp_busy[eid] = [True] * self.total_slots
                continue

            w_start = time_to_idx(emp["work_hours"][0])
            w_end = time_to_idx(emp["work_hours"][1])
            for i in range(self.total_slots):
                if i < w_start or i >= w_end:
                    self.emp_busy[eid][i] = True

            if emp["lunch_break"]:
                l_start = time_to_idx(emp["lunch_break"][0])
                l_end = time_to_idx(emp["lunch_break"][1])
                for i in range(l_start, l_end):
                    self.emp_busy[eid][i] = True

            for b in emp.get("busy_slots", []):
                for i in range(time_to_idx(b["start"]), time_to_idx(b["end"])):
                    self.emp_busy[eid][i] = True

        for rid, room in self.rooms.items():
            for b in room.get("busy_slots", []):
                for i in range(time_to_idx(b["start"]), time_to_idx(b["end"])):
                    self.room_busy[rid][i] = True

        for m in self.scheduled:
            for i in range(time_to_idx(m["start"]), time_to_idx(m["end"])):
                self.slot_meetings[i].append(m)

    def _count_available_slots(self, req: dict) -> int:
        dur_slots = req["duration_min"] // 30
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
            emp = self.employees[pid]
            if emp["mode"] == "day_off":
                reasons.append(f"{emp['name']} ({pid}) в отпуске (day_off)")
            elif fmt == "in_person" and emp["mode"] == "remote":
                reasons.append(f"{emp['name']} ({pid}) на удалёнке (remote), не может очно")
        return len(reasons) == 0, reasons

    def _find_rooms(
        self, start_idx: int, dur_slots: int, fmt: str, req_eq: List[str], participants: List[str]
    ) -> List[Optional[str]]:
        if fmt == "online":
            return [None]

        offline_cnt = sum(1 for pid in participants if self.employees[pid]["mode"] == "office")
        valid = []
        for rid, room in self.rooms.items():
            if room["capacity"] < offline_cnt:
                continue
            if not set(req_eq).issubset(set(room["equipment"])):
                continue
            if all(not self.room_busy[rid][i] for i in range(start_idx, start_idx + dur_slots)):
                valid.append(rid)

        valid.sort(key=lambda r: self.rooms[r]["capacity"])
        return valid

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

        # Усиленный вес за отсутствие дыр в режиме compactness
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
        dur_slots = req["duration_min"] // 30

        ok, _ = self._check_format(fmt, parts)
        if not ok:
            return None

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

            rooms = self._find_rooms(
                start_idx, dur_slots, fmt, req.get("required_equipment", []), parts
            )
            if not rooms:
                continue

            opt_avail = [
                oid
                for oid in req.get("optional_participants", [])
                if all(not self.emp_busy[oid][i] for i in range(start_idx, start_idx + dur_slots))
            ]

            score = self._score_slot(start_idx, dur_slots, req, opt_avail)
            if score > best_score:
                best_score = score
                best = {
                    "start": idx_to_time(start_idx),
                    "end": idx_to_time(start_idx + dur_slots),
                    "format": fmt,
                    "room_id": rooms[0],
                    "participants": parts + opt_avail,
                    "score": score,
                }
        return best

    def get_compromises(self, req: dict) -> List[str]:
        options = []

        if req.get("preferred_window"):
            alt = self.find_best_slot(req, ignore_window=True)
            if alt:
                options.append(f"Сдвинуть время на {alt['start']}–{alt['end']} (вне желаемого окна).")

        if req["format"] in ["in_person", "hybrid"]:
            for afmt in (["hybrid", "online"] if req["format"] == "in_person" else ["online"]):
                alt = self.find_best_slot(req, override_fmt=afmt, ignore_window=True)
                if alt:
                    r_name = self.rooms[alt["room_id"]]["name"] if alt["room_id"] else "без переговорки"
                    options.append(f"Сменить формат на '{afmt}' ({alt['start']}–{alt['end']}, {r_name}).")
                    break

        for pid in req["required_participants"]:
            reduced = [p for p in req["required_participants"] if p != pid]
            if not reduced:
                continue
            alt = self.find_best_slot(req, override_parts=reduced, ignore_window=True)
            if alt:
                emp = self.employees[pid]
                options.append(f"Провести без {emp['name']} ({pid}) в {alt['start']}–{alt['end']}.")

        dur_slots = req["duration_min"] // 30
        for start_idx in range(self.total_slots - dur_slots + 1):
            victims = []
            for i in range(start_idx, start_idx + dur_slots):
                for m in self.slot_meetings[i]:
                    if m not in victims:
                        victims.append(m)
            if victims and all(v["priority"] > req["priority"] for v in victims):
                v_names = ", ".join(f"{v['id']} («{v['title']}», приор. {v['priority']})" for v in victims)
                options.append(f"Вытеснить {v_names} и занять слот {idx_to_time(start_idx)}–{idx_to_time(start_idx + dur_slots)}.")
                break

        return options[:3]

    def _get_sort_key(self, req: dict):
        if self.mode == "priority":
            return (req["priority"], self._count_available_slots(req), -req["duration_min"])
        elif self.mode == "max_count":
            return (req["duration_min"], len(req["required_participants"]), req["priority"])
        elif self.mode == "compactness":
            return (self._count_available_slots(req), req["priority"], -req["duration_min"])
        elif self.mode == "heavy_first":
            return (-req["duration_min"], -len(req["required_participants"]), req["priority"])
        return (req["priority"],)

    def build_schedule(self) -> dict:
        t0 = time.perf_counter()
        sorted_reqs = sorted(self.requests, key=self._get_sort_key)
        report = []

        for req in sorted_reqs:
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
                self.scheduled.append({
                    "id": req["id"],
                    "title": req["title"],
                    "priority": req["priority"],
                    "start": slot["start"],
                    "end": slot["end"],
                    "format": slot["format"],
                    "room_id": slot["room_id"],
                    "participants": slot["participants"],
                })
                for i in range(time_to_idx(slot["start"]), time_to_idx(slot["end"])):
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

        high_prio_total = sum(1 for r in self.requests if r["priority"] in (1, 2))
        existing_ids = {m["id"] for m in self.raw_data["existing_meetings"]}
        high_prio_placed = sum(
            1 for m in self.scheduled if m["id"] not in existing_ids and m["priority"] in (1, 2)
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
    priority = int(prio_raw) if prio_raw.isdigit() else 2

    dur_raw = input("3. Длительность в минутах (30, 60, 90...) [60]: ").strip()
    duration_min = int(dur_raw) if dur_raw.isdigit() else 60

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
        if len(parts) == 2:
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

