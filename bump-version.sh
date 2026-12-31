#!/bin/sh
# 커밋하기 직전에 실행한다. main의 최신 태그에 develop의 커밋 수(이번 커밋 포함)를 더해 버전을 적는다.
#   ./bump-version.sh          v1.0.0 태그 뒤 세 번째 커밋이면 1.0.3
#   ./bump-version.sh 1.1.0    번호를 직접 정할 때
set -eu
cd "$(dirname "$0")"
if [ $# -gt 0 ]; then
  version=$1
else
  tag=$(git describe --tags --abbrev=0 --match 'v[0-9]*' origin/main)
  count=$(( $(git rev-list --count "$tag..HEAD") + 1 ))
  base=${tag#v}
  version=${base%.*}.$(( ${base##*.} + count ))
fi
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "잘못된 버전: $version" >&2; exit 1; }
for file in app.js sw.js; do
  sed "s/^\(const [A-Z_]*VERSION = '\)[^']*'/\1$version'/" "$file" > "$file.tmp"
  mv "$file.tmp" "$file"
  grep -q "VERSION = '$version'" "$file"
done
echo "$version"
