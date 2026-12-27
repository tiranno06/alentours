#!/usr/bin/env bash
# Fabrique l'application Android, sans bibliothèque extérieure : seulement les outils officiels d'Android.
# Usage : ANDROID_HOME=… CLE_MDP=… android/construire.sh <fichier .apk à écrire> <clé .p12> <numéro de version>
set -euo pipefail
ICI=$(cd "$(dirname "$0")" && pwd); OUT=$1; CLE=$2; N=$3
BT="$ANDROID_HOME/build-tools/35.0.0"; PF="$ANDROID_HOME/platforms/android-35/android.jar"
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT; mkdir -p "$T/gen" "$T/cls" "$(dirname "$OUT")"
"$BT/aapt2" compile --dir "$ICI/res" -o "$T/res.zip"
"$BT/aapt2" link -o "$T/base.apk" -I "$PF" --manifest "$ICI/AndroidManifest.xml" --version-code "$N" --version-name "1.$N" --java "$T/gen" "$T/res.zip"
find "$ICI/src" "$T/gen" -name '*.java' > "$T/liste"
javac -encoding UTF-8 --release 17 -Xlint:all,-options -Werror -cp "$PF" -d "$T/cls" "@$T/liste"
find "$T/cls" -name '*.class' > "$T/classes"
"$BT/d8" --release --min-api 31 --lib "$PF" --output "$T" "@$T/classes"
(cd "$T" && zip -q -j base.apk classes.dex)
"$BT/zipalign" -f 4 "$T/base.apk" "$T/aligne.apk"
"$BT/apksigner" sign --ks "$CLE" --ks-type PKCS12 --ks-pass env:CLE_MDP --out "$OUT" "$T/aligne.apk"
rm -f "$OUT.idsig"; "$BT/apksigner" verify --min-sdk-version 31 "$OUT"
echo "✅ version 1.$N : $(stat -c %s "$OUT") octets"
