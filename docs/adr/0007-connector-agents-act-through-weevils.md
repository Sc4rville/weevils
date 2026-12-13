# ADR 0007 · Agents act through the connector, under their own name

Status: accepted (2026-12-13) · Replaces [ADR 0005](0005-five-connector-tools.md) · Specified in
[05 Connector](../spec/05-connector.md#agents-through-the-connector)

## Context

On 2026-12-13 a ChatGPT agent handed weevboss a mandate through the connector. The five tools of ADR 0005 only knew
the weevbook: the chat was saved, the request became a turn held for a dispatcher that does not run without a hub,
and the result told the chat app an agent was working. Nothing reached weevboss, nothing showed in the app. The owner
asked for the opposite: an agent connected this way must really prompt weevboss and start or drive sessions, under
its own name, with honest status.

## Decision

Ten tools. The five of ADR 0005, where `send_to_weevboss` (final) and `continue_with_agent` now reach weevboss's
thread where it runs, and five that act through weevils: `ask_weevboss`, `list_sessions`, `start_session`,
`send_to_session`, `check_request`. Everything they send is signed by weevils `[from:<app>[-<name>]]` from the token's
app and the agent's declared name, with an agent key's limits (10 a minute, 100 an hour). Results say only what
happened: delivered, accepted, working (when weevils sees it), waiting for the user, done, stopped.

## Consequences

- A connector token can now set agents working, as an agent key or weevboss can: weevboss and the sessions take it as
  a colleague's request, never the person's; nothing spends, publishes or deletes on its word alone. The consent page
  says so.
- The tool descriptions and `instructions` steer the chat app's model to `ask_weevboss` for anything to be done;
  `send_to_weevboss` saves and hands over the chat.
- Still no tool to rename, move, merge or delete a thread, nor to read files or change settings.
