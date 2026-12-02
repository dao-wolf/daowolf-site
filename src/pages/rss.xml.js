import rss from "@astrojs/rss"
import { getCollection } from "astro:content"
import { AUTHOR_NAME } from "../consts"

export async function GET(context) {
  // Newest first; getCollection() doesn't guarantee an order.
  const blog = (await getCollection("blog")).sort(
    (a, b) => b.data.date.valueOf() - a.data.date.valueOf()
  )
  return rss({
    title: "DAO Wolf Den",
    description: `A personal website by ${AUTHOR_NAME} containing blog posts about engineering, leadership and things in general.`,
    site: context.site,
    items: blog.map(post => ({
      title: post.data.title,
      pubDate: post.data.date,
      description: post.data.description,
      // Compute RSS link from post slug
      // This example assumes all posts are rendered as `/blog/[slug]` routes
      link: `/blog/${post.id}/`,
    })),
    customData: `<language>en-us</language>`,
  })
}
