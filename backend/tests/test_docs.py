"""docs/SYSTEM-DESIGN.md must name every part of the system that exists in code."""

import re
from pathlib import Path
from typing import get_args

import pytest

from app.agent.tools import REGISTRY
from app.api.schemas import ProposalStatus, RunStatus
from app.db.base import Base
from app.main import create_app

ROOT = Path(__file__).resolve().parents[2]
DESIGN = (ROOT / "docs" / "SYSTEM-DESIGN.md").read_text(encoding="utf-8")
FLAT = re.sub(r"\s+", "", DESIGN).lower()


def _parts() -> dict[str, set[str]]:
    app_dir = ROOT / "backend" / "app"
    graph = (app_dir / "agent" / "graph.py").read_text(encoding="utf-8")
    sources = [f.read_text(encoding="utf-8") for f in app_dir.rglob("*.py")]
    emitted = {m for text in sources for m in re.findall(r'emit\("([a-z.]+)"', text)}
    compose_file = (ROOT / "docker-compose.yml").read_text(encoding="utf-8")
    compose = compose_file.split("\nservices:\n", 1)[1].split("\nvolumes:", 1)[0]
    pages = {p.stem.removesuffix("Page") for p in (ROOT / "frontend" / "src" / "features").rglob("*Page.tsx")}
    return {
        "table": set(Base.metadata.tables),
        "route": set(create_app().openapi()["paths"]),
        "graph step": set(re.findall(r'add_node\("(\w+)"', graph)),
        "tool": set(REGISTRY),
        "event type": emitted,
        "run status": set(get_args(RunStatus)),
        "proposal status": set(get_args(ProposalStatus)),
        "compose service": set(re.findall(r"^  (\w+):$", compose, re.MULTILINE)),
        "UI page": pages,
    }


@pytest.mark.parametrize("kind", list(_parts()))
def test_system_design_names_every_part(kind: str) -> None:
    names = _parts()[kind]
    assert names, f"found no {kind} names in code"
    missing = sorted(n for n in names if n not in DESIGN and n.lower() not in FLAT)
    assert not missing, f"docs/SYSTEM-DESIGN.md does not mention these {kind}s: {missing}"
