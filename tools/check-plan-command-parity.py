"""Parity check: do the frontend's plan edit command fixtures agree with the backend's Pydantic models?

The same JSON fixtures drive the frontend unit test (src/app/shared/plan/
plan-command.schema.spec.ts, which uses the client-side contract) and this script (which uses the
real models in python-services/app/plan_editor/schemas/commands.py on BuildMind-Platform develop).
Each fixture says whether it must be accepted; a mismatch in either place fails.

Usage (needs Pydantic, which this repository does not install):

    uv run --no-project --with pydantic python tools/check-plan-command-parity.py <path to a BuildMind-Platform checkout>

Nothing is written and nothing is sent anywhere.
"""

import json
import sys
from pathlib import Path

if len(sys.argv) != 2:
    sys.exit("usage: check-plan-command-parity.py <path to a BuildMind-Platform checkout>")

backend = Path(sys.argv[1]) / "python-services"
if not (backend / "app" / "plan_editor" / "schemas" / "commands.py").is_file():
    sys.exit(f"commands.py not found under {backend}")
sys.path.insert(0, str(backend))

from pydantic import ValidationError  # noqa: E402

from app.plan_editor.schemas.commands import PlanEditRequest  # noqa: E402

fixtures = json.loads(
    (Path(__file__).resolve().parent.parent / "src/app/shared/plan/plan-command-fixtures.json").read_text(
        encoding="utf-8"
    )
)

mismatches = []
for case in fixtures:
    try:
        PlanEditRequest.model_validate(case["request"])
        accepted = True
    except ValidationError:
        accepted = False
    # A few values are coerced by Pydantic's lax mode ("1" becomes 1.0, "yes" becomes True) but rejected by
    # the strict .NET validator that runs first at the API. The fixture marks those cases.
    expected = True if case.get("backendPydanticCoerces") else case["valid"]
    if accepted != expected:
        mismatches.append(f"{case['name']}: backend accepted={accepted}, expected {expected}")

valid = sum(1 for c in fixtures if c["valid"])
coerced = sum(1 for c in fixtures if c.get("backendPydanticCoerces"))
print(f"{coerced} fixture(s) are coerced by Pydantic but rejected by the strict .NET validator")
print(f"{len(fixtures)} fixtures ({valid} valid, {len(fixtures) - valid} invalid) checked against the backend models")
if mismatches:
    print("MISMATCHES:")
    for line in mismatches:
        print(" -", line)
    sys.exit(1)
print("All fixtures agree with the backend models.")
