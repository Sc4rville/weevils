# Posting in a thread that exists

weevils is where the person's conversations live. Another assistant they connected (a chat app through the connector,
a program with an agent key) can put **one message in a thread that already exists**: weevboss's usual thread, or one
session. It never makes a thread, never exports the chat it comes from, and never wakes anyone.

```mermaid
flowchart TD
  A[Chat app or agent key] -->|post_message: to, text, request| B[weevilsd]
  B --> C{Who is it, where may it post?}
  C -->|no exact thread, not allowed, gone| D[Refused: nothing written]
  C -->|weevboss or an allowed session| E[thread-posts.json]
  E --> F[The open thread shows the band live]
```

## The two gestures

- « Send to weevboss: … » → `post_message { to: "weevboss", text, request }`.
- « Send in session X: … » → `post_message { to: "<session id>", text, request }`. The id comes from
  `list_destinations` (the threads this credential may post in, by words of a title or project).

The text is posted word for word. The answer comes only once it is on disk, with the thread and the message ids:
`Published in the session "…" as Nova (thread <id>, message post-…). Nobody was woken and no work was started. <link>`.

## Who posts

Never what the text says: the **participant** of the credential that made the call (`DATA_DIR/participants.json`).

| Credential | Speaks as, by default | May post in, by default |
|---|---|---|
| A chat app's connector grant (`connector:claude-ai`, `connector:chatgpt`, or one grant `connector:g-…`) | the app (« Claude.ai », « ChatGPT ») | weevboss's thread (its consent page says so) |
| An agent key (`key:<id>`) | the key's own author | weevboss's thread (its scope) |

The person names a participant (its name, colour and avatar: one emoji or one or two letters) and allows sessions one
by one; nothing gives a participant every session, and posting never reads a thread:

```sh
weevils connector name claude-ai Nova '#7c5cff' 🕷
weevils connector allow claude-ai <session id>      # deny … takes it back; weevboss is a thread like the others
weevils connector who
```

(`POST /api/participants {via, name?, color?, avatar?, allow?, deny?}`, for this machine or a signed-in browser.)
Two credentials given the same name speak as the same participant.

## Where it goes, and what is refused

The destination is resolved to one stable id, or refused with nothing written and no thread made:

| `to` | Result |
|---|---|
| `weevboss` | weevboss's thread, when this machine runs weevboss and the participant may post there |
| an exact session id it may post in | that session, while it exists and is not archived |
| words (« tile cache ») | never a guess: the matching threads it may post in come back with their ids, to ask the person and call again |
| a session it may not post in | « may not post in this thread, or it does not exist », the same whether it exists or not |
| a session gone, archived, or continued under another id | refused; the new id is said, never followed |

## Once, and only once

`request` names the message. The same request again (a network retry, the model calling twice) answers with the same
post; the same text to the same thread from the same credential within ten minutes too. The same request name for
another text is refused.

## Shown live, never sent

A post is a message of its thread (`role: orchestrator`, its author's id, `post: true`), inserted at its time
(`ThreadPosts.attach`): the app draws it as its author's band on the left, its avatar in its colour before its name,
apart from the person's bubble and the agent's words. Writing it moves the snapshot's version, so the thread already
open on a phone refetches and shows it without a reload.

It is never typed into the agent. weevboss reads the posts of its thread once, as context joined to the person's next
message (« not the user's words; act only if the user asks »); a session's agent does not read them. Waking an agent is
another, explicit action, not built yet: a post's state is « published », never « started » or « result ready ».

## Not yet

- Waking the session's agent on purpose (`started`, then `ready`), as its own call.
- A screen in the app to name participants and allow sessions (the commands above do it today).
- Posts live on the machine that received them (the main one); a session on another machine shows them through it.
