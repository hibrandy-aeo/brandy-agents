---
name: refresh-old-content
description: "Old articles that lose traffic or look outdated, and what to update, merge or remove."
---

# Refresh old content

1. Best input: a Search Console export that compares two periods. Without it, ask for a list of pages or run `marketing__site_crawl`.
2. Give each page one decision:
   - Update: still wanted, but outdated or thin
   - Merge: two or more pages answer the same question. Name the one to keep.
   - Redirect: no value left, but it has links or visits
   - Remove: no value, visits or links
   - Leave: works fine
3. For updates, read the page and list the exact changes: facts, missing answers, title, links.
4. Write the redirect lines for merged and redirected pages.
5. Report as a table sorted by expected gain, in a document with `marketing__make_document` when there are more than five pages. Never delete or redirect without a yes.
