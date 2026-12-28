#!/bin/sh
# Builds the app for Apple and Intel chips on this Mac. With --publish it also goes on the releases page, for everyone.
# The version is the one in app/tauri.conf.json, with the number of commits as its last part.
# Only what is on GitHub gets built, and nothing goes out that names this Mac or its person.
set -eu
cd "$(dirname "$0")/.."
stop() { echo "Stopped: $1" >&2; exit 1; }

git fetch -q --tags origin main
[ -z "$(git status --porcelain)" ] || stop "there are changes that are not committed"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || stop "this is not what is on GitHub"
VERSION=$(node -p 'require("./app/tauri.conf.json").version.split(".").slice(0, 2).join(".")').$(git rev-list --count HEAD)

# Rust writes the folders it builds in into the program. CI keeps Finder out of making the image.
export RUSTFLAGS="--remap-path-prefix=$HOME=/home" CI=true
npm ci
npm run build
npx tauri build --config app/tauri.conf.json --config "{\"version\":\"$VERSION\"}" --target universal-apple-darwin --bundles dmg

work=$(mktemp -d)
trap 'hdiutil detach -quiet "$work/image" 2>/dev/null || true; rm -rf "$work"' EXIT
cp target/universal-apple-darwin/release/bundle/dmg/*_"$VERSION"_*.dmg "$work/Intuo.dmg"
mkdir "$work/image" "$work/notes"
hdiutil attach -quiet -nobrowse -readonly -mountpoint "$work/image" "$work/Intuo.dmg"

for name in "$HOME" "$(id -un)" "$(id -F)" "$(scutil --get ComputerName)" "$(scutil --get LocalHostName)" "$(git config user.email || true)"; do
  [ -z "$name" ] || ! grep -rqaiF -e "$name" "$work/image" || stop "the app holds a name of this Mac or its person"
done

# Install it from the image, see that it starts, and update an app from it.
cp -R "$work/image/Intuo.app" "$work/Intuo.app"
codesign --verify --deep --strict "$work/Intuo.app"
binary=$(find "$work/Intuo.app/Contents/MacOS" -type f)
lipo "$binary" -verify_arch arm64 x86_64
INTUO_NOTES="$work/notes" INTUO_STATE="$work/state" "$binary" & app=$!
sleep 10
kill "$app" || stop "the app did not stay open"
INTUO_IMAGE="$work/Intuo.dmg" cargo test -p intuo-app -- --include-ignored

[ "${1:-}" = --publish ] || { echo "Intuo $VERSION is fine. Nothing was published."; exit; }
last=$(gh release view --json tagName --jq .tagName)
{ git log "$last..HEAD" --format="- %s" -- app engine features plugins ':!features/software-map/map.json'; printf '\nFor macOS 13.3 or newer. How to open it the first time: see the front page.\n'; } > "$work/changes.md"
gh release create "v$VERSION" "$work/Intuo.dmg" --target "$(git rev-parse HEAD)" --title "Intuo $VERSION" --notes-file "$work/changes.md"
