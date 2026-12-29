---
name: make-reels
description: "A reel, a TikTok, a Short, a video ad, a story video or an animated post."
---

# Reels and short videos

`marketing__make_video` animates words, numbers, charts and pictures. It films nothing. For people, places or products in motion, load the photos-and-footage skill.

1. One message. What should someone remember afterwards?
2. Length: what the user asked for, as `seconds`. Otherwise leave it out. Scenes: 3 or 4 for 10 seconds, 5 to 8 for 20 to 30 seconds:
   - Scene 1, the hook: under 8 words that name the viewer's problem or a surprising fact
   - Then one short idea per scene, under 15 words. Change the kind: a number, a list, a comparison, a picture
   - A picture with an empty title fills the screen. Use one to open or to show a product, never as the last scene
   - Last scene: one thing to do, with the handle or address
3. Every scene must work without sound.
4. Size: `story` for Reels, TikTok, Shorts and stories, `instagram` or `square` for the feed, `x` for wide video.
5. Music only from a file the user may use. Otherwise say that a song from the app's own library works best, because it also helps reach.
6. Colors: the brand's look is used by itself. When the tool says that the brand has none, give `color` and `accent` that fit it.
7. To change it, call the tool again with the same title. It replaces the old one. Length and size are right as the tool reports them, so do not check or cut the file with commands.
8. In the chat: the caption with its first line as a hook, ready to copy.

An own design instead of the template ("own design", "no template", a chat, a phone, an app or a search shown on screen): use `marketing__make_design` with `format` mp4, `width` and `height` (1920 x 1080 for X, 1080 x 1920 for reels) and `seconds`.
- One `<section class="page">`. The scenes lie on top of each other and take turns with CSS animations: `animation: scene 10s both`, with keyframes in percent of the whole length. No scripts.
- Build what the words talk about. "Someone asks ChatGPT" is a chat window: the question appears letter by letter (`steps()`), three dots, then the answer line by line. Show it large, over at least two thirds of the picture.
- Text at least 44 px high on a 1920 wide picture. `var(--color)`, `var(--accent)` and the logo are the brand's.
- Real or neutral names. Never "Competitor A".
- The last scene stays for two seconds.

If the user will film it themselves, give a shot list instead: scene, what is seen, what is said, seconds.
