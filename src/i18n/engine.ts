// Which AI subscription works where (src/ui/engine-label.tsx): weevboss's quiet label and its one link.
import { defineMessages } from './index'

export default defineMessages({
  fr: {
    /** For screen readers, on weevboss's label: « weevboss tourne sur Claude ». */
    bossOn: (name: string) => `weevboss tourne sur ${name}`,
    /** The link that moves weevboss onto the other connected engine: « passer à ChatGPT ». */
    use: (name: string) => `passer à ${name}`,
  },
  en: {
    bossOn: (name: string) => `weevboss runs on ${name}`,
    use: (name: string) => `use ${name}`,
  },
})
