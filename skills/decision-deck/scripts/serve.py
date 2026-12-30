"""Serves a deck on 127.0.0.1.

  python3 serve.py <deck dir> <port>

Python's own `-m http.server` sends no Cache-Control header, so a browser that opened the deck before can keep
showing parts of it from its cache after they changed, such as an old index.html around a new content.js.
no-cache makes it ask every time; a file that hasn't changed is still not sent again.
"""
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class DeckHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if len(sys.argv) != 3:
    sys.exit("usage: python3 serve.py <deck dir> <port>")
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[2])), partial(DeckHandler, directory=sys.argv[1])).serve_forever()
