---
name: build-page
description: "Building a landing page, a website or an HTML page."
---

# Build a page

Three steps: decide, write the file once, check it once.

## Decide

- Facts come from the user, the brand notes and the page the product has now. Read that page with `marketing__read_page` only when its address is known and the notes leave something open. What you can't find out, leave out: no made-up numbers, reviews, customer names or times. An example says that it is one.
- One page, one action. Order: the promise and the action, what the visitor gets, how it works, proof that exists, the questions that hold people back, the action again. Drop a part that has nothing to say.
- One idea that only fits this product: the thing itself, how it is made or used, or a shape from the logo, drawn large as inline SVG or shown as a real example. It fills a good part of the first screen and comes back further down. If the page would also fit another company, find a better idea.

## Write

One HTML file with its CSS inside, in one Write, with a title and a meta description.

- Colors and fonts from "How it looks" in the brand notes, loaded from Google Fonts. Let one color own whole sections, from edge to edge. Not white with small accents, no gradients in other colors, no beige.
- Type does the work: the headline 64 to 110 px on a computer with `clamp()`, tight lines, under 9 words. Text 18 to 20 px, lines under 65 characters.
- Every section gets a layout of its own: a large statement, steps along a line, a table, a split with a drawing, questions beside a heading. Never rows of equal cards with icons, no pills above headlines, no emoji.
- `<img src="LOGO_DATA" alt="brand name">` where the logo goes. Do not open or convert the logo.
- Works on a phone. Strong contrast on every button and color. Small motion only, and none for people who turn it off.
- Forms and buttons that lead nowhere yet go to the real page of the product. Tell the user. Never connect them to a live service.

## Check

`marketing__make_design` with only `title` and `file`. It puts the logo in, tests links, forms, labels, contrast and pictures, and shows you the page as on a computer and on a phone. Run no other program and open no file. Fix what it names and what looks unfinished, all in one go with small edits, and check again only if you changed the layout.

Answer in three sentences: what the page leads with, and what the user has to add.
