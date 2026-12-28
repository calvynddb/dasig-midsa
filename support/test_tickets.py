from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.cache import cache
from django.db import connection
from django.test import Client, TestCase
from django.utils import timezone

from portal.models import OfficerTerm

from .ticket_models import Ticket, TicketEvent
from .tickets import purge_expired


CONTACT = "/help/contact/"
STATUS = "/help/status/"
INBOX = "/officers/help/"


class TicketTests(TestCase):
    def setUp(self):
        cache.clear()
        self.addCleanup(cache.clear)

    def officer(self, username, role="helpdesk.manage"):
        user = get_user_model().objects.create_user(username)
        user.groups.add(Group.objects.get_or_create(name=role)[0])
        OfficerTerm.objects.create(user=user, ends_on=timezone.localdate())
        return user

    def intake(self, summary="Synthetic question"):
        return {
            "receipt": self.client.get(CONTACT).context["form"]["receipt"].value(),
            "summary": summary, "contact": "demo@example.invalid", "consent": "on",
        }

    def submit(self, summary="Synthetic question"):
        response = self.client.post(CONTACT, self.intake(summary))
        self.assertContains(response, "Request received")
        self.assertIn("no-store", response["Cache-Control"])
        return response.context["reference"]

    def test_validation_replay_and_failure(self):
        data = self.intake()
        for invalid in ({"consent": ""}, {"contact": "invalid"}, {"summary": " "},
                        {"receipt": "forged"}):
            self.assertEqual(self.client.post(CONTACT, data | invalid).status_code, 400)
        self.assertFalse(Ticket.objects.exists())
        cache.clear()
        # Force a real write failure inside the transaction, including rollback.
        with connection.cursor() as cursor:
            cursor.execute("""CREATE TEMP TRIGGER reject_event BEFORE INSERT ON support_ticketevent
                              BEGIN SELECT RAISE(ABORT, 'synthetic failure'); END""")
            self.assertEqual(self.client.post(CONTACT, data).status_code, 503)
            cursor.execute("DROP TRIGGER reject_event")
        self.assertFalse(Ticket.objects.exists())
        data.pop("contact")
        first = self.client.post(CONTACT, data)
        again = self.client.post(CONTACT, data)
        self.assertContains(again, "already received")
        self.assertEqual(first.context["reference"], again.context["reference"])
        self.assertNotEqual(Ticket.objects.get().reference_digest, first.context["reference"])
        self.assertEqual(TicketEvent.objects.count(), 1)

    def test_private_reference_and_expiry(self):
        one = self.submit("<script>private</script>")
        first = Ticket.objects.get()
        two = self.submit("Other case")
        self.assertNotEqual(one, two)
        self.assertNotContains(self.client.get(STATUS, {"reference": one}), "private&lt;")
        other = Client()
        response = other.post(STATUS, {"reference": two, "pk": first.pk, "action": "reply",
                                       "revision": 1, "message": "Additional details"})
        self.assertContains(response, "Other case")
        self.assertNotContains(response, "private&lt;")
        self.assertEqual(first.events.count(), 1)
        response = self.client.post(STATUS, {"reference": one})
        self.assertContains(response, "&lt;script&gt;private")
        self.assertNotContains(response, "Additional details")
        self.assertNotContains(response, "demo@example.invalid")
        Ticket.objects.filter(pk=first.pk).update(expires_at=timezone.now())
        for code in (one, "x" * 43, ""):
            self.assertContains(self.client.post(STATUS, {"reference": code}), "Request unavailable",
                                status_code=404)
        self.assertEqual(purge_expired(), 1)
        self.assertFalse(TicketEvent.objects.filter(ticket_id=first.pk).exists())
        self.assertContains(self.client.post(STATUS, {"reference": two}), "Other case")

    def test_csrf_permission_and_rate_limit(self):
        strict = Client(enforce_csrf_checks=True)
        for url in (CONTACT, STATUS, INBOX + "1/"):
            self.assertEqual(strict.post(url).status_code, 403)
        self.assertEqual(self.client.get(INBOX).status_code, 403)
        for _ in range(10):
            self.assertEqual(self.client.post(STATUS).status_code, 404)
        self.assertEqual(self.client.post(STATUS).status_code, 429)

    def test_assignment_and_history(self):
        code = self.submit()
        ticket = Ticket.objects.get()
        detail = f"{INBOX}{ticket.pk}/"
        user = self.officer("first")
        self.client.force_login(user)
        inbox = self.client.get(INBOX)
        self.assertContains(inbox, "Assign request")
        self.assertNotContains(inbox, "Synthetic question")
        self.assertNotContains(inbox, "demo@example.invalid")
        self.assertEqual(self.client.get(detail).status_code, 404)
        claim = {"action": "claim", "revision": 1}
        self.assertRedirects(self.client.post(detail, claim), detail)
        self.assertContains(self.client.get(detail), "Synthetic question")
        other = Client()
        other.force_login(self.officer("second"))
        self.assertEqual(other.get(detail).status_code, 404)
        for action in ("claim", "reply", "close", "priority"):
            self.assertEqual(other.post(detail, {"action": action, "revision": 2}).status_code, 404)
        priority = {"action": "priority", "revision": 2, "priority": "High"}
        self.assertRedirects(self.client.post(detail, priority), detail)
        self.assertEqual(self.client.post(detail, priority).status_code, 409)
        self.assertRedirects(self.client.post(detail, {"action": "reply", "revision": 3,
                                                       "message": "Please clarify"}), detail)
        reply = {"reference": code, "action": "reply", "revision": 4, "message": "Here are details"}
        self.assertContains(other.post(STATUS, reply), "Please clarify")
        self.assertEqual(other.post(STATUS, reply).status_code, 409)
        self.assertRedirects(self.client.post(detail, {"action": "close", "revision": 5}), detail)
        self.assertEqual(other.post(STATUS, reply | {"revision": 6}).status_code, 409)
        self.assertEqual(list(ticket.events.order_by("pk").values_list("status", flat=True)),
                         ["New", "Assigned", "Assigned", "Waiting", "Assigned", "Resolved"])
        self.assertEqual(ticket.events.last().actor, user)
        self.assertEqual(ticket.events.last().priority, "High")
        user.groups.clear()
        self.assertEqual(self.client.get(detail).status_code, 403)

    def test_unavailable_officer_handoff(self):
        from datetime import timedelta

        successor = self.officer("replacement")
        manager = Client()
        manager.force_login(self.officer("admin", "accounts.manage"))
        for reason in ("inactive", "expired", "removed"):
            with self.subTest(reason=reason):
                self.submit()
                ticket = Ticket.objects.latest("pk")
                detail = f"{INBOX}{ticket.pk}/"
                first = self.officer(reason)
                previous = Client()
                previous.force_login(first)
                self.assertRedirects(previous.post(detail, dict(action="claim", revision=1)), detail)
                self.client.force_login(successor)
                claim = dict(action="claim", revision=2)
                self.assertEqual(self.client.post(detail, claim).status_code, 404)
                if reason == "inactive":
                    first.is_active = False
                    first.save()
                elif reason == "expired":
                    OfficerTerm.objects.filter(user=first).update(ends_on=timezone.localdate() - timedelta(days=1))
                else:
                    first.groups.clear()
                self.assertEqual(manager.get(detail).status_code, 403)
                self.assertEqual(manager.post(detail, claim).status_code, 403)
                inbox = self.client.get(INBOX + "?queue=unclaimed")
                self.assertContains(inbox, f"Assign request {ticket.pk}")
                self.assertNotContains(inbox, "Synthetic question")
                self.assertNotContains(inbox, "demo@example.invalid")
                self.assertEqual(self.client.get(detail).status_code, 404)
                self.assertEqual(self.client.post(detail, dict(action="claim", revision=1)).status_code, 409)
                self.assertRedirects(self.client.post(detail, claim), detail)
                self.assertContains(self.client.get(detail), "Synthetic question")
                self.assertEqual(previous.get(detail).status_code, 403)
                self.assertEqual(previous.post(detail, dict(action="reply", revision=2, message="late")).status_code, 403)
                expiry = ticket.expires_at
                ticket.refresh_from_db()
                self.assertEqual((ticket.assignee, ticket.revision, ticket.expires_at), (successor, 3, expiry))
                self.assertEqual(ticket.events.get(action="Reassigned").actor, successor)
                self.assertEqual(ticket.events.get(action="Assigned").actor, first)

    def test_handover_requires_fresh_claim(self):
        self.submit()
        ticket = Ticket.objects.get()
        detail = f"{INBOX}{ticket.pk}/"
        self.client.force_login(self.officer("officer"))
        self.assertEqual(self.client.post(detail, {"action": "claim", "revision": 1}).status_code, 302)
        self.assertRedirects(self.client.post(detail, {"action": "release", "revision": 2}), INBOX)
        self.assertEqual(self.client.get(detail).status_code, 404)
        self.assertNotContains(self.client.get(INBOX + "?queue=unclaimed"), "Synthetic question")
        self.client.force_login(self.officer("successor"))
        self.assertEqual(self.client.post(detail, {"action": "claim", "revision": 1}).status_code, 409)
        self.assertRedirects(self.client.post(detail, {"action": "claim", "revision": 3}), detail)
        self.assertContains(self.client.get(detail), "Synthetic question")

    def test_revoked_session_and_public_boundaries(self):
        message = "Synthetic confidential message"
        code = self.submit(message)
        ticket = Ticket.objects.get()
        detail = f"{INBOX}{ticket.pk}/"
        officer = self.officer("support-agent")
        self.client.force_login(officer)
        self.assertRedirects(self.client.post(detail, {"action": "claim", "revision": 1}), detail)
        self.assertContains(self.client.get(detail), message)
        self.assertEqual(self.client.get(INBOX + "knowledge/").status_code, 403)

        admin = Client()
        admin.force_login(self.officer("admin", "accounts.manage"))
        self.assertRedirects(admin.post(f"/officers/accounts/{officer.pk}/", {"action": "revoke"}),
                             "/officers/accounts/?updated=1")
        for browser in (admin, self.client):
            self.assertEqual(browser.get(INBOX).status_code, 403)
            self.assertNotContains(browser.get(detail), message, status_code=403)
            self.assertEqual(browser.post(detail, {"action": "close", "revision": 2}).status_code, 403)
        self.assertEqual(ticket.events.count(), 2)

        reader = Client()
        pages = [reader.get(path) for path in ("/", "/news.html", "/api/news", "/resources/", "/help/")]
        pages.append(reader.post("/help/", {"action": "ask", "question": "Confidential"}))
        for page in pages:
            for value in (message, code, "demo@example.invalid"):
                self.assertNotContains(page, value)
        self.assertContains(reader.post(STATUS, {"reference": code}), message)
