from datetime import timedelta
from unittest.mock import patch

from django.contrib.auth.models import Group, User
from django.db import DatabaseError
from django.test import TestCase
from django.utils import timezone

from .models import Article, Category, OfficerTerm


class WorkspaceTests(TestCase):
    def sign_in(self, *roles):
        user = User.objects.create_user(username="queue-test")
        user.groups.set([Group.objects.get_or_create(name=role)[0] for role in roles])
        self.client.force_login(user)
        return user

    def test_anonymous_and_expired_officer(self):
        self.assertEqual(self.client.get("/officers/").status_code, 302)
        user = self.sign_in("news.edit")
        OfficerTerm.objects.create(user=user, ends_on=timezone.localdate() - timedelta(days=1))
        self.assertEqual(self.client.get("/officers/").status_code, 302)

    def test_editor_empty_and_navigation(self):
        self.sign_in("news.edit")
        page = self.client.get("/officers/")
        self.assertContains(page, "No drafts or scheduled stories.")
        self.assertContains(page, 'href="/officers/news/"')
        self.assertContains(page, 'method="post" action="/officers/logout/"')
        self.assertContains(page, 'name="csrfmiddlewaretoken"')
        self.assertContains(page, "Loading work queue")
        self.assertIn("no-store", page["Cache-Control"])
        for section in ("documents", "help", "accounts"):
            self.assertNotContains(page, f"/officers/{section}/")

    @patch("portal.officers.summary", return_value=("12 awaiting approval · 0 overdue", True))
    def test_active_work_precedes_quiet_desks_without_reordering_navigation(self, summary):
        self.sign_in("news.edit", "documents.manage")
        page = self.client.get("/officers/")
        self.assertEqual(page.context["queue"][0]["section"], "documents")
        self.assertEqual(page.context["officer_links"][0]["section"], "news")
        self.assertContains(page, "12 awaiting approval")
        self.assertContains(page, 'aria-controls="officer-sections"')

    @patch("portal.officers._news_summary", return_value={"drafts": 1, "review": 0, "scheduled": 0})
    def test_single_draft_has_one_queue_action(self, summary):
        self.sign_in("news.publish")
        page = self.client.get("/officers/")
        self.assertContains(page, "<strong>1 draft</strong>")
        self.assertContains(page, "Review drafts", count=1)
        # One navigation link and one queue action.
        self.assertContains(page, 'href="/officers/news/"', count=2)

    def test_publisher_shared_queue_respects_local_date(self):
        self.sign_in("news.publish")
        today = timezone.localdate()
        category = Category.objects.create(slug="queue", name="Queue")
        for slug, status, offset in [("live", "published", 0), ("later", "published", 1),
                                     ("draft", "draft", 0), ("future", "draft", 1)]:
            Article.objects.create(slug=slug, title="Synthetic headline", category=category,
                                   status=status, published_at=today + timedelta(days=offset))
        page = self.client.get("/officers/")
        self.assertEqual(page.context["news_counts"], {"drafts": 2, "review": 0, "scheduled": 1})
        self.assertContains(page, "Review drafts and schedule stories")

    @patch("portal.officers._news_summary")
    def test_no_news_query_without_access(self, summary):
        self.sign_in("documents.manage", "helpdesk.manage", "accounts.manage")
        page = self.client.get("/officers/")
        summary.assert_not_called()
        self.assertNotContains(page, "/officers/news/")
        for section in ("documents", "help", "accounts"):
            self.assertContains(page, f'href="/officers/{section}/"')

    def test_knowledge_reviewer_has_no_case_action(self):
        self.sign_in("knowledge.manage")
        page = self.client.get("/officers/")
        self.assertContains(page, "Review answers and sources")
        self.assertNotContains(page, "assigned requests")
        self.assertContains(page, 'href="/officers/help/knowledge/"')
        self.assertEqual(self.client.get("/officers/help/knowledge/").status_code, 200)
        self.assertEqual(self.client.get("/officers/help/").status_code, 403)

    @patch("portal.officers._news_summary", side_effect=DatabaseError("internal detail"))
    def test_news_outage_preserves_other_actions(self, summary):
        self.sign_in("news.edit", "documents.manage")
        page = self.client.get("/officers/")
        self.assertContains(page, "News counts are unavailable.")
        self.assertContains(page, "Try again")
        self.assertContains(page, 'href="/officers/documents/"')
        self.assertNotContains(page, "No drafts")
        self.assertNotContains(page, "internal detail")

    def test_distinct_knowledge_and_support_destinations(self):
        self.sign_in("knowledge.manage", "helpdesk.manage", "documents.manage")
        page = self.client.get("/officers/")
        links = {link["url"]: link["summary"] for link in page.context["officer_links"]}
        self.assertEqual(links, {
            "/officers/documents/": "0 awaiting approval · 0 overdue",
            "/officers/help/": "0 assigned to you · 0 unclaimed",
            "/officers/help/knowledge/": "0 awaiting review · 0 current",
        })
        for url in links:
            self.assertEqual(self.client.get(url).status_code, 200)

    def test_term_expiry_across_desks_with_existing_session(self):
        user = self.sign_in("news.publish", "documents.manage", "helpdesk.manage", "knowledge.manage",
                            "accounts.manage")
        term = OfficerTerm.objects.create(user=user, ends_on=timezone.localdate())
        self.client.force_login(user)
        desks = ["/officers/news/", "/officers/documents/", "/officers/help/", "/officers/help/knowledge/"]
        for url in desks:
            self.assertEqual(self.client.get(url).status_code, 200)
        term.ends_on -= timedelta(days=1)
        term.save()
        for url in desks:
            self.assertEqual(self.client.get(url).status_code, 403)
        self.assertEqual(self.client.get("/api/admin/news").status_code, 401)
        self.assertEqual(self.client.get("/officers/accounts/").status_code, 302)
