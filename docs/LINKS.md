# Living links

A result with something to look at or act on (leads, deals, a library, a report, a render) lives on a small page
that weevils serves itself, and weevboss, sessions and automations send its link instead of a text blurb. In the
weevboss thread and in For you, such a link is bold, in two colours, slowly drifting; a tap opens the page inside
the app.

## Colour means « tap »

In every text of the app (weevboss's thread, session threads, side talks, For you, the onboarding, pages), colour
is for what you can tap, and only for that (2026-12-07). Bold you can't tap is plain bold, in the text's colour. A
real win (`[[win]]**…**`) gets its colours once, while it is celebrated, then settles back to plain bold.

What you can tap wears the colours of what the tap does, in four categories, the same everywhere:

| category | a tap… | examples | colours |
|---|---|---|---|
| `look` | shows a result, in place | any of weevils' pages (whatever its kind), « read all », a fold | violet |
| `open` | goes to a place in the app | a conversation, a session, For you | blue |
| `do` | does something right there | connect, sign in, answer, copy, try, skip, resume, a For you choice | green |
| `web` | leaves for another site, in a new tab | a site, a provider's sign-in page, a post's source | amber |

In the code: `className="living lk-<category>"` (src/ui/living-link.css); a living element given no category is a
`do`. The shades are computed per theme and band to read at WCAG AA (shared/link-colors.ts).

A `do` link in weevboss's words (`/#do=…`) answers in weevboss's thread, so its tap is never silent (2026-12-13): the
link breathes from the tap until weevils has answered, then the line it made weevils write is brought into view and
lit up (src/ui/follow.ts showWhatItSays; from a machine's card, the thread opens first). Tapped again, weevils points
at that same line instead of writing a copy (server/setup.ts sayOnTap). Refused or unanswered, the link blinks twice.

## A logo on every link, and the exact page

A link wears the mark of where its tap goes, before its words, the size of the text and on its baseline, in every
text of the app (weevboss's thread, sessions, side talks, For you, the list pages weevils builds) (2026-12-15):

- a known site (GitHub, Google, Apple, Stripe, Hostinger, npm, Cloudflare… about 100, `shared/link-brands.ts`): its
  brand's mark, `public/link-icons/<slug>.svg` (Simple Icons, CC0; `scripts/link-icons/make.ts` writes them), drawn in
  the link's own colour so it reads in every theme;
- any other site: its own icon, fetched once by weevils' server and kept (`GET /api/link-icon/<host>`,
  `server/link-icons.ts`): the phone never calls the site to draw a link. Public names only, every address checked
  before each request and redirect, https only, images only, at most 200 KB; served with scripts off. A site with
  none wears a plain globe;
- a place in weevils (a session, a page, For you, an answer) and weevils' own actions: weevils' mark; an action that
  goes through a brand (`/#do=github`, `/#do=claude`…) wears that brand.

The mark sits inside the link (a tap on it is a tap on the link, the iPhone home-screen fix included) and stays on the
line with the link's first word (`src/ui/link-mark.tsx`). A raw address is never shown: it reads as a clean short name
(« acme/shop #12 », « Hostinger › example.com › dns »), the whole address on hover.

What a link points at is the agents' part, in weevboss's prompt (`server/orchestrator.<lang>.md`, « A link lands on
the exact page ») and in what every session gets (`server/i18n/agent-tools.ts`): the deepest address that does the
thing, with everything it can carry already filled in (the domain's DNS page, the repo's access page, the API to turn
on in that project), never a homepage or a dashboard's root; when no address is that precise, one plain line says
what to tap there.

## Publish

```sh
weevils page <folder|file> "Title" --kind <kind>      # a folder (its index.html opens) or one file
weevils page list <items.json> "Title" [--kind opportunities]   # an actionable list, built by weevils
weevils page library "Title" <folder>…                # a media library that sorts itself
weevils page proposal <file.json|->                   # options to choose from, drawn by the app (below)
weevils page machine                                  # this install's « How weevils works » page (always there)
weevils pages                                         # what is published
weevils page rm <slug>                                # unpublish
```

Each command prints a markdown link, `[Title](https://<weevils host>/p/<kind>/<slug>)`: paste it as is in a reply,
a brief or a `weevils post`. Automations may run `page` and `pages` too.

A Markdown file (`.md`), published alone or linked from a page, opens formatted: headings, bold, lists, tables, links
and pictures, readable on a phone (server/page-markdown.ts); any HTML written in it shows as text. Still, a page is for
the person: write it for them, never a dump of agent notes, traces or file paths.

Kinds (every one is a `look` link in the app, violet; the kind names the page above its title):

| kind | opens |
|---|---|
| `opportunities` | leads, deals, calls to answer: something to act on |
| `library` | media, files, a collection to browse |
| `preview` | a page or an app to try |
| `report` | a summary, a table, an audit to read |
| `render` | a video, a still, a finished piece |
| `proposal` | a pitch, options, a choice that is the person's (below) |

`list` reads a JSON array, or an object with `items` or `leads`. Per item: `title` (or `name`), `url` (or
`officialUrl`), `source` (or `platform` + `author` / `organisation`), `why` (or `summary`, `fitWhy`, `benefit`),
`date` (or `postedAt`, `deadline`), `fit` (1–5, sorts the list), and one action: `copy` (or `reply`, a text the user
copies before opening the post) or `action: {label, url}`. Items whose `status` is skip, closed, stale, ineligible,
done or dismissed are left out.

`library` keeps, in each folder, the media of finished-work folders (`out`, `final`, `exports`, `shipped`,
`previews`, `og`, `cards`…) when there are any, otherwise all its media; grouped by project (the folders above) and
series (the folder inside), newest first; videos, clips, stills and cards. Hidden folders, `node_modules`, `renders`,
`frames`, `build`, `dist` are never walked. A video's poster is `<name>.poster.jpg` next to it.

`machine` is built in: every install has one, `/p/report/how-weevils-works`. It explains how weevils is made, not
what it is doing: a diagram of the pieces (app and voice → domain and sign-in → weevilsd → weevboss, For you, pages →
requests and goals, memory, automations → tmux, Claude Code hooks + transcripts, Codex app-server → sessions), the
pieces around it (notifications, relay and accounts, other machines, mail bridge, RunPod, storage, install), and the
life of one message from the phone to a session and back. Each piece opens into a few plain sentences and its files
in the repo; the words are in `server/i18n/architecture.ts`, the diagram and files in `server/pages.ts`. Its only
live part is a small mark on the pieces whose files main changed in the last day (the shared hub files, like server/index.ts and server/core.ts, don't count) (`state.json`, from the git
log of weevils' own checkout). No activity feed, no load, no quota: that is the app's job. It replaced the
`weevils-machine` live dashboard, which is removed at the next start.

## Designed pages

Every page an agent makes in weevils is designed with one skill, `skills/weevils-pages/` in this repo (17 Dec, r1351):
the owner's creed (every element earns its place; more useful content, not less content; simplicity, beauty,
interaction that answers), a method (one headline sentence first, real content, a recipe, two or three references,
a small system, screenshots at phone and desk width, then cut), recipes per kind of page, a small kit (`kit/base.css`,
`kit/page.js`, `kit/starter.html`) and a bank of about 690 references (`bank/`: design systems, component and block
libraries, galleries and award winners, templates, exemplary pages, research). Inside a page the weevils app's look is
not the rule: a page's look comes from its subject.

- **Reaching every agent.** `server/install.sh` links each `skills/<name>/` into `~/.claude/skills` (Claude Code)
  and `~/.agents/skills` (Codex) at every install and update; a folder of the person's own with that name is left
  alone, a link whose skill left the repo goes, and uninstalling removes only the links into weevils' clone. The
  sessions' rule (`server/i18n/living-results.ts`) and the pages band's brief (`server/i18n/page-band.ts`) name the
  skill and its file: weevboss runs Claude without skills (`--disable-slash-commands`), so it reads the file.
- **Proof it triggers** (17 Dec, a fresh Claude Code session asked « make me a page that compares the three ways to
  back up the photos on my phone »): with weevils' rule, its second step read the skill's file; plain Claude Code with
  no rule loaded the skill as its first step; a weevboss-like run without skills read the file by its path. Codex
  under weevils' rule said it was using weevils-pages and read its file first; a plain Codex with no rule picked
  OpenAI's own Pages plugin instead, so the rule is what makes it the weevils one.
- **The first page made with it** is the 1.1 release page, `docs/releases/v1.1/` (published as a report).
- A page an agent links in weevboss's thread shows inside the thread: [docs/design/chat-pages.md](design/chat-pages.md).

## The pages band

next's side bar has a « pages » band (or Your factory's « Pages »): every page of this weevils as a tree of documents,
as in Notion (17 Dec 2026, « tu fais des pages à l'intérieur, un peu à la Notion, parce que là c'est juste le bordel
sur la sidebar »), in the order that matters (server/page-band.ts smartBand, computed with each snapshot):

- **Only the pages at the top.** A sub-page (`weevils page … --parent <slug>`) shows under its page once that page's
  chevron unfolds it (the band's own « ch » key on the row's right), folded by default, the choice kept on the
  device. A sub-page whose page is gone stands at the top; a deleted page's sub-pages take its place.
- **A choice nobody made yet first**: a proposal page, its page mark (never a « ? »), « 3 options, one recommended »
  under its name, no tone: it holds nothing up (the work goes ahead with the recommended option).
- **Then what is being built**: a page made here while its conversation works, a proposal while the options chosen on
  it are under way, with the turning star.
- **Then the newest**, by the last change in it or under it. No line under the name.
- **The settled ones last, folded under « N earlier »**: a page nobody kept two days after the last change in its
  tree, its sub-pages with it, never alone. A page made here, or kept (`weevils page pin <slug>`), stays in view.
- The list scrolls inside its own space; the side bar never grows with it.
- weevils' own pages (requests, automations, repositories, how it works) show only when kept, and are never deleted:
  they are published again at every start.

**A page's screen** says where it sits: under its title, the page it sits under (a chevron and its name) and its
sub-pages, each a living link (src/ui/living-link.tsx WebPage). Inside the page, a link to `/p/<kind>/<slug>` of
another page opens it in the same frame (server/pages.ts pageHtml). Every page gets `weevils.css`, the person's
theme; a Markdown page wears it, drawn as a designed document without a line (server/page-markdown.ts).

**Deleting a page.** Its own screen has a bin key in its head, beside its other keys (src/ui/page-delete.tsx): it asks
once in place (« Delete this page? Delete · Keep it »), then the screen goes back. `DELETE /api/pages/<slug>` (a
browser signed in with the access code, never a capture's sign-in, or this machine: `weevils page rm <slug>`)
unpublishes the page and takes it out of the band; nothing of the person's is erased: a published folder stays where
it was made, a made page keeps its folder, only what weevils built for the page goes (a list's, a library's, a
proposal's file). A made page's conversation goes to the archive. weevils' own pages: refused (409).

- `+` (or the band's name while it is empty) opens a nearly blank screen: a couple of ideas drawn from their own
  weevils (a visualizer for one of their automations, a studio for one of their projects…) take turns in the middle,
  with a slow crossfade. A tap on one, or their own words in the box, starts the page.
- A new page gets its own folder, `~/.local/share/weevils/made-pages/<slug>`, a blank first version, its living link
  (`/p/preview/<slug>`) and a conversation: an ordinary Claude session working in that folder, told its job by the
  folder's `CLAUDE.md` (`AGENTS.md` for Codex). Its first message is the idea.
- Opening the page shows that conversation (the app's own session page) with the page itself sitting with the thread,
  above it on a phone, beside it on a wide screen. The page reloads, with a crossfade, each time its files change
  (`GET /api/pages/band/<slug>/stamp`, asked every 1.5 s while it is on screen). Reopened later from the band, it is
  the same conversation: talk on to keep shaping it.
- Its look comes from what it is about (« Designed pages » below), not from the weevils app, unless the person asks
  for the app's look: its keyed address serves `weevils.css`, the current theme's colours as CSS variables (`--ink`,
  `--bg`, `--agent`, `--h24`, `--p0`…`--p15`, `--font`), for the pages that should wear them.
- It may read weevils' own data, read-only: `weevils.json` at its keyed address (sessions, automations and their runs,
  requests and goals, projects, the theme; never a folder, a key or an address). The page still runs in the pages'
  sandbox, without weevils' origin: nothing in it can change anything in weevils. Only pages made in the band get
  these two files.
- A page published elsewhere is kept in view with `weevils page pin <slug>` (`unpin` lets it settle like any other; it
  stays published). It opens as any living link does, without a conversation.
- `weevils page rm <slug>` deletes a page as its bin key does (above).

## Where it lives

- The address is on the weevils host itself: `https://<your weevils address>/p/<kind>/<slug>`. Without a domain it
  is this machine's address (`http://127.0.0.1:4179/p/…`), which the app still recognises and opens.
- A link written with any address of this same weevils opens in place: the one the app is open at, its public one
  (`WEEVILS_PUBLIC_URL`) and the new interface's (`WEEVILS_NEXT_URL`), learnt from the snapshot (`src/ui/own-hosts.ts`).
  weevboss prints the public address; a person on the other one still stays in the app. Anyone else's address is a
  link out.
- A link out opens in a new tab, except in an iPhone's home-screen app, which never opens a new window (a tap on a
  `target="_blank"` link did nothing there, 2026-12-14): there the link is followed in place, and iOS shows the other
  site in Safari's sheet over the app (`src/ui/out-link.ts`, every link of the app; `openOut` for a tap's own handler).
- A published folder or file stays where it was made; the page follows its updates. It must be inside the projects
  folders or weevils' data folder. Pages built by weevils (`list`, `library`) live in `~/.local/share/weevils/pages/`.
- Never use a preview domain (`expose`) for these pages: those are public.

## Who can open it

- Private by default, always. `/p/…` opens only for a signed-in device (or this machine); anyone else gets the
  weevils sign-in, then the page.
- The files are served from `/api/page/<key>/<slug>/…`, a key that opens that one page and nothing else, in a
  sandbox without weevils' origin: the page's script cannot reach the API.
- Hidden files (`.env`, `.git`…) are never served; a library serves only the files it lists.

## Your running sites

A site the person runs on any of their machines (a dev server on `127.0.0.1:<port>`: a dashboard, an app being
built) gets one row in its project in the side bar, « See the site » (a `look` link); a project running several
names each. The row is a plain link, opened on the first tap in a tab of its own (Safari's sheet in an iPhone's
home-screen app): the project's real public site when it has one (`url`, from server/softwares.ts: its package.json
« homepage » or its Caddy site), else the site through weevils' own address and login. Nothing is published: no
`expose`, no public address, no other host. Only an iPhone's home-screen app, which has no tab for weevils' own
address, opens that second kind as a page of the app (sandboxed, below).

- Which sites: what weevils already finds running (server/softwares.ts) on a port whose root answers a page, on every
  machine (`GET /api/web/sites`, server/project-sites.ts), tied to the project holding its repo on that machine.
- Its address, `/?__wv=<marker>`, comes from that list, signed in: the marker is a key for one machine and one port,
  good 12 to 24 hours. Without it, nothing reaches the site; weevils' own port is never opened.
- In a sandbox without weevils' origin (server/site-proxy.ts), like pages: its script cannot reach the API or the app.
  What would refuse the frame or act on weevils is dropped from its answers (X-Frame-Options, its CSP, Set-Cookie,
  HSTS, Clear-Site-Data…); weevils' cookies and token never reach it.
- A sandboxed page has nothing but its address to say which site it belongs to (Chrome sends it no Referer, Safari
  keeps it from changing its path): weevils puts the marker on every address of the site, in its pages, its
  stylesheets, an import map for its modules, and a small script for what its code asks later (fetch, WebSocket,
  history, elements it adds, links it follows). Storage and cookies are lent in memory. server/site-rewrite.ts.
- Another machine's site goes through that machine's weevils, on its link (`/api/web-proxy/<port>/…`, local token
  only). That machine needs a weevils with this route; until it updates, the frame says so.
- Limits: the site's own cookies and storage last only while its page is open (a login of its own does not stay);
  Safari turns its in-place route changes into real page loads; web workers do not start in a sandbox; a site that
  builds its addresses in ways none of the above sees (CSS-in-JS with root paths, say) may miss a file.

## Proposals

**Redrawn and never a gate (17 Dec 2026).** The owner first wanted choice pages gone (« les questionnaires… ils sont
horribles »), then kept them (« il aimait toucher des options sur son téléphone et les voir construites ; seul le look
était affreux ») and added « faut pas que ce soit bloquant »: each option is a tappable card (no box to tick, no « ? »,
nothing rotated), picked it takes the ink; every page has a recommended option (`"recommended": true`, else the
first), marked on its card; the foot says what happens with no pick (« If you pick nothing, it goes ahead with … »).
The session that published goes ahead with that option at once; only spending money, publishing outside or deleting
for good waits for the pick. « Explain » is « More about it ». The rest below stands.

A pitch, a set of options, any choice the person has to make from several items is one page of kind `proposal`,
never a report sent as a link. The app draws it itself, inside Pages: the page's one line of why, then each option
as one plain line with a box to tick and, quietly under it, what it costs; « Explain » unfolds the option in place;
one action at the bottom, « Build the N I ticked ».

```sh
weevils page proposal pitch.json        # or - to read it from stdin; prints [Title](https://<weevils host>/p/proposal/<slug>)
weevils page proposal <slug>            # the page, what was chosen and where each option stands
weevils page proposal                   # every proposal page, one line each
```

```json
{
  "title": "Anti-fragile weevils",
  "why": "One line: what there is to choose, and why now.",
  "items": [
    {
      "id": "live-follows-main",
      "title": "The option in plain words",
      "what": "One sentence: what the person gets.",
      "cost": "One line, optional: what it costs or risks.",
      "details": "Optional: a few plain paragraphs that « Explain » shows first."
    }
  ],
  "session": "optional: the session the choice goes back to (the publishing one by default)",
  "ask": "optional: the ledger request this page answers (r12)"
}
```

At most 20 items. Titles and lines are made plain (no markdown, one line each). Same title: same page, same
address; publishing again keeps what was already chosen (by item `id`, derived from the title when absent). The
page joins the pages band, a For you card says « N choices », and weevboss's thread shows it as a line that waits
until it is answered.

- **Explain.** Unfolding an option shows its `details` at once. With none, or for a follow-up question written
  under it, weevils asks the intelligence that knows the page: a fork of the session that published it (its whole
  context, its tools), or weevboss when that session is gone. The talk stays under the option, never in the
  thread.
- **Sending.** The ticked items each become a request of the ledger (`src` = `page:<slug>`, quoting the item), sent
  in one message to the publishing session while it runs, otherwise to weevboss with the requests already
  recorded. Unticked items become « Not now » (they can be ticked again later). Only the person sends, from the
  app; automations may read a page, never send it.
- **State.** Each option then says where it really stands, read from the ledger and the sessions, never written by
  anyone: Chosen (not started yet), Building (the session doing it, which opens with a tap; « Needs you » when it
  waits on the person), Done (verified with the commit that landed it), Not now. A session that hands an item to
  another links it with `weevils ask link <request> <session>`; the page follows.
- **Where.** `/p/proposal/<slug>` opens the app on the page (`/#p=/p/proposal/<slug>`). A page that was a report
  before keeps its old address: it opens as the proposal.

`weevils decisions` stays for one or a few quick questions with answers to tap (yes or no, this or that) in a For
you post; as soon as there is a list of things to build or to weigh, with something to read for each, it is a
proposal page.

## Lifecycle

- Same kind and title: same page, same address. Publish again to update it.
- A `list` page rebuilds itself when its JSON changes; a `library` page rescans its folders when opened, at most every
  ten minutes.
- A page whose folder is gone disappears from the list. `weevils page rm <slug>` unpublishes; for a page weevils
  built, its folder goes too. A published folder is never deleted by weevils.

## Default delivery and live reports

Every install publishes three private report pages: `/p/report/requests`, `/p/report/automations`, and
`/p/report/repositories`. They read the existing request ledger, recorded automation runs and local Git repository
inventory. They never dispatch, resume or reroute work. Requests retain their actual author and source message;
automation runs retain their source/config revisions and session IDs in the optional source details. Only recorded
runs appear: a queued task or an adopted repository alone is never a successful result. The request/run lists show
up to 150 recent records, with goals alongside requests. Run outcomes are labelled reported success/failure, not
independent verification. Original quotations and identifiers are preserved.

These reports refresh when opened and poll their keyed, read-only `items.json` once a minute while visible. An open
source disclosure pauses replacement so it stays readable. A failed read keeps the last good page; the live endpoint
returns an error rather than a fabricated empty or successful result. No private source paths or credentials enter
shared source. For you preserves named and bare living links even when its short headline removes Markdown or
technical paths; tapping the link opens the page directly, without sending a request to weevboss.

The shared result-delivery rule reaches both project agent launch paths and weevboss's generated instructions.
Questions and acknowledgements stay short; inspectable results use a verified private page link. Existing sessions
receive new launch instructions when next launched, not through an injected turn. Automation instructions retain
execution restrictions. Existing Opportunity hunter publication already uses the shared list builder; a publisher
must successfully obtain its page link before announcing delivery. This does not authorize spending or external
publication.

Rendered contrast can be checked with `scripts/check-living-links.mjs`, supplying an optional external Playwright
module and Chromium executable through `WEEVILS_PLAYWRIGHT` and `WEEVILS_BROWSER`. It uses the actual application
styles and screenshot pixels at phone and desktop widths, including all palette bands, result bands, outside authors,
thread bubbles and five positions of the For you gradient. It does not replace checking a real iPhone.
