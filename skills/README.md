# Skills from the community

A skill is a short guide that an agent follows when a certain job comes up. It is one text file, `SKILL.md`. Everything in this folder was read by a person before it was added.

## Use one

1. Open the folder of the skill, then `SKILL.md`, and press **Download raw file**.
2. In the app, open **Plugins**, press **Add**, then **Upload plugin**, and choose the file.
3. Press **Look inside**. The app shows you the whole skill before you add it.

Agents do what a skill says, so read it first.

## Share yours

- **Easy:** [fill in the form](../../../issues/new?template=skill.yml). We make the file for you and name you in it.
- **With a pull request:** add `skills/<name>/SKILL.md`. Copy [subject-line-check](subject-line-check/SKILL.md) as a start, and run `node skills/check.mjs`.

A good skill:

- does one marketing job, and says in one sentence when to use it
- has 4 to 9 short steps, and one of them says what the finished result looks like
- was tried in the app on a real job
- is your own work, without private data, client names or keys

We don't add skills that:

- bring programs, scripts or commands
- send, publish, buy or delete without asking the user
- ask for passwords or keys, or send the user's data somewhere
- fake reviews, people or numbers, or send spam
- mostly advertise a product

## What happens then

A check looks at the file. Then a person reads it, tries it, and adds it or tells you what is missing. The best skills can become part of the app, with your name.

Plugins, which can bring programs, are not open for submissions yet. They need a safety check first.
