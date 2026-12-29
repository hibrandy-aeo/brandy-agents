---
name: brand-setup
description: "Only when the user asks to set up, learn or update the brand: reads the site and saves a brand profile."
---

# Brand setup

1. Ask for the website address. If there is none, ask for two sentences on what they sell and to whom.
2. Use `marketing__read_page` on the home page, then up to four more: about, product or services, pricing, one article.
3. Write a brand profile on one screen:
   - What they sell, in one plain sentence
   - Who buys it and what problem brings them
   - Why people choose them, with proof found on the site
   - Main competitors, only if the user or the site names them
   - Voice: three traits, with one real sentence from the site as an example
   - Words to use and words to avoid
   - Main goal for the next 90 days (ask the user)
4. Show it and ask what is wrong or missing.
5. Run `marketing__brand_look` with the website, so that documents, posts and videos get the brand's colors and logo. Say what it found and ask if it looks right.
6. Save the confirmed profile as `brand-profile.md` in the working folder. Save the two or three facts that matter in every job, such as the voice and words to avoid, with `memory__remember`, one short sentence each.
