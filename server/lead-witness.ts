// The witness of the leader lease, as a command (docs/project/core-everywhere.md): on the hub, `weevils-service lease`
// runs it for the member whose SSH key asked (the key's forced command fixes the member, never the caller):
//
//   node server/lead-witness.ts <member> <read|take|renew|give|release> [term] [to]
//
// It prints the witness's answer, one line of JSON. The lease file is DATA_DIR/lead/lease.json of the hub.
import os from 'node:os'
import path from 'node:path'
import { parseLeaseArgs, witnessAt } from './lead-lease.ts'

export const witnessFile = (home = os.homedir()) => path.join(home, '.local', 'share', 'weevils', 'lead', 'lease.json')

if (import.meta.url === `file://${process.argv[1]}`) {
  const [member = '', ...args] = process.argv.slice(2)
  const op = parseLeaseArgs(member, args)
  if (!op) {
    process.stdout.write(`${JSON.stringify({ ok: false, why: 'bad' })}\n`)
    process.exit(2)
  }
  process.stdout.write(`${JSON.stringify(witnessAt(process.env.WEEVILS_LEAD_WITNESS || witnessFile(), op))}\n`)
}
