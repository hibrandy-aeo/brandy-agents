---
name: ai-search-audit
description: "AEO, GEO, AI visibility: getting mentioned by ChatGPT, Gemini, Perplexity, Claude or AI Overviews, or whether AI can read a site."
---

# AI search audit

Steps 1 and 2 need the address of the site from the user or the brand notes. If there is none, start at step 3, never guess one, and ask for it at the end.

1. Run `marketing__ai_readiness_check` on the site.
2. Read the home page and the main product page with `marketing__read_page`. Ask: could a stranger say what this is, for whom, and what it costs after the first screen of text?
3. Write 12 questions a buyer would ask an assistant: 4 about the problem, 4 about the category, 2 that compare, 2 about the brand.
4. For each question, name the page that should answer it, or mark it as a gap.
5. Rewrite the three weakest answers: heading as the question, a direct answer in 40 to 60 words, then proof.
6. Make the report or plan with `marketing__make_document`: readiness score and blocks, the question table, the three rewrites, next steps in order as "- [ ]" tasks with an owner and a week.
7. In the chat, two to four sentences: the score, the biggest gap and the first step.

To test real answers, the user can ask each assistant the same question at least three times in a fresh chat and paste the results. Report how often the brand appears. One answer proves nothing.
