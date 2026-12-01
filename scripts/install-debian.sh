#!/usr/bin/env bash
set -euo pipefail

install_root=/opt/jwstairs
releases_dir=$install_root/releases
current_release=$install_root/current
service=jwstairs.service
spi_device=/dev/spidev0.0
work_dir=
staged_release=

fail() {
    printf 'JW.Stairs: %s\n' "$*" >&2
    exit 1
}

cleanup() {
    if [[ -n $staged_release ]]; then
        rm -rf -- "$staged_release"
    fi
    if [[ -n $work_dir ]]; then
        rm -rf -- "$work_dir"
    fi
}

switch_release() {
    ln -sfn -- "$1" "$work_dir/current"
    mv -Tf -- "$work_dir/current" "$current_release"
}

main() {
    [[ $EUID -eq 0 ]] || fail 'Run this installer with sudo.'
    [[ -d /run/systemd/system ]] || fail 'This installer requires systemd as the system service manager.'
    [[ -r /etc/os-release ]] || fail 'Cannot identify the Debian release.'
    # shellcheck source=/dev/null
    . /etc/os-release
    case "${VERSION_CODENAME:-}" in
        bookworm) libraries=(libicu72 libssl3) ;;
        trixie) libraries=(libicu76 libssl3t64) ;;
        *) fail 'Use Debian or Raspberry Pi OS Bookworm (12) or Trixie (13).' ;;
    esac

    case "$(dpkg --print-architecture)" in
        armhf) runtime=linux-arm ;;
        arm64) runtime=linux-arm64 ;;
        *) fail 'The release archives require Debian armhf or arm64 userspace.' ;;
    esac
    [[ -c $spi_device ]] || fail "Enable SPI and reboot so $spi_device is available."

    exec 9>/run/lock/jwstairs-install.lock
    flock -n 9 || fail 'Another JW.Stairs install or update is running.'
    umask 022
    trap cleanup EXIT

    packages=(acl ca-certificates curl libgcc-s1 libgssapi-krb5-2 libstdc++6 udev unzip "${libraries[@]}")
    missing=()
    for package in "${packages[@]}"; do
        if [[ $(dpkg-query -W -f='${db:Status-Status}' "$package" 2>/dev/null) != installed ]]; then
            missing+=("$package")
        fi
    done
    if (( ${#missing[@]} )); then
        apt-get update
        apt-get install -y --no-install-recommends "${missing[@]}"
    fi

    install -d -m 0755 "$releases_dir"
    work_dir=$(mktemp -d "$install_root/.install.XXXXXXXX")
    asset="jw-stairs-$runtime-$VERSION_CODENAME.zip"
    curl --fail --silent --show-error --location --proto '=https' --retry 3 \
        "https://github.com/jwraats/jwStairs/releases/latest/download/$asset" \
        --output "$work_dir/$asset"
    archive_hash=$(sha256sum "$work_dir/$asset")
    release_dir="$releases_dir/${archive_hash%% *}"
    if [[ ! -d $release_dir ]]; then
        staged_release=$(mktemp -d "$releases_dir/.release.XXXXXXXX")
        unzip -q "$work_dir/$asset" -d "$staged_release"
        [[ -f $staged_release/JW.Stairs && -f $staged_release/wwwroot/index.html ]] ||
            fail 'The release archive is missing the app or its web interface.'
        chmod 0755 "$staged_release" "$staged_release/JW.Stairs"
        mv -T -- "$staged_release" "$release_dir"
        staged_release=
    fi

    if ! id -u jwstairs >/dev/null 2>&1; then
        useradd --system --user-group --home-dir /var/lib/jwstairs --shell /usr/sbin/nologin jwstairs
    fi

    # Add access for the service user while preserving the device's existing group and permissions.
    cat > "$work_dir/99-jwstairs-spi.rules" <<'UDEV'
ACTION=="add|change", SUBSYSTEM=="spidev", KERNEL=="spidev0.0", RUN+="/usr/bin/setfacl -m u:jwstairs:rw /dev/%k"
UDEV
    install -m 0644 "$work_dir/99-jwstairs-spi.rules" /etc/udev/rules.d/99-jwstairs-spi.rules
    udevadm control --reload
    udevadm trigger --action=change --subsystem-match=spidev --sysname-match=spidev0.0 --settle
    if ! runuser -u jwstairs -- test -r "$spi_device" || ! runuser -u jwstairs -- test -w "$spi_device"; then
        fail "The jwstairs service user could not access $spi_device."
    fi

    cat > "$work_dir/$service" <<'UNIT'
[Unit]
Description=JW.Stairs LED Controller
After=network.target

[Service]
Type=exec
User=jwstairs
StateDirectory=jwstairs
StateDirectoryMode=0750
WorkingDirectory=/var/lib/jwstairs
Environment=ASPNETCORE_URLS=http://0.0.0.0:5001
Environment=JWSTAIRS_HEALTH_URL=http://127.0.0.1:5001/shows
EnvironmentFile=-/etc/default/jwstairs
ExecStart=/opt/jwstairs/current/JW.Stairs --contentRoot /opt/jwstairs/current
ExecStartPost=/usr/bin/curl --noproxy * --fail --silent --show-error --retry 45 --retry-connrefused --retry-delay 2 --retry-max-time 90 --connect-timeout 2 --max-time 15 --output /dev/null ${JWSTAIRS_HEALTH_URL}
TimeoutStartSec=120
Restart=on-failure
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

    install -m 0644 "$work_dir/$service" "/etc/systemd/system/$service"
    systemctl daemon-reload
    previous_release=
    if [[ -L $current_release ]]; then
        previous_release=$(readlink "$current_release")
    fi
    systemctl stop "$service"
    switch_release "$release_dir"
    if ! systemctl start "$service"; then
        if [[ -n $previous_release ]]; then
            switch_release "$previous_release"
            systemctl restart "$service" || true
        else
            systemctl stop "$service" || true
            rm -f -- "$current_release"
        fi
        fail "Could not start the new release. Check journalctl -u $service."
    fi
    systemctl enable "$service"

    printf 'JW.Stairs is enabled at boot. Check status with systemctl status %s.\n' "$service"
}

main "$@"
