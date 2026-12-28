#!/usr/bin/env bash
# Essaie l'application sur un téléphone Android simulé : ouverture du site, puis trois mises à jour (acceptée, silencieuse, falsifiée donc refusée).
# Lancé avant chaque fabrication (.github/workflows/android.yml). Il faut /dev/kvm. Les captures vont dans le dossier donné.
set -euo pipefail
ICI=$(cd "$(dirname "$0")/.." && pwd); SORTIE=$(mkdir -p "$1" && cd "$1" && pwd); D=$(mktemp -d); export ANDROID_AVD_HOME="$D/avd"; mkdir -p "$D/avd" "$D/srv/application"
IMG="system-images;android-35;google_apis;x86_64"; SDK="$ANDROID_HOME/cmdline-tools/latest/bin"; yes 2>/dev/null | "$SDK/sdkmanager" "$IMG" emulator platform-tools > /dev/null || true
(cd "$ICI" && cp -r index.html style.css manifest.webmanifest donnees js images polices vendor icone* "$D/srv/"); cp -r "$ICI/android" "$D/android"
sed -i 's#https://tiranno06.github.io/alentours/#http://10.0.2.2:8123/#' "$D/android/src/fr/alentours/app/Accueil.java"; sed -i 's#usesCleartextTraffic="false"#usesCleartextTraffic="true"#' "$D/android/AndroidManifest.xml"
sed -i 's#< 10 \* MINUTE#< 0#' "$D/android/src/fr/alentours/app/MiseAJour.java" # l'essai n'attend pas dix minutes
export CLE_MDP=essai-local; for k in bonne autre; do keytool -genkeypair -storetype PKCS12 -keystore "$D/$k.p12" -storepass "$CLE_MDP" -alias e -keyalg RSA -keysize 2048 -dname "CN=$k" 2>/dev/null; done
for n in 1 2 3; do "$D/android/construire.sh" "$D/v$n.apk" "$D/bonne.p12" $n; done; "$D/android/construire.sh" "$D/v4.apk" "$D/autre.p12" 4
publier() { cp "$D/v$1.apk" "$D/srv/application/alentours.apk"; echo "{\"numero\":$1}" > "$D/srv/application/version.json"; }; publier 1
echo no | "$SDK/avdmanager" create avd -n essai -k "$IMG" --force > /dev/null
sed -i '/^hw\.lcd/d' "$D/avd/essai.avd/config.ini"; printf 'hw.lcd.width=1080\nhw.lcd.height=2316\nhw.lcd.density=450\nhw.gpu.enabled=yes\n' >> "$D/avd/essai.avd/config.ini"
python3 -m http.server 8123 --directory "$D/srv" > /dev/null 2>&1 & SRV=$!
"$ANDROID_HOME/emulator/emulator" -avd essai -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 > "$D/emu.log" 2>&1 & EMU=$!
trap 'kill $SRV $EMU 2>/dev/null || true' EXIT
A="$ANDROID_HOME/platform-tools/adb"; P=fr.alentours.app
for _ in $(seq 120); do [ "$("$A" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done
[ "$("$A" shell getprop sys.boot_completed | tr -d '\r')" = 1 ] || { echo "❌ le téléphone simulé n'a pas démarré"; tail -20 "$D/emu.log"; exit 1; }
sleep 8; "$A" shell 'input keyevent 82; wm dismiss-keyguard; settings put global hide_error_dialogs 1' # les autres applications du téléphone simulé figent parfois ; Alentours est surveillée plus bas
photo() { "$A" exec-out screencap -p > "$SORTIE/$1.png"; }
ecran() { "$A" shell uiautomator dump /sdcard/e.xml > /dev/null 2>&1 || true; "$A" exec-out cat /sdcard/e.xml 2>/dev/null || true; }
rate() { echo "❌ $1"; photo echec; ecran | grep -o 'text="[^"]\+"' | head -30; "$A" logcat -d | grep -E ' Alentours *:|E AndroidRuntime|chromium|ANR in' | tail -40; exit 1; }
attendre() { for _ in $(seq 30); do ecran | grep -qiE "$1" && return 0; sleep 1; done; rate "« $1 » n'apparaît pas"; }
toucher() { attendre "text=\"$1\""; local b; b=$(ecran | grep -oiE "text=\"$1\"[^>]*bounds=\"[^\"]+\"" | head -1 | grep -oE '[0-9]+,[0-9]+\]\[[0-9]+,[0-9]+' | tr '][' ',,'); IFS=, read -r x1 y1 _ x2 y2 <<< "$b"; "$A" shell input tap $(((x1 + x2) / 2)) $(((y1 + y2) / 2)); }
# Fait défiler le panneau jusqu'à ce que le bouton soit vraiment à l'écran, puis le touche.
trouver() { attendre "text=\"$1\""; local y; for _ in $(seq 14); do y=$(ecran | grep -oiE "text=\"$1\"[^>]*bounds=\"[^\"]+\"" | head -1 | grep -oE '[0-9]+\]"$' | tr -d ']"' || true); if [ -n "$y" ] && [ "$y" -gt 700 ] && [ "$y" -lt 1950 ]; then toucher "$1"; return 0; fi; if [ -n "$y" ] && [ "$y" -le 700 ]; then "$A" shell input swipe 540 1000 540 1500 500; else "$A" shell input swipe 540 1600 540 1000 500; fi; sleep 1; done; rate "« $1 » reste hors de l'écran"; }
version() { "$A" shell dumpsys package $P | grep -m1 -oE 'versionCode=[0-9]+' | cut -d= -f2; }
devenir() { for _ in $(seq 40); do [ "$(version)" = "$1" ] && { sleep 6; return 0; }; sleep 1; done; rate "la version $1 n'est pas installée (en place : $(version))"; }
ouvrir() { for _ in 1 2 3; do "$A" shell am start -W -n $P/.Accueil > /dev/null; sleep 3; "$A" shell pidof $P > /dev/null && return 0; done; rate "l'application ne s'ouvre pas"; }

"$A" install "$D/v1.apk"; ouvrir; attendre "Carcassonne"; sleep 6; photo 1-accueil; echo "✔ le site s'ouvre dans l'application"
"$A" logcat -d | grep -E "FATAL EXCEPTION|ANR in $P" && rate "l'application a planté"
avis() { "$A" shell dumpsys notification --noredact | tr -d '\r' | grep -E "android.title=|NotificationRecord.*$P"; }
"$A" shell am start -W -a android.intent.action.VIEW -d "'geo:0,0?q=43.2121,2.3537(Lieu partage)'" $P > /dev/null; attendre "autour de Lieu partage|Lieu partage"; photo 1b-partage; echo "✔ lieu reçu d'une autre application"
"$A" shell pm grant $P android.permission.ACCESS_FINE_LOCATION; "$A" shell pm grant $P android.permission.ACCESS_COARSE_LOCATION; "$A" shell pm grant $P android.permission.POST_NOTIFICATIONS
for _ in $(seq 60); do ecran | grep -q 'text="Agrandir le panneau"' && break; sleep 1; done; toucher Plan; sleep 3; toucher "Agrandir le panneau"; sleep 3; photo 1c-panneau # le bouton est plus bas dans le panneau
toucher Compris; sleep 1; trouver "Plus d.idées"; sleep 2
trouver "Enregistrer ma marche"; attendre "Recherche de ta position|éteindre l.écran"; "$A" logcat -d | grep -q "marche : commencée" || rate "la marche n'a pas commencé"
"$A" shell input keyevent 26; for i in $(seq 0 9); do "$A" emu geo fix 2.3537 "43.21${i}1" | grep -v OK || true; sleep 4; done; "$A" shell input keyevent 82; "$A" shell wm dismiss-keyguard; sleep 5 # écran éteint : l'enregistrement continue
attendre "éteindre l.écran"; photo 1e-marche; toucher "Arrêter"; attendre "Marche du"; photo 1f-marche; echo "✔ marche enregistrée écran éteint"
trouver "Fermer"; sleep 2
trouver "M.avertir en marchant"; attendre "Ne plus m.avertir"; photo 1c-balade; "$A" logcat -d | grep -E "balade : [0-9]+ lieux" || rate "la balade n'a pas commencé"
for i in $(seq 20); do "$A" emu geo fix "2.35$((i % 10))0" 43.2121 | grep -v OK || true; sleep 3; "$A" logcat -d | grep -q "avis donné" && break; done; "$A" logcat -d | grep -q "avis donné" || { "$A" shell dumpsys location | grep -iE "enabled|last location|fr.alentours|fused|gps" | head -40 || true; rate "aucun avis pendant la balade"; }
"$A" shell cmd statusbar expand-notifications; sleep 3; photo 1d-avis; avis | head -8; "$A" shell cmd statusbar collapse; sleep 1; trouver "Ne plus m.avertir"; attendre "M.avertir en marchant"; echo "✔ averti pendant une balade, puis arrêt"
"$A" logcat -d | grep -E "widget : [0-9]+ lieux" | tail -1 || rate "le widget n'a pas reçu de lieux" # le dessin lui-même demande un lanceur : non essayé ici
"$A" logcat -d | grep -E "FATAL EXCEPTION|ANR in $P" && rate "l'application a planté"
publier 2; "$A" shell input keyevent 3; sleep 2; ouvrir; attendre "Nouvelle version"; photo 2-accord; toucher Continuer; sleep 2; "$A" shell appops set $P REQUEST_INSTALL_PACKAGES allow
ouvrir; attendre "Carcassonne"; "$A" shell input keyevent 3; devenir 2; echo "✔ première mise à jour, après l'accord"
publier 3; ouvrir; attendre "Carcassonne"; sleep 40; # Android refuse deux mises à jour silencieuses en moins de 30 secondes
 "$A" shell input keyevent 3; devenir 3; echo "✔ deuxième mise à jour, toute seule"
publier 4; ouvrir; attendre "Carcassonne"; sleep 5; "$A" shell input keyevent 3; sleep 8; [ "$(version)" = 3 ] || rate "une version signée par quelqu'un d'autre a été acceptée"
"$A" logcat -d | grep -q "version refusée" || rate "le refus n'a pas été vu"; echo "✔ version falsifiée refusée"
ouvrir; attendre "Carcassonne"; echo "✅ essai réussi"
