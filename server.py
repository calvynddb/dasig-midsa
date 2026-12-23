"""Local development entry point. Never use this server for public hosting."""
import os

from django.core.servers.basehttp import ThreadedWSGIServer, WSGIRequestHandler
from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "portal.settings")
application = get_wsgi_application()


def make_server(host, port):
    http = ThreadedWSGIServer((host, port), WSGIRequestHandler)
    http.set_app(application)
    return http


if __name__ == "__main__":
    from portal.accounts import PASSWORD

    host, port = os.environ.get("HOST", "127.0.0.1"), int(os.environ.get("PORT", 8000))
    with make_server(host, port) as http:
        print(f"MIDSA server: http://{host}:{http.server_port}", flush=True)
        if not os.environ.get("MIDSA_ADMIN_PASSWORD"):
            print("Temporary editor password:", PASSWORD, flush=True)
        http.serve_forever()
