// Reviewed iPhone examples from the publishers’ US App Store listings.
export const references = {
  "ChatGPT": {
    "frame": "phone-reply",
    "source": "https://apps.apple.com/us/app/chatgpt/id6448311069",
    "url": "https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/a9/cc/ed/a9ccedaa-b241-de9c-b7ab-f7c48f2a924b/3_iPhone.jpg/320x480bb.jpg"
  },
  "Claude": {
    "frame": "phone-sidebar",
    "source": "https://apps.apple.com/us/app/claude-by-anthropic/id6473753684",
    "url": "https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/17/cd/8a/17cd8a53-4129-5402-3ee3-573c63c2709e/Code_Review.png/392x696bb.png"
  },
  "Notion": {
    "frame": "phone-sidebar",
    "source": "https://apps.apple.com/us/app/notion-notes-tasks-ai/id1232780281",
    "url": "https://is1-ssl.mzstatic.com/image/thumb/PurpleSource211/v4/8f/a4/5c/8fa45ce1-ea9a-8148-1928-b1939028c8ce/NotionLabs_Notion_iOS-6.9_US_Screenshots_250924_02.png/320x480bb.jpg"
  },
  "Linear": {
    "frame": "phone-feed",
    "source": "https://apps.apple.com/us/app/linear-mobile/id1645587184",
    "url": "https://is1-ssl.mzstatic.com/image/thumb/PurpleSource221/v4/7f/ee/d8/7feed884-5d24-9a29-4850-a1301f0f761a/inbox.png/320x480bb.jpg"
  }
}

export async function referenceImage(name) {
  const ref = references[name]
  const res = await fetch(ref.url, {redirect:'error', signal:AbortSignal.timeout(15000)})
  if (!res.ok) throw Error()
  const mimeType = res.headers.get('content-type')?.split(';')[0]
  if (!['image/png','image/jpeg'].includes(mimeType)) throw Error()
  const bytes = Buffer.from(await res.arrayBuffer())
  if (bytes.length > 500000) throw Error()
  return {type:'image', mimeType, data:bytes.toString('base64')}
}
