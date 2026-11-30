#!/usr/bin/env bash
# weevils: the setup started on the weevils site, for a server where the page's line is
#   git clone -q --depth 1 https://github.com/Sc4rville/weevils weevils-setup && bash weevils-setup/get/setup.sh <setup id>
# It does what `npx weevils <setup id>` does, for a fresh server that has git but no Node.js yet: it downloads the
# site's install script (https://get.scarville.tech/install.sh, the same file for everyone, readable there and in
# this repository as get/bootstrap.sh), whole, then runs it with bash and the setup id. This clone is only the way in:
# it is removed before the install starts (re-running the line works), and the install puts weevils in ~/weevils.
set -euo pipefail

site=${WEEVILS_SITE:-https://get.scarville.tech}
site=${site%/}
sid=${1:-}
[[ $sid =~ ^[a-z2-9]{10}$ ]] || { printf '  weevils · usage: bash weevils-setup/get/setup.sh <setup id from the page>\n' >&2; exit 1; }
command -v curl >/dev/null || { printf '  weevils · curl is missing on this server: install it (apt-get install -y curl), then paste the line again.\n' >&2; exit 1; }

# Whole, or nothing runs.
script=$(curl -fsSL -m 60 "$site/install.sh") || { printf '  weevils · could not reach %s: check the network, then paste the line again.\n' "$site" >&2; exit 1; }
[[ $script == *'_weevils_get "$@"'* ]] || { printf '  weevils · %s/install.sh did not come whole: paste the line again.\n' "$site" >&2; exit 1; }

# This clone has done its job.
here=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
[ "$(basename "$here")" != weevils-setup ] || rm -rf "$here"

exec bash -c "$script" weevils-setup "$@"
