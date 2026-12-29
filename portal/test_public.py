from datetime import date, timedelta
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlsplit

from django.db import connection
from django.test import TestCase
from django.utils import timezone

from .models import Article, Category, MediaAsset


class Page(HTMLParser):
    """Inspect links and metadata as delivered, without running scripts."""

    def __init__(self, response):
        super().__init__()
        self.links = []
        self.meta = {}
        self.canonicals = []
        self.feed(response.content.decode())

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a" and "href" in attrs:
            self.links.append(urlsplit(attrs["href"]))
        elif tag == "meta" and "content" in attrs:
            self.meta[attrs.get("property") or attrs.get("name")] = attrs["content"]
        elif tag == "link" and attrs.get("rel") == "canonical":
            self.canonicals.append(attrs["href"])

    def queries(self, path):
        return [parse_qs(link.query) for link in self.links if link.path.lstrip("/") == path]

    def stories(self):
        return [query["slug"][0] for query in self.queries("article.html")]


class PublicPages(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.events = Category.objects.create(slug="gatherings", name="Gatherings")
        cls.other = Category.objects.create(slug="reports", name="Reports")
        cls.start = date(timezone.localdate().year - 1, 1, 1)

    def test_home_summary_query_stays_small(self):
        for i in range(5):
            self.story(f"fixture-{i}", body="x" * 100000)
        with self.assertNumQueries(2) as queries:  # News and published highlights
            page = self.client.get("/")
            self.assertEqual(len(Page(page).stories()), 4)
        self.assertIn("portal_highlightrevision", queries.captured_queries[1]["sql"])
        for column in ("body", "credit", "caption", "original_name", "checksum"):
            self.assertNotIn(f'"{column}"', queries.captured_queries[0]["sql"])

    def story(self, slug, day=0, **fields):
        fields.setdefault("title", slug.title())
        fields.setdefault("published_at", self.start + timedelta(days=day))
        fields.setdefault("category", self.events)
        fields.setdefault("status", "published")
        return Article.objects.create(slug=slug, **fields)

    def test_card_author_and_category_fallback(self):
        self.story("named", author="// First Author, Second Author via MIDSA Bulletin")
        self.story("single", author="Solo Author via MIDSABulletin")
        self.story("anonymous")
        response = self.client.get("/news.html")
        for label in ("First Author", "Solo Author", self.events.name):
            self.assertContains(response, f'<div class="meta">{label} <time', count=1)
        self.assertNotContains(response, "Second Author")

    def test_preview_only_word_limit(self):
        prefix = "word " * 34 + "last"
        excerpt = prefix + ", more text."
        self.story("long", excerpt=excerpt, body="Complete article.")
        self.story("short", excerpt="Short lead.")
        self.story("other")
        for path in ("/", "/news.html", "/article.html?slug=other"):
            response = self.client.get(path)
            self.assertContains(response, "<p>" + prefix + "....</p>")
            self.assertContains(response, "<p>Short lead....</p>")
            self.assertNotContains(response, excerpt)
        detail = self.client.get("/article.html?slug=long")
        self.assertContains(detail, excerpt)
        self.assertContains(detail, "<p>Complete article.</p>")

    def test_empty_pages_keep_navigation(self):
        for path in ("/", "/midsa.html", "/news.html"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertContains(response, "Help Desk")
                self.assertContains(response, "Resources")
                self.assertNotContains(response, "No stories match")
                self.assertEqual(Page(response).stories(), [])

    def test_featured_home_newest_archive_and_related_by_category(self):
        self.story("pinned", featured=True)
        self.story("report", 1, category=self.other)
        self.story("current", 2)
        self.story("latest", 3, category=self.other)
        for path in ("/", "/midsa.html"):
            self.assertEqual(Page(self.client.get(path)).stories(), ["pinned", "latest", "current", "report"])
        archive = Page(self.client.get("/news.html"))
        self.assertEqual(archive.stories(), ["latest", "current", "report", "pinned"])
        detail = Page(self.client.get("/article.html?slug=current"))
        self.assertEqual(detail.stories(), ["pinned", "latest", "report"])

    def test_publication_boundary_and_withdrawal(self):
        today = timezone.localdate()
        live = self.story("visible", published_at=today)
        self.story("draft", status="draft", featured=True, title="Confidential draft")
        self.story("future", published_at=today + timedelta(days=1), featured=True,
                   title="Confidential schedule")
        for path in ("/", "/midsa.html", "/news.html", "/article.html?slug=visible"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertContains(response, live.title)
                self.assertNotContains(response, "Confidential")
        live.status = "draft"
        live.save()
        for slug in ("", "missing", "draft", "future", "visible"):
            with self.subTest(slug=slug):
                url = "/article.html?slug=" + slug
                self.assertNotContains(self.client.get(url), "Confidential", status_code=404)
                self.assertEqual(self.client.head(url).status_code, 404)

    def test_combined_filters_and_pagination_preserve_search(self):
        for i in range(10):
            self.story(f"item-{i}", i, excerpt="Science & art")
        self.story("wrong-category", 15, category=self.other, title="Science & art")
        self.story("wrong-year", -1, title="Science & art")
        self.story("unrelated", 16)
        params = {"category": self.events.slug, "year": str(self.start.year), "q": "SCIENCE & art"}
        first = Page(self.client.get("/news.html", params))
        self.assertEqual(first.stories(), [f"item-{i}" for i in range(9, 0, -1)])
        params["page"] = "2"
        self.assertIn({k: [v] for k, v in params.items()}, first.queries("news.html"))
        second = Page(self.client.get("/news.html", params))
        self.assertEqual(second.stories(), ["item-0"])

    def test_stale_category_keeps_title_search(self):
        self.story("match", title="Field survey")
        self.story("second", 1, title="Second survey", category=self.other)
        self.story("unrelated", 2)
        response = self.client.get("/news.html", {"category": "retired", "q": "SURVEY"})
        self.assertContains(response, "unavailable")
        self.assertEqual(Page(response).stories(), ["second", "match"])

    def test_detail_metadata_and_escaped_content(self):
        article = self.story("stable", title='Résumé & "updates"', excerpt="Research & outreach",
                             author="Test Author", body="## Next steps\n\n<script>unsafe()</script>")
        response = self.client.get("/article.html?slug=stable&q=updates&page=2", secure=True)
        page = Page(response)
        canonical = "https://testserver/article.html?slug=stable"
        self.assertEqual(page.canonicals, [canonical])
        self.assertEqual(page.meta["og:url"], canonical)
        self.assertIn(article.title, page.meta["og:title"])
        self.assertEqual(page.meta["og:description"], article.excerpt)
        self.assertContains(response, article.author)
        self.assertContains(response, f'datetime="{article.published_at.isoformat()}"')
        self.assertContains(response, "<h2>Next steps</h2>", html=True)
        self.assertContains(response, "&lt;script&gt;unsafe()&lt;/script&gt;")
        self.assertNotContains(response, "<script>unsafe()")
        self.assertEqual(page.stories(), [])

    def test_storage_failure_is_distinct_from_no_results(self):
        def unavailable(execute, sql, params, many, context):
            if Article._meta.db_table in sql:
                return execute("SELECT * FROM missing_article_table", (), False, context)
            return execute(sql, params, many, context)

        with connection.execute_wrapper(unavailable):
            for path in ("/", "/news.html", "/article.html?slug=missing"):
                with self.subTest(path=path):
                    response = self.client.get(path)
                    self.assertNotContains(response, "missing_article_table", status_code=503)
                    self.assertNotContains(response, "Story not found", status_code=503)

    def test_static_hero_and_editorial_cover_visibility(self):
        cover = MediaAsset.objects.create(file="covers/synthetic.png", checksum="a"*64,
                                          size=100, content_type="image/png")
        item = self.story("fixture", featured=True, cover=cover, alt="Synthetic image",
                          caption="Example caption", credit="Fixture")
        def occurrences():
            return self.client.get("/").content.count(b'src="/uploads/synthetic.png"')

        self.assertEqual(occurrences(), 1)  # Featured card only.
        home = self.client.get("/")
        self.assertNotContains(home, 'class="tiles"')
        self.assertNotContains(home, 'class="motion"')
        self.assertNotIn("photos", home.context)
        detail = self.client.get("/article.html?slug=fixture")
        self.assertContains(detail, 'alt="Synthetic image"')
        self.assertContains(detail, "Example caption")
        self.assertContains(detail, "Credit: Fixture")
        item.status = "draft"
        item.save()
        self.assertEqual(occurrences(), 0)

    def test_read_only_and_search_round_trip(self):
        self.story("alpha", body="## Heading\r\n\r\n**First**\nSecond")
        for path in ("/", "/midsa.html", "/news.html", "/article.html?slug=alpha"):
            self.assertEqual(self.client.post(path).status_code, 405)
        params = {"q": "alpha", "category": self.events.slug, "year": str(self.start.year)}
        expected = {k: [v] for k, v in params.items()}
        archive = Page(self.client.get("/news.html", params))
        self.assertIn(dict(expected, slug=["alpha"]), archive.queries("article.html"))
        story = self.client.get("/article.html", dict(params, slug="alpha"))
        self.assertIn(expected, Page(story).queries("news.html"))
        self.assertContains(story, "<strong>First</strong><br>Second")
        self.assertContains(self.client.get("/news.html?q=absent"), "Clear filters")
