#!/bin/bash
# Local use only. Keep the signing identity in the login keychain across builds.
set -euo pipefail
export PATH=/usr/bin:/bin:/usr/sbin:/sbin
umask 077
root="$HOME/Library/Application Support/LivsynMulti"
mkdir -p "$root"
pin="$root/signing.sha1"
kc="$HOME/Library/Keychains/login.keychain-db"
name="LivsynMulti Local Code Signing 2026"
if [[ ! -e "$pin" ]]; then
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    if ! security find-certificate -c "$name" -p "$kc" >"$tmp/cert.pem"; then
        cat >"$tmp/openssl.cnf" <<'CONF'
[req]
distinguished_name = dn
prompt = no
x509_extensions = sign
[dn]
CN = LivsynMulti Local Code Signing 2026
[sign]
basicConstraints = critical,CA:FALSE
keyUsage = critical,digitalSignature
extendedKeyUsage = critical,codeSigning
subjectKeyIdentifier = hash
CONF
        openssl req -new -x509 -config "$tmp/openssl.cnf" -newkey rsa:3072 -sha256 -days 7300 -nodes -keyout "$tmp/key.pem" -out "$tmp/cert.pem"
        cat "$tmp/key.pem" "$tmp/cert.pem" >"$tmp/id.pem"
        security import "$tmp/id.pem" -k "$kc" -f pemseq -x -T /usr/bin/codesign >&2
        rm -f "$tmp/key.pem" "$tmp/id.pem"
    fi
    openssl x509 -in "$tmp/cert.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr -d ':' >"$tmp/pin"
    grep -Eq '^[0-9A-F]{40}$' "$tmp/pin"
    mv -n "$tmp/pin" "$pin"
fi
fingerprint=$(cat "$pin")
if ! [[ "$fingerprint" =~ ^[0-9A-F]{40}$ ]] || ! security find-identity -p codesigning "$kc" | grep -F "$fingerprint" >/dev/null; then
    echo "找不到灵生多模型固定签名及私钥，请检查登录钥匙串。已停止更新，保留现有版本。" >&2
    exit 1
fi
echo "$fingerprint"
