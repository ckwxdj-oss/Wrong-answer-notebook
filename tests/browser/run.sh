#!/usr/bin/env bash
# 브라우저 테스트(Playwright) 전체 실행
#   사용: bash tests/browser/run.sh            ← 저장소 맨 위 폴더에서
#   필요: node, python3, playwright(크로뮴 포함), git
#   ⚠️ 업데이트 테스트는 "커밋된" 코드(HEAD)를 쓰므로, 고친 내용은 먼저 커밋하고 돌려요.
set -u
cd "$(dirname "$0")/../.."
REPO="$PWD"
OUT="${OUT:-$(mktemp -d)}"          # 스크린샷, 내려받은 백업 파일 등이 쌓이는 곳
echo "📁 결과 폴더: $OUT"

python3 -m http.server 8123 >/dev/null 2>&1 &
SERVER=$!
cleanup() { kill $SERVER 2>/dev/null; pkill -f "http.server 8124" 2>/dev/null; }
trap cleanup EXIT
sleep 1
node tests/browser/fixtures.cjs "$OUT" || { echo "❌ 테스트용 사진을 만들지 못했어요"; exit 1; }

fail=0
check() { # 이름, 출력 — "ERRORS: []"가 있어야 통과
  if grep -q "ERRORS: \[\]" <<<"$2"; then echo "✅ $1"; else echo "❌ $1"; echo "$2" | tail -25; fail=1; fi
}

# 1) 화면 기능 테스트 (http://localhost:8123)
for t in smoke stage2 stage3 stage4 help feat notify rvsol pastsol title safety gh gh-empty gh-restore; do
  out=$(timeout 240 node "tests/browser/$t.cjs" "$OUT" "$REPO" 2>&1)
  check "$t" "$out"
done

# 2) 예전 버전에서 업데이트하는 테스트 (http://localhost:8124 에 예전 버전을 띄우고, HEAD로 바꿔 봄)
upgrade() { # 예전 버전, 스크립트, 확인할 글자
  pkill -f "http.server 8124" 2>/dev/null; sleep 0.3
  SITE="$OUT/site"; rm -rf "$SITE"; mkdir -p "$SITE"
  git archive "$1" | tar -x -C "$SITE"
  (cd "$SITE" && python3 -m http.server 8124 >/dev/null 2>&1 &)
  sleep 0.8
  out=$(timeout 90 node "tests/browser/$2" "$SITE" HEAD 2>&1)
  if grep -q "$3" <<<"$out"; then echo "✅ $2 ($1 → HEAD)"; else echo "❌ $2 ($1 → HEAD)"; echo "$out" | tail -15; fail=1; fi
}
# sw.js(VERSION)가 마지막으로 바뀐 커밋의 바로 앞 버전 → HEAD
SWPREV=$(git log --format=%H -n1 -- sw.js)
upgrade "$SWPREV~1" upgrade.cjs "update bar shown after new deploy: true"
# 데이터베이스 버전 1(예전)에서 2로: "const VERSION = 2"가 처음 들어간 커밋의 바로 앞 버전
DB1=$(git log --format=%H -n1 -S"const VERSION = 2;" -- js/db.js)
if [ -n "$DB1" ]; then upgrade "$DB1~1" dbupgrade.cjs '업데이트 전 오답'; else echo "⚠️ 예전 DB 버전 커밋을 찾지 못해 dbupgrade 건너뜀"; fi

echo
if [ $fail -eq 0 ]; then echo "🎉 브라우저 테스트 모두 통과"; else echo "⚠️ 실패한 테스트가 있어요 (위 출력 확인)"; fi
exit $fail
