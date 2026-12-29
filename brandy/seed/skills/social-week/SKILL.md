---
name: social-week
description: "A content calendar, a week of posts, or one idea or article turned into posts for several platforms."
---

# A week of posts

1. Take the platforms and the number of posts from the user. Not said: one post per platform on five weekdays, starting tomorrow. Never plan a post for a time that has passed. Point out public holidays in that week.
2. Raw material: the brand notes, articles, customer questions, product news, opinions, numbers. With little material, write the posts from what is there and ask for one story or number at the end.
3. Mix: about half useful, a quarter proof or stories, a quarter opinion or conversation. At most one direct promotion in ten.
4. Write every post for its platform. Do not copy one text everywhere, and do not bring the same idea on two platforms on the same day. The first line is the hook and works alone. Write like a person, not like an ad.
5. No link in the post on X and LinkedIn: give the first reply with it, to the exact page and not the homepage. `marketing__read_page` on the homepage lists the pages. Open the page of each product post first, and say about it only what it says.
6. Every number, speed, finding and "we saw" comes from the brand notes, a page you opened or the user. Otherwise make it a question or leave it out. "We track thousands of answers", "takes seconds" and "most sites get this wrong" are such claims too.
7. Posts for the chat: run `marketing__check_post` on all of them in one go. Posts for a sheet: do not, because `marketing__make_document` checks their length itself. Write each text once.
8. Put the posts in the chat, day by day, each with platform, time and first reply, ready to copy. Only when they ask for a file, a calendar or a sheet, make it with `marketing__make_document`: format `excel`, one row per post, the date as 2027-01-31 and the full text in the last column.
9. Make the images for the first visual post right away with `marketing__make_post_images`, so the user sees the style. Offer the rest in one line. For a reel, use `marketing__make_video`.
10. End with one line: which post is likely to do best and why, and what you still need. The user posts or schedules them.
