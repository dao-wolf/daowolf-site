import { describe, it, expect } from "vitest"
import * as fs from "fs"
import * as path from "path"
import * as cheerio from "cheerio"

const dist = (file: string) => path.join(process.cwd(), "dist", file)
const read = (file: string) => {
  try {
    return fs.readFileSync(dist(file), "utf-8")
  } catch (e) {
    return ""
  }
}

describe("Triple Diamond Initiative Playbook launch post (Build Verification)", () => {
  describe("Given a reader opens the launch post", () => {
    it("Then it should be served at /blog/triple-diamond-initiative-playbook/", () => {
      const $ = cheerio.load(
        read("blog/triple-diamond-initiative-playbook/index.html")
      )
      expect($("article.article h1").text()).toBe(
        "A faster pipeline just ships a bad idea faster"
      )
    })
  })

  describe("Given the post's first address was retired on 14 Oct", () => {
    it("Then /blog/triple-diamond-playbook should no longer be served", () => {
      expect(fs.existsSync(dist("blog/triple-diamond-playbook"))).toBe(false)
    })
  })

  describe("Given the homepage lists the latest posts", () => {
    it("Then it should link to the post's new address", () => {
      const $ = cheerio.load(read("index.html"))
      expect(
        $('a.post-link[href="/blog/triple-diamond-initiative-playbook/"]')
          .length
      ).toBe(1)
    })
  })
})
