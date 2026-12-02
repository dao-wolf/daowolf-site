// Presentation of a note's body or a card's story. The data stays plain text: this only finds its blocks (split on
// blank lines), lines, short headings, "- " bullets, a "Sources:" block and http(s) addresses. Nothing is HTML
// here: the page renders every part through Astro's escaping.
export interface Part {
  text: string
  href?: string
}
export interface Line {
  parts: Part[]
  head: boolean
  bullet: boolean
}
export interface Block {
  sources: boolean
  lines: Line[]
}

// An address ends before trailing punctuation, which stays as text.
const ADDRESS = /https?:\/\/[^\s]*[^\s.,;:!?)\]]/g

// A LinkedIn post (not a profile, company page or short link) is shown as words, since its address is long and says
// nothing. The link itself stays the address exactly as written in the data.
const LINKEDIN_HOSTS = ["linkedin.com", "www.linkedin.com"]
const LINKEDIN_PATHS = ["/posts/", "/feed/update/"]
const LINKEDIN_POST_TEXT = "See the post on LinkedIn"

function isLinkedInPost(address: string): boolean {
  try {
    const { hostname, pathname } = new URL(address)
    return (
      LINKEDIN_HOSTS.includes(hostname) &&
      LINKEDIN_PATHS.some(start => pathname.startsWith(start))
    )
  } catch {
    return false
  }
}

function parts(line: string): Part[] {
  const out: Part[] = []
  let from = 0
  for (const m of line.matchAll(ADDRESS)) {
    if (m.index > from) out.push({ text: line.slice(from, m.index) })
    out.push({
      text: isLinkedInPost(m[0]) ? LINKEDIN_POST_TEXT : m[0],
      href: m[0],
    })
    from = m.index + m[0].length
  }
  if (from < line.length) out.push({ text: line.slice(from) })
  return out
}

export const textBlocks = (text: string): Block[] =>
  text
    .replace(/\r\n?/g, "\n")
    .split(/\n[^\S\n]*\n/)
    .map(block => block.split("\n"))
    .map(lines => ({
      sources: lines[0].startsWith("Sources:"),
      lines: lines.map((line, i) => ({
        parts: parts(line),
        head: i === 0 && lines.length > 1 && line.length <= 40,
        bullet: line.startsWith("- "),
      })),
    }))
