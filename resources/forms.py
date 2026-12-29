from urllib.parse import urlsplit

from django import forms
from django.utils import timezone

from .attachments import validate_attachment
from .models import Resource, ResourceVersion


class AddressForm(forms.ModelForm):
    class Meta:
        model = Resource
        fields = ["slug"]
        labels = {"slug": "Permanent address"}
        help_texts = {"slug": "Enter the link ending using letters, numbers and hyphens. For example, application-guide gives /resources/application-guide/."}


class VersionForm(forms.ModelForm):
    generation = forms.IntegerField(widget=forms.HiddenInput, min_value=0)
    upload = forms.FileField(
        required=False, label="New attachment (optional)",
        help_text="Trusted PDF up to 4 MB or UTF-8 TXT up to 1 MB. Leave empty for a link only. Previous files are never copied.",
        widget=forms.ClearableFileInput(attrs={"accept": ".pdf,.txt"}),
    )

    class Meta:
        model = ResourceVersion
        fields = ["title", "category", "issuer", "source_url", "summary", "audience",
                  "effective", "review_due", "expires"]
        labels = {"source_url": "Official HTTPS source", "summary": "What this covers and who can use it",
                  "expires": "Expiry date (optional)"}
        widgets = {name: forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"})
                   for name in ("effective", "review_due", "expires")}

    def clean_source_url(self):
        url = self.cleaned_data["source_url"]
        parts = urlsplit(url)
        if parts.scheme != "https" or parts.username is not None or "\\" in url:
            raise forms.ValidationError("Use an HTTPS address without credentials.")
        return url

    def clean_upload(self):
        file = self.cleaned_data.get("upload")
        return validate_attachment(file) if file else None

    def clean(self):
        data = super().clean()
        start = data.get("effective")
        for field in ("review_due", "expires"):
            if data.get(field) and data[field] <= max(timezone.localdate(), start or timezone.localdate()):
                self.add_error(field, "Choose a date after today and the effective date.")
        return data
