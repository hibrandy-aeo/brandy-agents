---
name: seo-audit
description: "An SEO audit, no traffic from Google, or what to fix on a website first."
---

# SEO audit

1. Run `marketing__site_crawl` on the site. Start with 50 pages. If you do not know the address, ask for it. Never guess one.
2. Run `marketing__page_seo_check` on the home page and the two or three pages that make money.
3. If the user has a Search Console export, run `marketing__search_console_opportunities` on it.
4. Sort the findings:
   - Blocks: pages that cannot be crawled or indexed, broken main pages, wrong canonicals
   - Losses: weak titles on pages with impressions, pages that compete with each other, broken internal links
   - Gains: thin pages with demand, missing internal links, missing schema
5. Make the report with `marketing__make_document`: one line on the overall state, then at most ten actions in a table with page, problem, ready-made fix, effort and why.
6. In the chat: the state in one line, the top two actions, and an offer to prepare the first fix now.

Do not list small issues to look thorough. If the site is fine, say so.
