// The stream's format rules live in shared/foryou-format.ts (the server reads them too: which posts the stream shows
// decides which are worth a picture). Here the app plugs in what only it knows: the talks that ended under the
// person's eyes during this visit.
import { setEndedHere } from '../../shared/foryou-format.ts'
import { endedHere } from './talk-ended.ts'

setEndedHere(endedHere)

export * from '../../shared/foryou-format.ts'
