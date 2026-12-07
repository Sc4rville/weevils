#!/usr/bin/env bash
# Makes the stable key, once (docs/updates.md « A version »): the key GitHub Actions signs stable releases with
# (.github/workflows/release.yml). The private half goes straight into the repository's secret WEEVILS_STABLE_KEY and is shredded
# here; the public half is written to get/stable-key.pub, for you to commit. Installs that run a version carrying that
# file take signed releases only. Never run twice: an existing get/stable-key.pub is never replaced (a new key would
# need every install to trust it first, through a version signed by the old one).
# Needs gh signed in with admin access to the repository. Usage: get/setup-stable-key.sh [--repo <owner>/<repo>]
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
top=$(git -C "$here/.." rev-parse --show-toplevel)
pub=$top/get/stable-key.pub
repo=''
[ "${1:-}" != --repo ] || repo=${2:-}
if [ -z "$repo" ]; then
  repo=$(git -C "$top" remote get-url origin | sed -nE 's#.*github\.com[:/]([^/]+)/([^/]+)$#\1/\2#p' | sed 's/\.git$//')
fi
[[ $repo =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || { echo "setup-stable-key: no GitHub repository (--repo <owner>/<repo>)" >&2; exit 1; }
[ ! -e "$pub" ] || { echo "setup-stable-key: $pub already exists: the stable key is made once, never replaced" >&2; exit 1; }
command -v gh >/dev/null || { echo "setup-stable-key: gh is not installed" >&2; exit 1; }
gh auth status >/dev/null 2>&1 || { echo "setup-stable-key: gh is not signed in" >&2; exit 1; }

umask 077
tmp=$(mktemp -d)
gone() {
  if command -v shred >/dev/null; then find "$tmp" -type f -exec shred -u {} + 2>/dev/null || true; fi
  rm -rf "$tmp"
}
trap gone EXIT
ssh-keygen -q -t ed25519 -N '' -C weevils-stable -f "$tmp/stable"
gh secret set WEEVILS_STABLE_KEY -R "$repo" <"$tmp/stable" >/dev/null
cp "$tmp/stable.pub" "$pub"
chmod 644 "$pub"
echo "stable key made: the secret WEEVILS_STABLE_KEY is set on $repo, its public half is in get/stable-key.pub."
echo "Next: commit get/stable-key.pub to next; the first version shipped with it (npm run ship) is signed by .github/workflows/release.yml."
