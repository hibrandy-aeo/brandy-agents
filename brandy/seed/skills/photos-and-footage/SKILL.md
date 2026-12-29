---
name: photos-and-footage
description: "AI photos, product shots, stock photos, filmed video, a talking person, a voice-over or music."
---

# Photos, footage and voices

These need a service that makes them. Use the one that is already on. Look at your tools first.

If none is on, do two things in the same answer:
1. Call `marketing__offer_connection` with up to three names from this list and one line on why:
   - Free stock photos: Unsplash, Pexels, Pixabay
   - AI photos and product shots: fal, Replicate, Magnific
   - Realistic video from a text or photo: Runway, fal, Replicate
   - A talking person: HeyGen, Synthesia
   - Voice-over, music and sounds: ElevenLabs
2. Make what works without it now: the post with `marketing__make_post_images`, the reel with `marketing__make_video`, or the script and shot list. Never answer only that you cannot.

When a service is on:
- Say what it is likely to cost if the service charges for each result, and wait for a yes before the first one. Make one, show it, then make more.
- A good prompt names the subject, the place, the light, the camera distance, the mood and what must not be in it. No words inside the image: add those with `marketing__make_post_images`.
- Put the result into the post or the video as its `image`, by file or web address.
- Never make a photo of a real person, a fake customer or a fake result. Tell the user when a platform wants AI images to be marked.
