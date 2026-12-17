# One product, one source

The product and source URL are **https://github.com/Sc4rville/weevils**. Shared product improvements belong in this
repository, including fixes discovered while helping one person.
Personal configuration, accounts and data are not product source.

## Two branches: `next` takes the work, `main` ships

- **`next`** is where every change lands: every session, every automation, every contributor. Never `main`.
  `scripts/ship.mjs`, `server/auto-merge.ts` and the onboarding lab find it by themselves (a repository that keeps a
  `next` branch lands there). The setup server checks each `next` commit (`get/follow-main.sh next`, the
  `weevils-get-next` timer: `npm ci`, `npm run lint`, the tests, the build, in a throwaway worktree) and only if they
  pass signs it for the **edge** channel (`/next.txt`, `/next/…`). The author's own install follows it
  (`WEEVILS_AUTHOR=1`, edge by default), and so does their preview of the interface.
- **`main`** is the release branch: it moves only when the author says so, and each of its commits is a numbered
  version (`v1.0`, `v1.1`…). Everyone else's install follows it (the **stable** channel), quietly, with a health
  check and the way back (docs/updates.md). New installs get it too.

This repository is public, so a commit is public as soon as it lands on `next`, before any gate: what may be public is
checked earlier, at the push (`scripts/check-public.mjs`, CONTRIBUTING.md « Product or personal »).

## Shipping a version (the author's word only)

When the author says « ship it » (« take all these changes and ship a v1.1 »), weevboss runs, in weevils' checkout:

```sh
npm run ship                      # the next minor step: v1.1 after v1.0
npm run ship -- 2.0               # a number of the author's own
npm run ship -- --notes notes.md  # their own words for the notes
npm run ship -- --dry-run         # what it would do, nothing changes
```

It refuses when `main` has commits `next` lacks, when `next` has nothing new, or (run on the setup server's machine,
as weevboss does) when its checks found `next`'s commit red or have not finished. Otherwise it tags `next`'s commit `vX.Y.Z` with the notes (the changelog's sections new since the
last version: plain words, as written there) and pushes `main` onto it with the tag, together, fast-forward only.
GitHub then builds that commit, signs it with the stable key, and publishes the release
(`.github/workflows/release.yml`); installs take it within about 30 minutes. Nothing else moves `main`: no schedule, no
automatic promotion, no merge by hand. A fix that must reach everyone at once lands on `next` and ships as a patch
(`npm run ship -- 1.1.1`). A security fix also adds one line to `get/security-fixes` in its own commit: every install takes the version that
holds it at once, without asking about the person's own changes, even in « Ask me » mode (docs/updates.md).

## Every product change

Product goes to public `next`, generic; what is personal stays in the person's config or a private repository
(CONTRIBUTING.md, « Product or personal »). Private work reaches public `next` one way only: a branch cut from public
`next`, the commits cherry-picked onto it, `npm run check`, a push of that branch to the public repository (the
pre-push guard checks it), merged onto `next`.

1. Work from current `next`, or an existing feature branch in this repository. Preserve other workers'
   dirty files. Use a separate worktree when needed; do not copy an old release tree back over current product code.
2. Implement the shared behavior in source and keep user configuration outside it. Run `npm run check` and the
   checks appropriate to the change (including blank installation checks when changing the installer).
3. Rebase on `next`, then push fast-forward to `next` (`git push <public> HEAD:next`), never to `main`, never forced.
   A pull request targets `next` (`gh pr create --base next`); GitHub's default stays `main`, what installs clone.
   A memory note or local unpushed fix is not delivery. Then record it (`docs/project/`, CONTRIBUTING.md).
4. On the author's install, the running weevils takes it from `next` (an automation's landing does it by itself;
   a session that deploys by hand pulls `next` into the live checkout, builds, and restarts only if server code
   changed).

Unmerged work is pending integration, even when its private preview works. Preserve the universal onboarding work
and approved experience while integrating other fixes; do not silently drop one worker's changes during a release.
Report these revisions separately: **canonical source**, **candidate source**, **tested source**, **running build**.
Do not transfer test results from an older source to a newer one without identifying which files changed and what
was revalidated. A frontend build ID alone does not prove the backend revision or that a user completed AI login.

## RC2 is historical

`release/public-0.1.0-rc.2` remains immutable at `5798ba21aeab1b817fb8f00a1b816056dde80825`. Its filtered canonical
source was `ba46ee0f0750ebfd1c3cbcd619060b9741fe85e0`; its recorded application base was
`099b4202f994bcacb02793e4dedb72577f54da75`. The wording and test counts inside that snapshot describe that historical
release. They do not describe today's `main`. Do not move the ref, replace its assets, change its running instance,
or advertise it as the latest product. Its validation remains available in `docs/release-validation.json` on that ref.

## Check staleness

Run from a checkout containing this workflow. Fetching updates Git metadata, not another worker's files:

```sh
git fetch --no-tags origin main
python3 scripts/release.py status
```

The default comparison is the fetched `origin/main` against RC2. Exit **2** means stale, **0** means exact recorded
source/file parity, and **1** means unavailable or invalid evidence. An unknown legacy source is never called current.
The helper uses the selected Git ref; it does not silently fetch or claim that a cached tracking ref is live GitHub.
Use `--canonical HEAD` only to inspect an explicitly named review branch before integration.

Optional `--tested <sha>` and `--running <sha>` show separately reported revisions; they **do not assert** that checks
passed or inspect a server. Obtain those SHAs from actual check receipts and deployment/build evidence. Preserve
their evidence outside public source. Missing evidence stays unknown. None of these commands touch a running service.

## Generate the next private candidate

After integration and fetching, export directly from committed Git objects, never from the working directory:

```sh
python3 scripts/release.py export --source origin/main --output /private/release/weevils-next.tar.gz
python3 scripts/release.py verify /private/release/weevils-next.tar.gz
tar -xOf /private/release/weevils-next.tar.gz weevils/release-manifest.json > /private/release/manifest.json
python3 scripts/release.py status --manifest /private/release/manifest.json
```

Choose a new private output path for each candidate. The helper refuses overwrites and creates a mode-0600 archive.
The same commit/policy produces identical archive bytes: sorted files, fixed metadata, no current clock, author email,
working-tree changes, Git directory or parent history. The embedded manifest records the source SHA/tree, policy hash,
and every exported file's Git blob, SHA-256 and mode. Verification checks every byte against that exact canonical tree.
New shared source files are included automatically; the narrow privacy policy is in `scripts/release-policy.json`.
No fixes are maintained in the export, and no old candidate is used as its source.

This is reproducible **private preparation**, not a safety or publication approval. The manifest deliberately marks
checks, clean installation and secret/asset review as unperformed or unrecorded. Run checks and a clean installation
against the generated candidate, scan its actual files/objects and assets, and keep results tied to its source SHA
and archive hash. If canonical `main` advances, report the difference or generate and validate a newer candidate.
Licensing, the approved logo/third-party notices and installer fixes must be integrated in canonical source; an export
does not silently inject prepared changes from an older branch. Do not claim Apache-2.0 while the exported source
still declares another license.

## Private data and publication

Keep HOME contents, configuration, tokens, accounts, SSH keys, cookies, login links/QRs, voice recordings, transcripts,
memory, private project data and recovery notes outside shared source. The policy excludes known historical personal
publications, internal notes and the private design kit, including the three removed optional inspiration images.
Path filtering is not a content secret scan: review fixtures, examples, assets and new tracked files before publication.
Do not remove the functional approved official logo because unrelated historical references were excluded.

The exporter creates only a source archive. It neither creates nor pushes a ref, release, invitation or public URL.
If a reviewed parentless Git snapshot is needed, derive it from this verified export, preserve the manifest, use a
new immutable ref in the canonical repository and push it privately. Never force-push, delete or rewrite old refs.
Making the existing repository public exposes its other refs/history too; a clean archive or parentless candidate
does **not** clear the preserved private history. Public visibility and final distribution need explicit owner approval.

## Private preview access wrappers during builds

The canonical installation can register reviewed, token-free HTML wrappers in
`~/.local/share/weevils/private-previews/wrappers/`. The private
`build-wrappers.json` registration records their filenames and SHA-256 hashes,
plus the canonical Git common directory. Neither the wrappers nor this
registration belongs in Git or in a source export.

Vite emits the registered wrappers as build assets, including for a clean build
or a staging `--outDir`. The same checkout's worktrees share the registration;
independent clones, source exports and fresh users do not. Only registered HTML
is read, never adjacent JSON credentials. A missing, changed or symlinked wrapper
fails the build before output cleaning, so it cannot silently publish a partial
set. Review changed wrappers before explicitly registering their new hashes with
`registerPreviewWrappers` from `scripts/private-preview-wrappers.ts`.

Deployment must copy the complete successful build output. Existing private
wrapper exclusions may stay in place; on a fresh destination the wrappers must
also be copied from that build. Do not clean a live `dist` before producing a
successful staged build, or restore HTML from an older app bundle. The wrapper's
availability and its target preview's health are separate checks: HTTP 200 on an
access page does not prove that its destination works. Credentials remain behind
the authenticated file API and are fetched only by the signed-in browser.
