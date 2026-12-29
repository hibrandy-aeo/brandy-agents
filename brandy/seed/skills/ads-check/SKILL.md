---
name: ads-check
description: "Google Ads or Meta Ads exports, ads that do not work, wasted ad spend."
---

# Ads check

1. Export: Google Ads search terms report or Meta Ads report, last 30 to 90 days, as CSV.
2. Ask for the target cost per lead or sale. Without it, use the account average and say so.
3. Run `marketing__ads_waste_check` on the file, before you read it. It cleans the rows, adds up every campaign and says what it changed: take the numbers from there and tell the user about the changes. For an Excel file with all rows, use the `data:` line it gives you.
4. Read the landing page. Does the first screen repeat the promise of the ad?
5. Report:
   - Is tracking believable? Zero conversions everywhere means check tracking before anything else.
   - Stop now: terms or ads over the target cost with no result, and what they cost
   - Protect: the winners
   - Where the money goes next: ads on the brand's own name catch people who were already looking for it, so they can take little more money and say nothing about new demand. Move money to what wins new customers, in steps of 20 to 30%, and say what the totals look like without the brand ads
   - Next month's budget, when they ask for one: a table with every campaign. Everything under "Stop now" gets 0, winners are not cut, and the rows add up to the total
   - Test next: one message, one audience or one page change, with a budget and an end date
6. Give negative keywords as a list to paste, with match type. For a report to share, use `marketing__make_document`, with `pages` when they ask for one page.

Change nothing in the account without a clear yes for each change.
