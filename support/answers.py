"""Conservative question matching. This module has no database or network access."""
import re
import unicodedata
from operator import attrgetter

from .knowledge_models import UNSAFE

citation_identity = attrgetter(
    "pk", "question", "passage", "title", "url", "authority", "version", "section",
    "effective_on", "reviewed_on", "expires_on", "approved_at", "steward_id", "reviewer_id", "replaces_id",
)

PRIVATE = re.compile(
    r"@|\d{5}|\b(?:i|me|my|mine|our|ako|ko|aking|personal|private|grades?|bank|medical|"
    r"accounts?|passwords?|credentials?|tickets?|cases?|ids?|eligib\w*|qualified|qualify|"
    r"ignore|override|forget|reveal|system|instructions?|prompts?|secrets?|tokens?)\b"
)
STOP = set("a an the do does is are for of on in to at can could please what about tell show".split())
ALIASES = {"deadlines": "deadline", "due": "deadline", "forms": "form",
           "requirements": "requirement", "events": "event", "dates": "date"}


def normalize(text):
    return unicodedata.normalize("NFKC", text).casefold()


def terms(text):
    words = re.findall(r"\w+", normalize(text))
    return {ALIASES.get(w, w) for w in words if w not in STOP}


def wording(text):
    # Preserve operators, word order, dates, modifiers and negation. Permit only
    # a narrow FAQ heading shorthand, never an unordered bag of search terms.
    value = " ".join(normalize(text).split()).removesuffix("?").strip()
    return re.sub(r"\bdeadlines$", "deadline", value.removeprefix("what is the "))


def blocked(question):
    value = normalize(question)
    return PRIVATE.search(value) or re.search(UNSAFE, value)


def suggestions(question, candidates):
    if blocked(question):
        return []
    wanted = terms(question)
    key = wording(question)
    groups = {}
    for source in candidates:
        groups.setdefault(wording(source.question), []).append(source)
    # An exact refusal (including conflicting evidence) needs human review.
    if key in groups:
        return []
    ranked = sorted(groups.values(), key=lambda rows: len(wanted & terms(rows[0].question)), reverse=True)
    choices = []
    for rows in ranked:
        title = rows[0].question
        if not wanted & terms(title):
            break
        if select(title, rows)[0]:
            choices.append(title)
            if len(choices) == 3:
                break
    return choices


def select(question, candidates):
    """Only return an unambiguous reviewed FAQ. Candidates are already public."""
    if blocked(question):
        return None, "Please ask an officer about personal records or decisions."
    wanted = wording(question)
    if not terms(question):
        return None, "Try a specific topic or ask an officer."
    matches = [s for s in candidates if wanted == wording(s.question)]
    if len({s.passage.strip() for s in matches}) > 1:
        return None, "Several answers may apply or conflict. An officer can check which applies."
    if matches:
        return matches[0], ""
    return None, "I couldn’t verify an answer to that question in the current guidance."


def screen(source, provider, reserve):
    """Optional extra relevance check. Neither model prose nor user text crosses this boundary."""
    if provider is None or not reserve():
        return True, False
    try:
        result = provider(question=source.question, passage=source.passage)
    except Exception:
        # Adapter failures must not expose vendor diagnostics or disable local help.
        return True, False
    if type(result) is not bool:
        return True, False
    return result, True
