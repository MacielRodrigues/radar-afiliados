#!/usr/bin/env bash
# Build local, sem Gradle/serviços de nuvem. Variáveis apontam a ferramentas já instaladas.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_JAR:?Informe android.jar da plataforma Android 35}"
: "${BUILD_TOOLS:?Informe pasta Android Build Tools 35.0.0}"
: "${ECJ_JAR:?Informe compilador ECJ 3.38.0 ou compatível}"
: "${RADAR_KEYSTORE:?Informe keystore de teste local}"
: "${RADAR_KEYSTORE_PASS:?Informe senha do keystore local}"
OUT="${1:-build}"
mkdir -p "$OUT/classes" "$OUT/dex"
java -jar "$ECJ_JAR" -source 1.8 -target 1.8 -classpath "$ANDROID_JAR" -d "$OUT/classes" $(find src -name '*.java')
"$BUILD_TOOLS/aapt2" link -o "$OUT/base.apk" -I "$ANDROID_JAR" --manifest AndroidManifest.xml
"$BUILD_TOOLS/d8" --min-api 26 --lib "$ANDROID_JAR" --output "$OUT/dex" $(find "$OUT/classes" -name '*.class')
OUTABS="$(realpath "$OUT")"
(cd "$OUT/dex" && zip -q -j "$OUTABS/base.apk" classes.dex)
"$BUILD_TOOLS/zipalign" -f -p 4 "$OUT/base.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" sign --ks "$RADAR_KEYSTORE" --ks-key-alias radar-voz-teste --ks-pass env:RADAR_KEYSTORE_PASS --out "$OUT/Radar_Voz_Android_Teste.apk" "$OUT/aligned.apk"
"$BUILD_TOOLS/apksigner" verify --verbose "$OUT/Radar_Voz_Android_Teste.apk"
"$BUILD_TOOLS/aapt2" dump badging "$OUT/Radar_Voz_Android_Teste.apk" | head -12
