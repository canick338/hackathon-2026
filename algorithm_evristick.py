import json
from copy import deepcopy
from typing import Dict, List, Optional, Tuple


def time_to_idx(t: str) -> int:
    h, m = map(int, t.split(":"))
    return (h - 9) * 2 + (m // 30)


def idx_to_time(idx: int) -> str:
    total_min = 9 * 60 + idx * 30
    return f"{total_min // 60:02d}:{total_min % 60:02d}"


class HeuristicScheduler:
    def __init__(self, data: dict):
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

        for pid in req["required_participants"]:
            if start_idx > 0 and self.emp_busy[pid][start_idx - 1]:
                score += 5
            if (start_idx + dur_slots) < self.total_slots and self.emp_busy[pid][start_idx + dur_slots]:
                score += 5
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

    def solve(self):
        sorted_reqs = sorted(
            self.requests,
            key=lambda r: (r["priority"], self._count_available_slots(r), -r["duration_min"]),
        )

        print("=" * 70)
        print(f"ОТЧЁТ ПО ОБРАБОТКЕ ЗАЯВОК (Дата: {self.workday['date']})")
        print("=" * 70)

        for req in sorted_reqs:
            slot = self.find_best_slot(req)
            if slot:
                room_name = self.rooms[slot["room_id"]]["name"] if slot["room_id"] else "Онлайн"
                print(f"[УСПЕХ] {req['id']} | {req['title']} (Приоритет: {req['priority']})")
                print(f"   -> Время: {slot['start']}–{slot['end']} | Формат: {slot['format']} | Комната: {room_name}")
                print(f"   -> Участники: {', '.join(slot['participants'])} (Балл: {slot['score']})\n")

                self.scheduled.append(
                    {
                        "id": req["id"],
                        "title": req["title"],
                        "priority": req["priority"],
                        "start": slot["start"],
                        "end": slot["end"],
                        "format": slot["format"],
                        "room_id": slot["room_id"],
                        "participants": slot["participants"],
                    }
                )
                for i in range(time_to_idx(slot["start"]), time_to_idx(slot["end"])):
                    for pid in slot["participants"]:
                        self.emp_busy[pid][i] = True
                    if slot["room_id"]:
                        self.room_busy[slot["room_id"]][i] = True
            else:
                _, reasons = self._check_format(req["format"], req["required_participants"])
                reason_str = "; ".join(reasons) if reasons else "Нет свободного окна для всех участников и переговорки"
                print(f"[КОНФЛИКТ] {req['id']} | {req['title']} (Приоритет: {req['priority']})")
                print(f"   -> Причина: {reason_str}")
                print("   -> Предлагаемые компромиссы:")
                for idx, comp in enumerate(self.get_compromises(req), 1):
                    print(f"      {idx}. {comp}")
                print()

        print("=" * 70)
        print("ИТОГОВОЕ РАСПИСАНИЕ ДНЯ (ХРОНОЛОГИЧЕСКИ)")
        print("=" * 70)
        for m in sorted(self.scheduled, key=lambda x: x["start"]):
            r_name = self.rooms[m["room_id"]]["name"] if m["room_id"] else "Онлайн"
            print(f"{m['start']}–{m['end']} | [{m['id']}] {m['title']:<32} | {r_name:<22} | Участники: {', '.join(m['participants'])}")


if __name__ == "__main__":
    with open("schedule_data__bg8X2.json", "r", encoding="utf-8") as f:
        schedule_data = json.load(f)

    scheduler = HeuristicScheduler(schedule_data)
    scheduler.solve()
