#!/bin/bash
# hosted.sh LAB_DIR OUT CASE (a hosted Ubuntu runner): two disposable Debian 13 machines on a bridge of their own, then drive.sh.
set -e; LAB=$(realpath "$1"); OUT=$(realpath -m "$2"); W=$RUNNER_TEMP/lab; CASE=$3; mkdir -p "$W/debs" "$OUT"; cd "$W"
FIX=0.8.23-alpha.900; vs="0.8.18"; [ $CASE = $FIX ] || vs="$vs $CASE"
sudo apt-get update -qq; sudo apt-get install -y -qq qemu-system-x86 qemu-utils cloud-image-utils jq >/dev/null
( curl -sSfL -o base.qcow2 https://cloud.debian.org/images/cloud/trixie/latest/debian-13-genericcloud-amd64.qcow2 ) &
for v in $vs; do for s in "" .sha256; do ( cd debs; curl -sSfLO "https://github.com/infinitary-labs/infinitary-apps/releases/download/v$v/infinitary-$v-linux-amd64.deb$s" ) & done; done; wait
( cd debs; for f in *.sha256; do sha256sum -c "$f"; done )
cp "$GITHUB_WORKSPACE"/dist/*.deb debs/; ls -l debs
ssh-keygen -q -t ed25519 -N '' -C lab -f key
sudo ip link add lab0 type bridge; sudo ip addr add 10.77.0.1/24 dev lab0; sudo ip link set lab0 up
sudo sysctl -qw net.ipv4.ip_forward=1; sudo iptables -I FORWARD -i lab0 -j ACCEPT; sudo iptables -I FORWARD -o lab0 -j ACCEPT; sudo iptables -t nat -A POSTROUTING -s 10.77.0.0/24 ! -o lab0 -j MASQUERADE
n=10; for h in homebox workbox; do n=$((n+1))
  qemu-img create -q -f qcow2 -b base.qcow2 -F qcow2 $h.qcow2 80G
  cat > $h.user <<U
#cloud-config
hostname: $h
ssh_pwauth: false
users:
  - {name: ada, shell: /bin/bash, sudo: "ALL=(ALL) NOPASSWD:ALL", ssh_authorized_keys: ["$(cat key.pub)"]}
  - {name: other, shell: /bin/bash}
U
  printf 'version: 2\nethernets:\n  lan:\n    match: {macaddress: "52:54:00:77:00:%s"}\n    addresses: [10.77.0.%s/24]\n    routes: [{to: default, via: 10.77.0.1}]\n    nameservers: {addresses: [1.1.1.1, 8.8.8.8]}\n' $n $n > $h.net
  printf 'instance-id: %s\nlocal-hostname: %s\n' $h $h > $h.meta; cloud-localds -N $h.net $h.iso $h.user $h.meta
  sudo ip tuntap add tap$n mode tap; sudo ip link set tap$n master lab0 up
  sudo qemu-system-x86_64 -enable-kvm -cpu host -smp 2 -m 5120 -display none -serial file:$h.serial -drive file=$h.qcow2,if=virtio -drive file=$h.iso,if=virtio,format=raw -netdev tap,id=n,ifname=tap$n,script=no,downscript=no -device virtio-net-pci,netdev=n,mac=52:54:00:77:00:$n -daemonize
done
O="-q -i key -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=4"
for ip in 10.77.0.11 10.77.0.12; do ( for i in $(seq 60); do ssh $O ada@$ip cloud-init status --wait >/dev/null 2>&1 || true; ssh $O ada@$ip true && break; sleep 2; done
  ssh $O ada@$ip 'sudo mkdir -p /mnt/share/debs /mnt/share/lab /opt/lab; sudo chown -R ada /mnt/share /opt/lab'; scp $O debs/*.deb ada@$ip:/mnt/share/debs/; scp $O "$LAB"/guest/* ada@$ip:/mnt/share/lab/; ssh $O ada@$ip 'cp /mnt/share/lab/* /opt/lab/; chmod 755 /opt/lab/*' ) & done; wait
sudo tail -n 4 homebox.serial | tr -d "\r" || true
timeout 1800 "$LAB/drive.sh" 10.77.0.11 10.77.0.12 key "$OUT" $CASE 2>&1 | tee "$OUT/run.log"
