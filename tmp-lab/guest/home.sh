#!/bin/bash
# home.sh start|stop (ada): the app with a window on a virtual display, steered through its own window's calls.
export XDG_RUNTIME_DIR=/run/user/$(id -u) DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/$(id -u)/bus DISPLAY=:77
if [ "$1" = stop ]; then systemctl --user stop lab-window lab-x 2>/dev/null; exit 0; fi
systemctl --user reset-failed 2>/dev/null
systemctl --user is-active -q lab-x || systemd-run --user --quiet --unit=lab-x Xvfb :77 -screen 0 1360x860x24 -nolisten tcp -ac
sleep 1
systemd-run --user --quiet --unit=lab-window -E DISPLAY=:77 infinitary --ozone-platform=x11 --remote-debugging-port=9222
for i in $(seq 60); do curl -s http://127.0.0.1:9222/json | grep -q '"page"' && break; sleep 1; done; sleep 3
echo "window up: $(curl -s http://127.0.0.1:9222/json | jq -c '[.[]|select(.type=="page")|.title]')"
