// Pages that are built and served but left out of the sitemap (the `filter` of the sitemap integration in
// astro.config.mjs). Each is a full address, as the sitemap lists it.

// @ts-check

/** Pages that stay out of the sitemap. */
export const UNLISTED = ["https://daowolf.com/initiative-playbook/v2/"]

/**
 * @param {string} page a page's full address
 * @returns {boolean} whether the sitemap lists it
 */
export const isListed = page => !UNLISTED.includes(page)
