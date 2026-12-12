import json
import shutil
import subprocess

from forum_db import FIXTURE, ROOT


def calculate(operation, meetings, requests, *, pending_only=False, mode="priority", request_id=None, forecast=None, exclude_placement=None):
    planned = {item.get("sourceRequest", item["id"]) for item in meetings}
    relevant = [item for item in requests if item["id"] not in planned] if pending_only else requests
    input_data = {
        "workday": FIXTURE["workday"],
        "employees": FIXTURE["employees"],
        "rooms": FIXTURE["rooms"],
        "managedMeetingIds": [item["id"] for item in FIXTURE["existing_meetings"]],
        "meetings": meetings if forecast is None else forecast,
        "requests": relevant,
        "allRequests": requests,
    }
    node = shutil.which("node")
    if not node:
        raise RuntimeError("Для планировщика требуется Node.js.")
    completed = subprocess.run(
        [node, str(ROOT / "backend" / "planner_bridge.mjs")],
        input=json.dumps({"operation": operation, "input": input_data, "mode": mode, "requestId": request_id, "excludePlacement": exclude_placement}, ensure_ascii=False),
        capture_output=True, check=True, text=True, encoding="utf-8", timeout=20,
    )
    return json.loads(completed.stdout)
