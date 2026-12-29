import re

from django.test import TestCase

from .models import PROGRAMS


class ScholarJourneys(TestCase):
    def test_snapshot_and_year_order(self):
        self.assertNotContains(self.client.get("/about/"), 'class="cohort-chart"')
        home = self.client.get("/")
        counts = [244, 209, 205, 139]
        self.assertEqual(sum(counts), home.context["scholar_total"])
        self.assertNotContains(home, "Source: MIDSA organizational publication")
        for year, (label, n) in enumerate(zip(("Seniors", "Juniors", "Sophomores", "Freshies"), counts), 1):
            self.assertContains(home, f'{label} <b>{n}</b>')
            self.assertContains(home, f'class="year-{year}"', count=n+1)  # Includes legend

    def test_goals_and_programs_match(self):
        html = self.client.get("/about/").content.decode()
        ids = re.findall(r'<dt id="([^"]+)"', html)
        self.assertEqual(len(set(ids)), 11)
        for fragment in ids:
            self.assertEqual(html.count(f'id="{fragment}"'), 1)
            self.assertEqual(html.count(f'href="#{fragment}"'), 1)
        self.assertEqual(set(PROGRAMS), set(ids))
        self.assertContains(self.client.get("/"), 'href="/about/#programs"')

    def test_empty_help_handoff(self):
        desk = self.client.get("/help/")
        for route in ("contact", "status"):
            self.assertContains(desk, f'href="/help/{route}/"')
        self.assertNotContains(desk, "disabled")
        self.assertContains(desk, 'aria-label="Help Desk"')
        for page in (desk, self.client.get("/")):
            self.assertContains(page, 'class="ask-compose"')
            self.assertContains(page, 'name="question"')
            self.assertContains(page, 'role="log"')
            self.assertContains(page, 'src="/help/ask.js"')
