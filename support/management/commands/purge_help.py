from django.core.management.base import BaseCommand

from support.tickets import purge_expired


class Command(BaseCommand):
    help = "Delete expired help requests and their complete conversation histories."

    def handle(self, *args, **options):
        self.stdout.write(f"Expired requests deleted: {purge_expired()}")
