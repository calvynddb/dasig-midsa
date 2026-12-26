"""Validate raw editor uploads before writing private cover files."""
import hashlib
import secrets
from io import BytesIO
from pathlib import Path

from django.conf import settings
from django.core.exceptions import RequestDataTooBig
from django.core.files.base import ContentFile
from django.db import transaction
from PIL import Image, ImageSequence

from .models import MediaAsset

FORMATS = {"JPEG": "jpg", "PNG": "png", "GIF": "gif", "WEBP": "webp"}


def inspect_image(raw):
    if len(raw) > settings.DATA_UPLOAD_MAX_MEMORY_SIZE:
        raise RequestDataTooBig
    try:
        with Image.open(BytesIO(raw), formats=list(FORMATS)) as image:
            kind = image.format
            image.verify()
        with Image.open(BytesIO(raw), formats=[kind]) as image:
            total = 0
            for frame in ImageSequence.Iterator(image):
                pixels = frame.width * frame.height
                total += pixels
                if pixels > 25_000_000 or total > 100_000_000:
                    raise ValueError("Image dimensions are too large.")
                frame.load()
    except (OSError, SyntaxError, Image.DecompressionBombError, EOFError) as error:
        raise ValueError("Use a valid JPG, PNG, GIF or WebP image.") from error
    return FORMATS[kind], Image.MIME[kind], hashlib.sha256(raw).hexdigest()


def store(raw, original="", filename=None):
    ext, mime, digest = inspect_image(raw)
    name = filename or f"{secrets.token_hex(16)}.{ext}"
    asset = MediaAsset(original_name=Path(original).name[:255], size=len(raw),
                       checksum=digest, content_type=mime)
    try:
        with transaction.atomic():
            asset.file.save(name, ContentFile(raw), save=False)
            if asset.file.name != "covers/" + name:
                raise ValueError("Cover filename already exists.")
            asset.save()
    except Exception:
        if asset.file:
            asset.file.delete(save=False)
        raise
    return asset
