"""Publication decisions shared by the queue and write handlers."""
from datetime import date


def display_state(state, publication, today):
    if state == "published" and date.fromisoformat(publication) > date.fromisoformat(today):
        return "scheduled"
    return state


def actions(state, approved, edit, publish):
    choices = {}
    if edit and state != "review":
        choices.update(save="Save draft", submit="Send for review")
    if publish and state == "review":
        choices.update(approve="Approve publication", return_draft="Return to draft")
    if publish and (approved or state != "archived"):
        choices["archive"] = "Archive story"
    return choices


def blocks(body):
    """Match the existing news renderer while keeping every text segment escaped."""
    import re
    for block in re.split(r"\n{2,}", body.replace("\r\n", "\n")):
        block = block.strip()
        if not block:
            continue
        if block.startswith("## "):
            yield block[3:], []
        else:
            parts = re.split(r"\*\*(.+?)\*\*", block)
            yield "", [(part, i % 2) for i, part in enumerate(parts)]
