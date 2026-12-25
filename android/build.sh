#!/bin/bash
# Lobby TV APK'sını Gradle'sız derler (sadece JDK 17 + Android SDK build-tools/platform).
# Kullanım: ./build.sh   →  çıktı: build/LobbyTV.apk
set -euo pipefail
cd "$(dirname "$0")"

SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/opt/homebrew/share/android-commandlinetools}}"
BT="$SDK/build-tools/34.0.0"
JAR="$SDK/platforms/android-34/android.jar"
[ -x "$BT/aapt2" ] || { echo "build-tools 34.0.0 yok: $BT"; exit 1; }
[ -f "$JAR" ] || { echo "android-34 platform yok: $JAR"; exit 1; }

OUT=build
rm -rf "$OUT/tmp"; mkdir -p "$OUT/tmp/res" "$OUT/tmp/classes" "$OUT/tmp/gen"

# 1) kaynaklar
"$BT/aapt2" compile --dir app/src/main/res -o "$OUT/tmp/res/res.zip"
"$BT/aapt2" link -o "$OUT/tmp/unsigned.apk" -I "$JAR" -A app/src/main/assets \
  --manifest app/src/main/AndroidManifest.xml --java "$OUT/tmp/gen" \
  --min-sdk-version 24 --target-sdk-version 34 "$OUT/tmp/res/res.zip"

# 2) java → class → dex
javac --release 11 -classpath "$JAR" -d "$OUT/tmp/classes" \
  $(find app/src/main/java "$OUT/tmp/gen" -name '*.java')
"$BT/d8" --min-api 24 --lib "$JAR" --output "$OUT/tmp" $(find "$OUT/tmp/classes" -name '*.class')
(cd "$OUT/tmp" && zip -q -u unsigned.apk classes.dex)

# 3) hizala + imzala (anahtar yoksa bir kez üretilir; SAKLAYIN, güncellemeler aynı anahtarla imzalanmalı)
KS=keystore/lobby-tv.jks
if [ ! -f "$KS" ]; then
  mkdir -p keystore
  PASS=$(openssl rand -hex 16)
  echo "$PASS" > keystore/password.txt; chmod 600 keystore/password.txt
  keytool -genkeypair -keystore "$KS" -storepass "$PASS" -keypass "$PASS" -alias tv \
    -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Lobby TV, O=Lobby TV, C=TR" >/dev/null 2>&1
fi
PASS=$(cat keystore/password.txt)
"$BT/zipalign" -f -p 4 "$OUT/tmp/unsigned.apk" "$OUT/tmp/aligned.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass "pass:$PASS" --ks-key-alias tv --out "$OUT/LobbyTV.apk" "$OUT/tmp/aligned.apk"
"$BT/apksigner" verify "$OUT/LobbyTV.apk"
rm -rf "$OUT/tmp"
echo "Hazır: $(pwd)/$OUT/LobbyTV.apk"
