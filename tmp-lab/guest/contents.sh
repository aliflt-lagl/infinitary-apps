#!/bin/bash
# contents.sh (root): kinds, modes and who can read the leftover copy. Hashes compare keys; no value is printed.
D=/home/ada/.config/infinitary; C=$D/work/standby/copy
echo "== top of the copy"; for e in $(ls -A $C); do echo "$(du -sk $C/$e | cut -f1) KB  $e"; done
echo "== devices/ and integrations/"; (cd $C; find devices integrations -type f -printf '%m %u %s %p\n' 2>/dev/null)
echo "== modes in the whole copy"; find $D/work/standby -printf '%y %m %u:%g\n' | sort | uniq -c
echo "== the path to it"; namei -l $C/devices/home-key.pem | tail -n +2
same() { [ "$(sha256sum < $1)" = "$(sha256sum < $2)" ] && echo "same as the running first mate's" || echo differs; }
echo "home-key.pem in the copy: $(same $C/devices/home-key.pem $D/devices/home-key.pem); $(head -1 $C/devices/home-key.pem)"
echo "the running first mate answers with that key: $(k=$(openssl pkey -in $C/devices/home-key.pem -pubout -outform der | sha256sum); a=$(echo | openssl s_client -connect 127.0.0.1:47623 2>/dev/null | openssl x509 -pubkey -noout 2>/dev/null | openssl pkey -pubin -outform der | sha256sum); [ "$k" = "$a" ] && echo yes || echo no)"
echo "invented server key readable as written in the copy: $(grep -rl lab-invented-key $C/integrations 2>/dev/null | sed "s|$C/||" | tr '\n' ' ')"
echo "invented push key readable as written in the copy: $(grep -rl lab-invented-push $C/devices 2>/dev/null | sed "s|$C/||" | tr '\n' ' ')"
echo "invented words of a conversation in the copy's database: $(cat $C/firstmate.db* | grep -a -c lab-invented-words) line(s)"
echo "folders for account sign-ins, forges, web sign-ins or Secrets in the copy: $(cd $C; ls -d accounts auth forges web-sign-ins secrets* 2>/dev/null | tr '\n' ' ')"
echo "== who can open it"
for u in ada other nobody root; do echo "$u: $(runuser -u $u -- cat $C/devices/home-key.pem >/dev/null 2>&1 && echo 'can read' || echo 'refused')"; done
chmod 755 /home/ada; echo "other, with ada's home folder opened to all: $(runuser -u other -- cat $C/devices/home-key.pem >/dev/null 2>&1 && echo 'can read' || echo refused)"
