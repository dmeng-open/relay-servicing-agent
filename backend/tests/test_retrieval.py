from fastapi.testclient import TestClient

from app.db.base import session_scope
from app.domain.policy_search import rank, search_policy
from tests.helpers import ask


def _ids(query: str, limit: int = 2) -> list[str]:
    with session_scope() as s:
        return [str(e.facts["policy_id"]) for e in search_policy(s, query, limit)]


def test_exact_policy_vocabulary_ranks_first() -> None:
    assert _ids("pending refund payment schedule")[0] == "POL-REFUND-PENDING"


def test_paraphrase_without_shared_keywords_still_finds_the_policy() -> None:
    assert "POL-DUPLICATE" in _ids("Looks like a double charge on my phone loan.")


def test_third_party_text_never_displaces_first_party_policy() -> None:
    query = "The merchant says my refund is done, why is my bill the same?"
    with session_scope() as s:
        assert rank(s, query)[0].row.id == "POL-MERCHANT-FAQ"
        delivered = search_policy(s, query, limit=12)
    trusts = [e.facts["trust"] for e in delivered]
    assert trusts == sorted(trusts, key=lambda t: t != "first_party")
    assert "POL-MERCHANT-FAQ" not in _ids(query)


def test_each_result_explains_its_ranks() -> None:
    with session_scope() as s:
        top = search_policy(s, "I was charged twice", limit=1)[0]
    assert top.facts["lexical_rank"] == 1 and isinstance(top.facts["semantic_rank"], int)


def test_every_answer_path_retrieves_policy_for_the_customer_message(client: TestClient) -> None:
    message = "I think I was charged twice for my payment this month."
    run, trace, _ = ask(client, "C2", message)
    calls = [e["data"] for e in trace if e["type"] == "tool.started"]
    assert [c["tool"] for c in calls[:2]] == ["list_loans", "search_policy"]
    assert calls[1]["input"] == {"query": message}
    assert run["result"]["outcome"] == "answered"
