import json
import sys

request = json.load(sys.stdin)
current_status = request["currentStatus"]["name"]

if current_status == "draft":
    next_status = "submitted"
elif current_status == "submitted":
    next_status = "published"
else:
    next_status = current_status

if next_status == current_status:
    report = f'No transition configured for status "{current_status}".'
else:
    report = f'Status advanced from "{current_status}" to "{next_status}".'

print(json.dumps({"nextStatus": next_status, "report": report}))
