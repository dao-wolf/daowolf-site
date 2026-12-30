import { AUTHOR_NAME } from "../consts"

// The job tracker page's address and wording, in one place: to rename it (for example "My job search" at
// /job-search/), change these lines and move public/job-tracker/ to match the slug (it holds the share image). The
// page exists only when src/data/job-search.json does.
export const JOB_TRACKER_PAGE = {
  slug: "job-tracker",
  title: "Job Tracker",
  description: `${AUTHOR_NAME}'s job search in public: the numbers, the lessons and where each application stands. A new opportunity starts in January 2027.`,
}

export const BOOKING_URL = "https://calendly.com/desantis-oleg/exploratory-chat"

// public/job-tracker/og.png: 1200 by 630, no numbers, so it never goes out of date.
export const IMAGE_ALT = `Share image for the Job Tracker page on daowolf.com: the words Job Tracker and the name ${AUTHOR_NAME} on the site's dark Obsidian Seal background.`
