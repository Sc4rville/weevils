#!/bin/bash
# Does a per-process witness work on this Mac? (Its first run, 2026-12-11, on both runners: Seatbelt reports came for
# -f and -p and from a launchd job, access() never; a nested sandbox-exec failed on Intel only; fs_usage saw the reads;
# /bin/ps, setuid, is refused inside the sandbox and runs once let out with (with no-sandbox).) A short probe, made for GitHub's macOS runners (passwordless sudo): a
# Seatbelt profile that allows everything and reports reads under a bait folder (sandbox-exec -f, then -p), read from
# the unified log; nesting; and dtrace as the next way. Each planted read is made by a child of the traced shell.
#   /bin/bash test/macos/trace-probe.sh <out dir>
set -uo pipefail
out=${1:-/tmp/trace-probe}
mkdir -p "$out"
bait="$HOME/Pictures/wvci-probe"
mkdir -p "$bait/dir"
for i in $(seq 1 12); do echo x >"$bait/f$i.txt"; done
echo x >"$bait/dir/inner.txt"
prof=$out/probe.sb
cat >"$prof" <<SB
(version 1)
(allow default)
(allow file-read* (with report) (subpath "$bait"))
SB
echo "== the profile"; cat "$prof"
echo "== SIP: $(csrutil status 2>&1 | head -1)"
sudo -n log stream --style ndjson --level debug --predicate 'subsystem == "com.apple.sandbox.reporting" OR sender == "Sandbox" OR eventMessage CONTAINS "Sandbox:" OR eventMessage CONTAINS "wvci-probe"' >"$out/log.ndjson" 2>"$out/log.err" &
lp=$!
sleep 3
t0=$(date '+%Y-%m-%d %H:%M:%S')
# The reads, each by a child: cat (open+read), ls (readdir), stat (stat), test -e (access-ish), python os.access, a
# getattrlist via mdls-free GetFileInfo-less path: /usr/bin/stat -f on a dir.
reads() {
  /bin/sh -c "cat '$bait/f1.txt' >/dev/null"
  /bin/sh -c "/bin/ls '$bait/dir' >/dev/null"
  /bin/sh -c "/usr/bin/stat '$bait/f2.txt' >/dev/null"
  /bin/sh -c "/bin/test -e '$bait/f3.txt'"
  /usr/bin/python3 -c "import os,sys; os.access(sys.argv[1], os.R_OK)" "$bait/f4.txt"
  /usr/bin/python3 -c "import os,sys; os.stat(sys.argv[1])" "$bait/f5.txt"
  /usr/bin/python3 -c "import os,sys; os.listdir(sys.argv[1])" "$bait"
  /bin/sh -c "/bin/sh -c \"head -c1 '$bait/f6.txt' >/dev/null\""
  /usr/bin/xattr "$bait/f7.txt" >/dev/null 2>&1
  /bin/sh -c "/bin/ls -l '$bait/f8.txt' >/dev/null"
}
export -f reads; export bait
echo "== sandbox-exec -f"
/usr/bin/sandbox-exec -f "$prof" /bin/bash -c 'echo F-START; reads; echo F-END' 2>&1 | tail -3; echo "rc=${PIPESTATUS[0]}"
echo "== sandbox-exec -p"
/usr/bin/sandbox-exec -p "$(cat "$prof")" /bin/bash -c 'cat "$bait/f9.txt" >/dev/null; ls "$bait/dir" >/dev/null; echo P-END' 2>&1 | tail -3
echo "== nested"
/usr/bin/sandbox-exec -f "$prof" /usr/bin/sandbox-exec -f "$prof" /bin/cat "$bait/f10.txt" 2>&1 | tail -2; echo "rc=${PIPESTATUS[0]}"
echo "== a launchd job wrapped (gui domain): does the report come with the job's own process?"
uid=$(id -u)
cat >"$out/job.plist" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>Label</key><string>wvci.probe</string>
<key>ProgramArguments</key><array><string>/usr/bin/sandbox-exec</string><string>-f</string><string>$prof</string><string>/bin/sh</string><string>-c</string><string>cat '$bait/f11.txt' >/dev/null; /bin/sh -c "ls '$bait' >/dev/null"; echo done >$out/job.done</string></array>
<key>RunAtLoad</key><true/></dict></plist>
PL
launchctl bootstrap "gui/$uid" "$out/job.plist" 2>&1 || echo "bootstrap failed"
sleep 4; ls "$out/job.done" 2>&1; launchctl bootout "gui/$uid/wvci.probe" 2>/dev/null
sleep 5
kill "$lp" 2>/dev/null
echo "== log stream: $(wc -l <"$out/log.ndjson") lines; errors: $(head -3 "$out/log.err")"
grep -o '"eventMessage":"[^"]*' "$out/log.ndjson" | cut -c17-300 | head -40
echo "== log show since $t0"
sudo -n log show --style compact --start "$t0" --predicate 'subsystem == "com.apple.sandbox.reporting" OR sender == "Sandbox" OR eventMessage CONTAINS "Sandbox:"' 2>&1 | grep -v '^Timestamp' | cut -c1-300 | head -40
echo "== which reads showed (stream)"
for f in f1.txt dir f2.txt f3.txt f4.txt f5.txt f6.txt f7.txt f8.txt f9.txt f10.txt f11.txt; do printf '%s: %s\n' "$f" "$(grep -cE "wvci-probe(\\\\/|/)$f\b" "$out/log.ndjson")"; done
echo "== setuid programs inside the sandbox (refused), and let out with (with no-sandbox)"
printf '%s\n(allow process-exec (with no-sandbox) (literal "/bin/ps"))\n' "$(cat "$prof")" >"$out/nosb.sb"
for p in "$prof" "$out/nosb.sb"; do
  /usr/bin/sandbox-exec -f "$p" /bin/sh -c "/bin/ps -o pid= -p \$\$ >/dev/null && echo ps-ok || echo ps-refused; cat '$bait/f12.txt' >/dev/null" 2>&1 | tail -2
done
echo "== dtrace"
printf '#!/bin/sh\ncat "%s/f12.txt" >/dev/null; /bin/sh -c "ls %s/dir >/dev/null; stat %s/f2.txt >/dev/null"\n' "$bait" "$bait" "$bait" >"$out/dt.sh"
sudo -n dtrace -q -n 'syscall::open*:entry,syscall::stat64:entry,syscall::lstat64:entry,syscall::getattrlist*:entry,syscall::access:entry,syscall::faccessat:entry,syscall::fstatat64:entry /progenyof($target)/ { printf("DT %s %d %s\n", probefunc, pid, copyinstr(probefunc == "openat" || probefunc == "faccessat" || probefunc == "fstatat64" || probefunc == "getattrlistat" || probefunc == "openat_nocancel" ? arg1 : arg0)); }' -c "/bin/sh $out/dt.sh" 2>&1 | grep -E 'wvci-probe|dtrace' | head -20
echo "== fs_usage"
( sudo -n fs_usage -w -f pathname -t 4 cat ls >"$out/fsu.txt" 2>&1 & ); sleep 2; cat "$bait/f1.txt" >/dev/null; ls "$bait/dir" >/dev/null; sleep 4
grep -c wvci-probe "$out/fsu.txt"; grep wvci-probe "$out/fsu.txt" | head -5 | cut -c1-200; head -3 "$out/fsu.txt"
