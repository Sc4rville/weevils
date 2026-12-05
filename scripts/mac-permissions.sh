#!/bin/bash
# weevils — which program asked macOS for which permission on this Mac (Apple Music, Documents, Photos, other apps'
# data…), and why weevils would be the one. Read-only: changes nothing, sends nothing, needs no password.
#
#   curl -fsSL https://raw.githubusercontent.com/Sc4rville/weevils/main/scripts/mac-permissions.sh | bash
#   … | bash -s -- --days 5        how far back macOS's log is read (default 3 days)
#   … | bash -s -- --watch 3       also watches live for 3 minutes (use weevils meanwhile), for prompts macOS no
#                                   longer keeps in its log
#
# What it reads: macOS's own log of permission requests (tccd: the service asked for, the program macOS holds
# responsible, the one that touched the file, whether a prompt showed, the answer), weevils' service and launcher, and
# when weevils measured the disk. The report is printed and kept in ~/weevils-permissions.txt, to send as it is.
# Written for macOS's bash 3.2 and BSD awk (2026-12-05: a friend's new Mac still got the prompts after the first fix).
set -u
DAYS=3 WATCH=0
while [ $# -gt 0 ]; do
  case $1 in
    --days) DAYS=${2:-3}; shift ;;
    --watch) WATCH=${2:-3}; shift ;;
    -h | --help) sed -n '2,13p' "$0" 2>/dev/null || true; exit 0 ;;
  esac
  shift
done
case $DAYS in '' | *[!0-9]*) DAYS=3 ;; esac
case $WATCH in '' | *[!0-9]*) WATCH=3 ;; esac
OUT=$HOME/weevils-permissions.txt
LOG=${WVPERM_LOG:-log}
[ "$(uname -s)" = Darwin ] || [ -n "${WVPERM_LOG:-}" ] || { echo "This check is for a Mac."; exit 1; }

# The requests in tccd's lines (log show/stream --style compact), one table line each: time, who, service, details.
# tccd writes per request (same msgID): AUTHREQ_CTX (service, preflight), AUTHREQ_ATTRIBUTION (responsible, accessing,
# requesting processes and their paths), AUTHREQ_PROMPTING when a dialog shows, AUTHREQ_RESULT (authValue).
summarize() {
  awk '
  function after(s, key,   i, r) { i = index(s, key); if (!i) return ""; r = substr(s, i + length(key)); sub(/[,}].*$/, "", r); return r }
  function blk(s, name,   i, r) { i = index(s, name "={"); if (!i) return ""; r = substr(s, i); i = index(r, "}"); return i ? substr(r, 1, i) : r }
  function base(p) { sub(/.*\//, "", p); return p }
  function plain(svc) {
    if (svc == "MediaLibrary") return "Apple Music / media library"
    if (svc == "Photos" || svc == "PhotosAdd") return "Photos"
    if (svc == "SystemPolicyDocumentsFolder") return "Documents folder"
    if (svc == "SystemPolicyDesktopFolder") return "Desktop folder"
    if (svc == "SystemPolicyDownloadsFolder") return "Downloads folder"
    if (svc == "SystemPolicyAppData") return "data from other apps"
    if (svc == "SystemPolicyAppBundles") return "update or delete apps"
    if (svc == "SystemPolicyNetworkVolumes") return "network drives"
    if (svc == "SystemPolicyRemovableVolumes") return "removable drives"
    if (svc == "SystemPolicyAllFiles") return "Full Disk Access"
    if (svc == "AddressBook") return "Contacts"
    if (svc == "AppleEvents") return "control another app"
    if (svc == "ListenEvent") return "keyboard monitoring"
    if (svc == "PostEvent" || svc == "Accessibility") return "Accessibility"
    if (svc == "ScreenCapture") return "screen recording"
    if (svc == "FileProviderPresence" || svc == "FileProviderDomain" || svc == "UbiquityFileProvider") return "iCloud Drive / cloud files"
    return svc
  }
  {
    line = $0
    if (index(line, "AUTHREQ") == 0) next
    id = after(line, "msgID=")
    if (id == "") next
    if (!(id in t)) { t[id] = $1 " " substr($2, 1, 8); order[++n] = id }
    if (index(line, "AUTHREQ_CTX")) {
      s = after(line, "service=kTCCService"); if (s != "") svc[id] = s
      if (index(line, "preflight=yes")) pre[id] = 1
    }
    if (index(line, "AUTHREQ_ATTRIBUTION")) {
      r = blk(line, "responsible"); a = blk(line, "accessing")
      rp = after(r, "responsible_path="); if (rp == "") rp = after(r, "binary_path=")
      ap = after(a, "binary_path="); if (ap == "") ap = after(a, "identifier=")
      if (rp == "") rp = ap
      resp[id] = rp; acc[id] = ap
    }
    if (index(line, "AUTHREQ_PROMPTING")) asked[id] = 1
    if (index(line, "AUTHREQ_RESULT")) { v = after(line, "authValue="); res[id] = (v == "0" ? "denied" : v == "2" ? "allowed" : v == "3" ? "limited" : "") }
  }
  END {
    for (k = 1; k <= n; k++) {
      id = order[k]
      if (!(id in svc) || ((id in pre) && !(id in asked))) continue
      rp = resp[id]; who = base(rp)
      if (rp ~ /\/\.local\/share\/weevils\// || who == "weevils" || who == "weevilsd") who = "WEEVILS (" base(rp) ")"
      else if (who == "") who = "?"
      key = svc[id] SUBSEP who SUBSEP base(acc[id])
      if (!(key in first)) { first[key] = t[id]; keys[++m] = key }
      count[key]++; if (id in asked) shown[key] = 1; if (res[id] != "") ans[key] = res[id]
      if (rp != "") rpath[key] = rp; if (acc[id] != "") apath[key] = acc[id]
    }
    for (k = 1; k <= m; k++) {
      key = keys[k]; split(key, f, SUBSEP)
      printf "%s  %-28s asked by %-26s touched by %-12s %s%s x%d\n      (responsible: %s)\n", first[key], plain(f[1]), f[2], f[3], (key in shown ? "PROMPT " : ""), ans[key], count[key], rpath[key]
    }
    if (m == 0) print "  (none)"
  }'
}

state() {
  echo "== This Mac"
  echo "macOS $(sw_vers -productVersion 2>/dev/null || echo ?), $(uname -m)"
  local conf=$HOME/.config/weevils/service.conf dir='' rev='' label=com.github.sc4rville.weevilsd pid='' l
  dir=$(sed -n "s/^WEEVILS_DIR='\{0,1\}\([^']*\)'\{0,1\}$/\1/p" "$conf" 2>/dev/null | head -1)
  [ -n "$dir" ] || dir=$HOME/weevils
  rev=$(git -C "$dir" log -1 --format='%h %cd' --date=format:'%Y-%m-%d %H:%M' 2>/dev/null || true)
  echo "weevils: ${rev:-not found} in $dir"
  if [ -f "$dir/server/mac-guard.mjs" ]; then echo "  fix of 12-04 (agents kept out of private folders): yes"; else echo "  fix of 12-04: NO"; fi
  if grep -q appleCache "$dir/server/mac-guard.mjs" 2>/dev/null; then echo "  fix of 12-05 (disk view out of Apple's caches): yes"; else echo "  fix of 12-05: NO"; fi
  l=$(launchctl print "gui/$(id -u)/$label" 2>/dev/null || true)
  if [ -n "$l" ]; then
    pid=$(printf '%s\n' "$l" | awk '$1 == "pid" {print $3; exit}')
    echo "service: $(printf '%s\n' "$l" | awk '$1 == "state" {print $3; exit}'), pid ${pid:-none}, runs $(printf '%s\n' "$l" | awk '$1 == "program" {print $3; exit}')"
    printf '%s\n' "$l" | awk '/last exit code/ {sub(/^[ \t]+/, ""); print "  " $0; exit}'
  else echo "service: not loaded ($label)"; fi
  if [ -n "$pid" ]; then
    echo "head of the service, what macOS names: $(ps -p "$pid" -o comm= 2>/dev/null)"
    ps -A -o pid=,ppid=,comm= 2>/dev/null | awk -v top="$pid" '{p[$1] = $2; c[$1] = $3} END {for (x in p) {y = x; while (y in p && y != top && y != 1) y = p[y]; if (y == top && x != top) n[c[x]]++} for (k in n) printf "  under it: %s x%d\n", k, n[k]}' | head -12
  fi
  local launcher=$HOME/.local/share/weevils/launcher/weevils copy=$HOME/.local/share/weevils/bin/weevils
  if [ -x "$launcher" ]; then echo "launcher: $(codesign -dv "$launcher" 2>&1 | awk -F= '/^Identifier|^CDHash/ {printf "%s=%s ", $1, $2}')"; else echo "launcher: none (no Apple compiler, or older weevils)"; fi
  [ ! -e "$copy" ] || echo "old copy of node named weevils: present ($(stat -f '%Sm' "$copy" 2>/dev/null))"
  local snap=$HOME/.local/share/weevils/disk/snapshots.jsonl at
  if [ -s "$snap" ]; then
    echo "disk measured by weevils at:"
    sed -n 's/.*"at":\([0-9]*\).*/\1/p' "$snap" | tail -5 | while read -r at; do echo "  $(date -r $((at / 1000)) '+%Y-%m-%d %H:%M:%S' 2>/dev/null || echo "$at")"; done
  else echo "disk measured by weevils: never"; fi
  echo "claude: $(command -v claude 2>/dev/null || echo none) -> $(readlink "$(command -v claude 2>/dev/null || echo /nonexistent)" 2>/dev/null || true)"
}

{
  echo "weevils — macOS permission check, $(date '+%Y-%m-%d %H:%M')"
  echo
  state
  echo
  echo "== Permission requests macOS logged, last $DAYS day(s), first time each (PROMPT = a dialog showed)"
  echo "   WEEVILS = asked in weevils' name; Terminal = the Terminal app (the installer, or anything typed there)"
  tmp=$(mktemp "${TMPDIR:-/tmp}/wvperm.XXXXXX") || exit 1
  if ! "$LOG" show --last "${DAYS}d" --info --style compact --predicate 'subsystem == "com.apple.TCC" AND eventMessage BEGINSWITH "AUTHREQ"' >"$tmp" 2>"$tmp.err"; then
    echo "  macOS refused to show its log: $(head -c 200 "$tmp.err")"
    echo "  (this account may not be an administrator: run the same line with sudo in front)"
  fi
  summarize <"$tmp"
  echo "  ($(grep -c AUTHREQ "$tmp" 2>/dev/null || echo 0) log lines read)"
  if [ "$WATCH" -gt 0 ]; then
    echo
    echo "== Live, $WATCH minute(s): use weevils now (open it on the phone, send a message)"
    "$LOG" stream --level debug --style compact --predicate 'subsystem == "com.apple.TCC" AND eventMessage BEGINSWITH "AUTHREQ"' >"$tmp" 2>/dev/null &
    w=$!
    sleep $((WATCH * 60))
    kill "$w" 2>/dev/null; wait "$w" 2>/dev/null
    summarize <"$tmp"
  fi
  rm -f "$tmp" "$tmp.err"
  echo
  echo "Kept in $OUT: send that file (or a screenshot of this) to whoever asked."
} 2>&1 | tee "$OUT"
