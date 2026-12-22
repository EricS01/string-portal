#!/bin/bash
# Double-click to start String Portal on a Mac.
cd "$(dirname "$0")" || exit 1
py="$(command -v python3)"
# Without Apple's developer tools, /usr/bin/python3 is only a placeholder that asks to install them.
if [ -n "$py" ] && { [ "$py" != "/usr/bin/python3" ] || xcode-select -p >/dev/null 2>&1; }; then
  exec "$py" serve.py "$@"
fi
echo "String Portal is running at http://localhost:4340"
echo "Keep this window open. Close it to stop."
(sleep 1; open -a "Google Chrome" http://localhost:4340 2>/dev/null || open http://localhost:4340) &
exec /usr/bin/ruby -run -e httpd . -p 4340 -b 127.0.0.1 >/dev/null 2>&1
