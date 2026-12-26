#!/bin/bash
# look.sh LABEL (ada): what the work folder holds of the copy, with names, sizes and modes only.
D=$HOME/.config/infinitary; S=$D/work/standby
echo "--- $1: $(hostname) $(date +%T) infinitary $(dpkg-query -W -f '${Version}' infinitary)"
echo "first mate here: $([ -s $D/firstmate.db ] && echo yes || echo no); work grant: $([ -e $D/work/home.json ] && echo yes || echo no); join done: $([ -e $D/work-joined.json ] && echo yes || echo no); join failed: $([ -e $D/work-join-failed.json ] && echo yes || echo no)"
if [ -e $S ]; then echo "standby/: $(du -sh $S | cut -f1), $(find $S -type f | wc -l) files, copy/ $([ -e $S/copy/firstmate.db ] && echo "whole, $(du -sh $S/copy | cut -f1), database last written $(stat -c %y $S/copy/firstmate.db | cut -c1-19)" || echo none), entries: $(ls -A $S | tr '\n' ' ')"; else echo "standby/: GONE"; fi
echo "home's list of copies: $(jq -c '{standbys:[.standbys[]?.deviceId[0:6]],dropping:[.dropping[]?[0:6]]}' $D/devices/standbys.json 2>/dev/null || echo none)"
echo "devices: $(jq -c '[.. | objects | select(.keyPin? and .id?) | {id:.id[0:6],kind,name}]' $D/devices/devices.json 2>/dev/null)"
echo "programs: $(ps -u ada -o args= | grep -E '^/opt/infinitary/infinitary( |$)' | grep -v -- '--type=' | cut -c1-110 | sort | uniq -c | tr '\n' ';')"
echo "live record: key $(sha256sum < $D/devices/home-key.pem 2>/dev/null | cut -c1-12), $(cat $D/firstmate.db* 2>/dev/null | grep -a -c lab-invented-words) line(s) of the invented words, integrity $(sqlite3 "file:$D/firstmate.db?mode=ro" 'pragma quick_check' 2>&1 | head -1), $(sqlite3 "file:$D/firstmate.db?mode=ro" 'select count(*) from task_events' 2>&1 | head -1) task events"
echo "app's log on the copy: $(journalctl --user -u lab-window --no-pager -o cat 2>/dev/null | grep -E 'copy of the record|copy left here' | tail -2 | tr '\n' ';')"
