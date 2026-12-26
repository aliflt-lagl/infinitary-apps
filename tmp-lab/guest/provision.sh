#!/bin/bash
# provision.sh VERSION (root, lab machine only): the lab's programs, one released version, and no way out afterwards.
export DEBIAN_FRONTEND=noninteractive; set -e
systemctl stop unattended-upgrades apt-daily.timer apt-daily-upgrade.timer 2>/dev/null || true
apt-get -o DPkg::Lock::Timeout=300 update -qq
apt-get -o DPkg::Lock::Timeout=300 install -y -qq xvfb jq git sqlite3 nftables nodejs curl dbus-user-session "$(ls /mnt/share/debs/infinitary-$1-linux-*.deb)" > /tmp/apt.log 2>&1 || { tail -20 /tmp/apt.log; exit 1; }
install -d -m 755 /opt/lab; cp /mnt/share/lab/* /opt/lab/; chmod 755 /opt/lab/*
loginctl enable-linger ada
gw=$(ip -4 route show default | awk '{print $3; exit}'); net=$(ip -4 route show scope link | awk '{print $1; exit}')
nft delete table inet lab 2>/dev/null || true
nft -f - <<N
table inet lab {
  chain out {
    type filter hook output priority 0; policy accept;
    oifname "lo" accept
    ct state established,related accept
    ip daddr $net accept
    udp dport { 67, 68 } accept
    counter reject
  }
}
N
echo "$(hostname): $(. /etc/os-release; echo $PRETTY_NAME) $(uname -m), infinitary $(dpkg-query -W -f '${Version}' infinitary), node $(node --version), net $net; outside: $(curl -s -m 4 -o /dev/null https://example.com && echo OPEN || echo cut off)"
