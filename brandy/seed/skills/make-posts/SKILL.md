---
name: make-posts
description: "Images for social media: a carousel, a static post, a quote card, a story, a thumbnail, one post in several sizes, or a design like a picture the user gives."
---

# Posts and carousels

1. One idea per post. Find the sharpest line first: a number, a mistake, a promise or a question the reader has.
2. Write the slides:
   - Slide 1, the hook: under 10 words. No "Here are", no brand name.
   - 4 to 8 slides, one point each: a title under 8 words and one or two short lines.
   - Vary them. "3 of 10" as a title makes a number slide. "- " lines make a list, "Before: ..." and "After: ..." a comparison, "Name: 40" lines a chart, a line in quotation marks a quote.
   - Last slide: one thing to do, with the web address or handle on the last line.
   - Several posts instead of one carousel, such as three posts for three days: one call with `separate: true`, one slide per post.
3. Use real numbers and real quotes only.
4. Call `marketing__make_post_images` with sizes: `instagram` (also Facebook, Threads and LinkedIn feeds), `story`, `square`, `x`, `linkedin` (adds the PDF that LinkedIn shows as a carousel), `pinterest`, `youtube_thumbnail`, `link_preview`. Take the sizes of the platforms the user named.
5. Colors: the brand's look is used by itself. When the tool says that the brand has none, give `color` and `accent` that fit it.
6. To change a post, or when the tool says that a slide has too much text, call it again with the same title. It replaces the old one. Do not work on the files with commands.
7. In the chat: the caption for each platform, ready to copy. Check only what is near a limit, such as X at 280 characters, with `marketing__check_post`, all texts in one call. Do not describe the images.

A post with a drawing beats one with words alone. Write all drawings as .svg files in one go, with the day in each name (`jan-05-box.svg`) so that no older drawing is replaced, and give each as `image`: `viewBox="0 0 1080 1350"`, first a `<rect>` over all of it in one of the brand's colors, no text. The drawing fills the whole post, and the words stand on its empty top: nothing above y=600.
- One thing a stranger names in a second, in its everyday shape: a key looks like a key first. Best with one twist that says the message: a key whose teeth are the houses of a street, a light bulb that is a flower pot. If the twist bends the thing until it looks like something else, drop the twist and draw the thing itself, well, before a big circle or on a strip of ground. Start from what this post says. Not a row of objects, and each post another thing.
- What a drawing says must be true: a clock, a calendar or a count shows the very number in the words.
- One big thing, 700 to 1000 wide, in the middle of the space below the words or standing on the bottom edge. At most two small things that belong to it.
- Clean geometry: 8 to 20 solid shapes from circles, rectangles and simple paths, whole numbers, one line weight, round ends, parts that overlap a little so that no gap or loose corner shows. Give the thing its two or three telling details, such as a lid, a rim, a label, a handle with a hole, and liquids and cut fruit their real inside. Cut shapes with <clipPath>, not by hand. A label carries the brand's sign or a simple figure, never empty bars. Only the brand's colors, black and white. What stands on a dark ground is light, and the other way round.
- No people with arms and hands: they come out broken. A face that looks over an edge works.
Several posts: another background color for each, and no `style`. Each says in its small text what it is about and what to do next, so it works alone: the name, the date or the offer, and how to get it.
Photos: use files the user has, or a web address from a photo tool that is on. If the post needs a photo and there is none, load the photos-and-footage skill.
For a layout these slides cannot do, such as a flyer, an infographic, a chart or an ad with its own design, use `marketing__make_design`. It gets the brand's logo from you: `<img src="logo">`, or `<image href="LOGO_DATA">` in an .svg file.

With a reference picture ("make it like this"):
1. Look at it. Note the format, grid, margins, type sizes, line weights, colors, background and where logo and handle sit.
2. Build it new with `marketing__make_design` at the size of the reference, not with the slide templates. Pictures go in by their address on this computer, `<img src="C:/folder/picture.png">`. No commands and no copies of the file. Draw diagrams and icons as inline SVG.
3. New topic, new diagrams and new words. Take the look, not the content. From someone else's post, take the structure only, never their logo, name or drawings.
4. The result comes back as a picture. Compare it with the reference once. Fix what is off: text that overlaps or is cut, uneven spacing, wrong colors, a part of the page that is empty where the reference is full, a list where the reference has a drawing. Small print only when it is true.
5. Drawn people or photos: you can change and add to a drawing the user owns, but not draw a new person in that style. Say so in one line and offer an image service with `marketing__offer_connection`.
6. A chart with dots on two axes: never place dots or their names yourself. Put this in the page, and the tool draws it with every dot at its number and the names apart:
   ```
   <dots width="1600" height="950" x="0-100" y="0-100" left="Low effort" right="High effort" top="Often" bottom="Rarely" corners="top left | top right | bottom left | bottom right">
   Reddit | 50 | 75 | 30 of 40 answers | #ff7a1a
   </dots>
   ```
   One line per dot: name, left to right, bottom to top, small text, color. "30 of 40" is 75. Write the title and a small line under it that says where the numbers are from and what is an opinion.
