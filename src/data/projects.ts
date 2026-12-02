/**
 * The projects: one card each on /projects, and one sub-item each under
 * "Projects" in the menu. Add a project here and both pick it up, and so does
 * `pnpm screenshots`. A card's cover is src/components/covers/<slug>.astro when
 * there is one, so this file imports nothing and Node can read it.
 * The Initiative Playbook is not a project: it keeps its own menu item.
 */
export interface Project {
  slug: string
  name: string
  /** One line on what it's for */
  purpose: string
  /** The project's page */
  href: string
  /** Shown as the card's badge */
  status: "new" | "demo"
  /** What it is, shown next to the badge */
  kind?: "game" | "timed test"
  /** Its size, e.g. [[50, "questions"]], for a tool whose package doesn't
   * record it (src/data/toolFacts.ts reads it from the package otherwise) */
  size?: [number, string][]
  /** What its drawn cover shows, for its share image's alt text. Change it with the cover */
  coverAlt: string
}

export const projects: Project[] = [
  {
    slug: "system-design-quest",
    name: "System Design Quest",
    purpose: "Practise system design interviews as a game.",
    href: "/projects/system-design-quest",
    status: "new",
    kind: "game",
    coverAlt:
      "A diagram of a request going from a client through a load balancer to three APIs, a cache and a database, scoring 15 XP.",
  },
  {
    slug: "aptitude-training",
    name: "Aptitude Training",
    purpose: "Timed practice for the tests employers use in hiring.",
    href: "/projects/aptitude-training",
    status: "new",
    kind: "timed test",
    coverAlt:
      "A countdown at 12:50 of 15:00, question 8 of 50, and the verbal, maths and spatial sections.",
    // The full test, as the app sets it; its package doesn't record these
    size: [
      [50, "questions"],
      [15, "minutes"],
      [3, "sections"],
    ],
  },
]

/** A project page's share-image alt text: the name and purpose the image shows, then its cover */
export function shareImageAlt(slug: string) {
  const project = projects.find(p => p.slug === slug)
  if (!project) throw new Error(`No project "${slug}" in projects.ts`)
  return `${project.name}. ${project.purpose} ${project.coverAlt}`
}
