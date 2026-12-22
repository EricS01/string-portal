"""Serves this folder to your own computer only, and opens it in the browser."""
import http.server
import os
import subprocess
import sys
import webbrowser


class Handler(http.server.SimpleHTTPRequestHandler):
    # Some Windows setups label .js files as plain text, and browsers then refuse to run them.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".html": "text/html"}

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, *args):
        pass


def show(url):
    if sys.platform == "darwin" and subprocess.call(["open", "-a", "Google Chrome", url], stderr=subprocess.DEVNULL) == 0:
        return
    webbrowser.open(url)


def main():
    os.chdir(os.path.dirname(os.path.abspath(__file__)))
    for port in range(4340, 4350):
        try:
            server = http.server.ThreadingHTTPServer(("127.0.0.1", port), Handler)
            break
        except OSError:
            continue
    else:
        sys.exit("Ports 4340-4349 are all in use. Close other copies of String Portal and try again.")
    url = f"http://localhost:{port}"
    print(f"String Portal is running at {url}\nKeep this window open. Close it to stop.", flush=True)
    if "--no-open" not in sys.argv:
        show(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
