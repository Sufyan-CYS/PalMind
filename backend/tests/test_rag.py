"""The mentor answers only from PalMind's own content (RAG): strict retrieval gate + quoted, checked answers."""
import json
import re

import pytest

from app.database.session import SessionLocal
from app.services import knowledge


@pytest.fixture()
def rag_llm(monkeypatch):
    """A fake model that answers from the sources it is given (or misbehaves, when told to)."""
    from app.services import llm_service
    state = {"calls": [], "mode": "honest"}

    def chat(messages, **kwargs):
        state["calls"].append({"messages": messages, **kwargs})
        user = messages[-1]["content"]
        first = re.search(r"\[1\] \([^)]*\) (.+)", user).group(1)
        sentence = re.split(r"(?<=[.!؟?])\s+", first)[0]
        if state["mode"] == "invented":  # quotes something that is not in any source
            return json.dumps({"found": True, "answer": "القمر مصنوع من الجبن.", "source": 1,
                               "quote": "القمر مصنوع من الجبن الأصفر اللذيذ"}, ensure_ascii=False)
        if state["mode"] == "not_found":
            return json.dumps({"found": False, "answer": "", "source": 0, "quote": ""})
        return json.dumps({"found": True, "answer": f"شرح لطيف: {sentence}", "source": 1, "quote": sentence},
                          ensure_ascii=False)
    monkeypatch.setattr(llm_service, "available", lambda: True)
    monkeypatch.setattr(llm_service, "chat", chat)
    return state


def _ask(client, headers, message, lang="ar"):
    r = client.post("/api/mentor/ask", json={"message": message, "language": lang}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()["reply"]


@pytest.mark.parametrize("question", ["مين ميسي؟", "شو أحسن لعبة فيديو؟", "كيف بعمل كيكة شوكولاتة", "مين رئيس أمريكا"])
def test_questions_outside_palmind_never_reach_the_model(client, student_headers, rag_llm, question):
    reply = _ask(client, student_headers, question)
    assert reply["meta"]["engine"] == "rules" and reply["meta"]["found"] is False
    assert "لم أجد" in reply["text"] and rag_llm["calls"] == []


@pytest.mark.parametrize("question", ["شو يعني الكسر؟", "كيف بجمع كسرين إلهم نفس المقام؟", "احكيلي عن شجرة الزيتون عند جدي"])
def test_palmind_questions_get_a_quoted_answer_with_its_source(client, student_headers, rag_llm, question):
    reply = _ask(client, student_headers, question)
    assert reply["meta"]["engine"] == "llm" and reply["meta"]["found"] is True
    grounded = reply["meta"]["grounded"]
    assert grounded["title"] and grounded["quote"] and reply["text"].startswith("شرح لطيف")
    assert reply["meta"]["sources"]
    prompt = rag_llm["calls"][0]["messages"]
    assert "ممنوع أي معلومة من خارجها" in prompt[0]["content"] and "[1]" in prompt[1]["content"]
    assert rag_llm["calls"][0]["json_mode"] is True


def test_an_invented_answer_is_thrown_away_for_the_source_text(client, student_headers, rag_llm):
    rag_llm["mode"] = "invented"
    reply = _ask(client, student_headers, "شو يعني الكسر؟")
    assert reply["meta"]["engine"] == "rules" and "الجبن" not in reply["text"]
    assert reply["text"].startswith("وجدت هذا في") and reply["meta"]["found"] is True


def test_model_saying_not_found_falls_back_to_the_source(client, student_headers, rag_llm):
    rag_llm["mode"] = "not_found"
    reply = _ask(client, student_headers, "اشرحلي الأعداد العشرية")
    assert reply["meta"]["engine"] == "rules" and reply["text"].startswith("وجدت هذا في")


def test_without_a_model_the_mentor_still_answers_from_the_content(client, student_headers):
    reply = _ask(client, student_headers, "شو يعني الكسر؟")
    assert reply["meta"]["engine"] == "rules" and reply["meta"]["found"] is True
    assert reply["meta"]["links"] or reply["meta"]["sources"]


def test_search_understands_palestinian_forms_and_english():
    with SessionLocal() as db:
        idx = knowledge.index_for(db, 5)
        for q in ("شو بتعمل النواة بالخلية؟", "كيف بضرب الأعداد الكبيرة", "what is a fraction"):
            hits = idx.search(q, 4, 5)
            assert knowledge.relevant(q, hits, idx), q
        for q in ("كم عاصمة فرنسا", "شو الطقس بكرا"):
            assert not knowledge.relevant(q, idx.search(q, 4, 5), idx), q
    assert knowledge.query_terms("بجمع", {"جمع": 1}) == ["جمع"]
    assert knowledge.terms("الكسور") == knowledge.terms("كسر")


def test_index_covers_lessons_questions_books_stories_and_labs():
    with SessionLocal() as db:
        kinds = {p.kind for p in knowledge.index_for(db, 6).passages}
    assert {"lesson", "question", "book", "story", "lab"} <= kinds


def test_quote_check():
    from app.services.mentor_service import _quote_ok
    src = "عند تساوي المقامات نجمع البسوط ونبقي المقام ثم نبسّط."
    assert _quote_ok("نجمع البسوط ونبقي المقام", src)
    assert _quote_ok("عند تساوي المقامات: نجمع البسوط، ونبقي المقام", src)
    assert not _quote_ok("نضرب البسط في المقام دائمًا", src)


def test_answers_that_add_their_own_facts_are_refused():
    from app.services.mentor_service import _answer_backed
    src = "[1] (درس «الأعداد العشرية») نرتّب الفواصل العشرية تحت بعضها ثم نجمع كالأعداد الصحيحة. مثال: 3.6 + 8.9 = 12.5"
    assert _answer_backed("نرتّب الفواصل العشرية تحت بعضها ثم نجمع، مثل 3.6 + 8.9 = 12.5 يا بطل!", src)
    assert not _answer_backed("نرتّب الفواصل ثم نجمع، مثل 6.1 + 6.0 = 12.1", src)  # invented numbers
    assert not _answer_backed("الأعداد العشرية اخترعها العالم الهولندي سيمون ستيفن في القرن السادس عشر بمدينة بروج", src)
