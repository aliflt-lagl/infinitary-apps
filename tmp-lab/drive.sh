#!/bin/bash
# drive.sh HOMEBOX_IP WORKBOX_IP KEY OUT CASE: one case, steered over SSH. Invented data only.
# CASE new: a move with a kept copy, all on the newest alpha. Any other CASE: the move on 0.8.18, then an update to that version.
A=$1; B=$2; KEY=$3; OUT=$4; CASE=$5; mkdir -p "$OUT"; ALPHA=0.8.23-alpha.277; FIRST=0.8.18; [ $CASE = new ] && FIRST=$ALPHA
S() { local h=$1; shift; ssh -q -i "$KEY" -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ServerAliveInterval=15 ada@$h "$@"; }
say() { echo; echo "##### $(date +%T) $*"; }
until_() { local n=$1 what=$2; shift 2; local s=$(date +%s); while [ $(( $(date +%s) - s )) -lt $n ]; do "$@" >/dev/null 2>&1 && { echo "ok after $(( $(date +%s) - s )) s: $what"; return 0; }; sleep 2; done; echo "NOT WITHIN $n s: $what"; return 1; }
js() { S $1 /opt/lab/js.sh "$(printf %q "$2")"; }
D=.config/infinitary
look() { S $1 /opt/lab/look.sh "$(printf %q "$2")"; }
services() { S $1 "systemctl --user list-unit-files --no-legend 2>/dev/null | awk '/getinfinitary|infinitary/{print \$1\" \"\$2}' | tr '\n' ';'; echo; systemctl --user list-units --no-legend 'com.*' | cut -c1-140"; }
stopall() { S $1 '/opt/lab/home.sh stop; for u in $(systemctl --user list-units --all --no-legend --plain | awk "/infinitary/{print \$1}"); do systemctl --user stop $u; done; sleep 2; pkill -u ada -f "[/]opt/infinitary/infinitary"; sleep 1; pkill -9 -u ada -f "[/]opt/infinitary/infinitary"; true'; }
startall() { S $1 'systemctl --user daemon-reload; systemctl --user reset-failed; for u in $(ls ~/.config/systemd/user/default.target.wants 2>/dev/null); do echo "start $u"; systemctl --user start --no-block $u; done'; }
install() { S $1 "sudo env DEBIAN_FRONTEND=noninteractive dpkg -i /mnt/share/debs/infinitary-$2-linux-*.deb >/tmp/dpkg.log 2>&1; echo \"installed \$(dpkg-query -W -f '\${Version}' infinitary) rc=\$?\""; }
synced() { js $A "window.infinitary.devices.standby.list()" | tee "$OUT/standby-list.json" | grep -q 'in-sync'; }

# A home on homebox, work on workbox, a copy kept there; then the first mate moves there.
pair_and_move() { local label=$1
  say "$label: a first mate on homebox"
  S $A "mkdir -p -m 700 $D $D/devices; printf '{\"version\":1,\"devices\":{\"lab-phone\":{\"token\":\"%s\",\"environment\":\"production\",\"grant\":\"1999999999.lab-invented-push%s\",\"key\":\"lab-invented-push%s\",\"at\":1}}}\n' $(printf 'ab%.0s' $(seq 32)) $(printf 'A%.0s' $(seq 26)) $(printf 'A%.0s' $(seq 26)) > $D/devices/pushes.json; chmod 600 $D/devices/pushes.json; /opt/lab/home.sh start"
  echo "tool server added: $(js $A "window.infinitary.integrations.addMcp({name:'Lab notes',runs:'/usr/bin/node /opt/lab/mcp.mjs --api-key=lab-invented-key-0001'})" | cut -c1-300)"
  echo "message sent: $(js $A "window.infinitary.conversation.send('lab-invented-words: remember the blue door')" | cut -c1-200)"
  say "$label: workbox joins to run work"
  local L=$(js $A "window.infinitary.devices.invite({kind:'mac',at:'$A:47623'})" | jq -r 'fromjson.link')
  echo "link made: ${#L} characters"
  S $B "echo yes | infinitary --ozone-platform=headless work join '$L'" 2>&1 | grep -v ERROR | tail -8
  sleep 12
  js $A "window.infinitary.devices.list()" > "$OUT/devices-$label.json"; jq -r 'fromjson|.[]|"\(.id[0:6]) \(.kind) \(.name) \(.state // .contact // "")"' "$OUT/devices-$label.json"
  ID=$(jq -r 'fromjson|.[0].id' "$OUT/devices-$label.json")
  services $B; echo "Can run your first mate on: $(js $A "window.infinitary.devices.standby.name('$ID',true)")"
  until_ 120 "the copy reads in sync" synced || head -c 600 "$OUT/standby-list.json"
  look $B "$label, copy kept"
  if [ "$2" = toggle ]; then echo "copy turned off: $(js $A "window.infinitary.devices.standby.name('$ID',false)")"; sleep 10; look $B "$label, copy turned off"
    echo "on again: $(js $A "window.infinitary.devices.standby.name('$ID',true)")"; until_ 120 "in sync again" synced; look $B "$label, copy on again"; fi
  say "$label: the first mate moves to workbox"
  js $A "window.infinitary.devices.homeMove.ready('$ID')" > "$OUT/ready-$label.json"; jq -c 'fromjson|[.. | objects | select(.level?) | {level,id:(.id // .kind // .gap),text:(.text // "")[0:110]}]' "$OUT/ready-$label.json" 2>/dev/null | cut -c1-1500
  local started=$(js $A "window.infinitary.devices.homeMove.start('$ID')"); echo "start: $started"
  case "$started" in *'"ok\":true'*) ;; *) echo "the move did not start; stopping"; exit 4;; esac
  until_ 180 "the record is on workbox" S $B "test -s $D/firstmate.db" || { look $B "$label, no move"; S $B "tail -20 $D/work/work.log" | cut -c1-300; exit 5; }
  for t in 0 5 20; do sleep $(( t - ${p:-0} )); p=$t; look $B "$label, $t s after the record landed"; done; unset p
  echo "old home: $(S $A "ls -d $D/moved-away $D/firstmate.db 2>/dev/null | tr '\n' ' '; systemctl --user is-active lab-window")"
  services $B
}

say "machines"; ( S $A sudo bash /mnt/share/lab/provision.sh $FIRST & S $B sudo bash /mnt/share/lab/provision.sh $FIRST & wait ) 2>&1 | tee "$OUT/machines.txt"
[ $(grep -c "cut off" "$OUT/machines.txt") = 2 ] || { echo "a machine is not ready and cut off; stopping"; exit 3; }
if [ $CASE = new ]; then pair_and_move new toggle; stopall $A; stopall $B; say done; exit; fi
pair_and_move old; v=$CASE
joined_or_not() { S $B "test -e $D/work-joined.json -o -e $D/work-join-failed.json"; }
open_app() { startall $B; S $B /opt/lab/home.sh start; }
say "update to $v, then Infinitary opened on workbox"; stopall $A; stopall $B; install $B $v; look $B "$v installed, not started"; open_app
until_ 150 "the join settled" joined_or_not; sleep 5; look $B "$v, first mate started"; services $B
S $B "jq -c 'keys' $D/work-joined.json; grep -rhsi --include='*.log' -E 'joined this computer|could not join|copy of the record|copy left' $D | cut -c1-200 | tail -3"
S $B test -e $D/work/standby && { S $B sudo /opt/lab/contents.sh > "$OUT/contents.txt" 2>&1; cat "$OUT/contents.txt"; }
S $B "infinitary --ozone-platform=headless work status 2>&1 | grep -v ERROR | tail -8"
echo "computers the window lists: $(js $B "window.infinitary.devices.list()" | jq -c 'fromjson|[.[]|{kind,name}]')"
echo "copies the window lists: $(js $B "window.infinitary.devices.standby.list()" | cut -c1-400)"
sleep 60; look $B "$v, 60 s later"
stopall $B; open_app; sleep 30; look $B "$v, first mate started again"
LATER=0.8.23-alpha.900; [ $v = $LATER ] || {
say "later update to $LATER"; stopall $B; install $B $LATER; open_app; sleep 45; look $B "$LATER over a $v join"; stopall $B; open_app; sleep 30; look $B "$LATER, started again"
}
stopall $B; say done
