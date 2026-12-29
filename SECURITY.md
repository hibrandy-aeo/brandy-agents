# Security

## Report a problem

Please don't open a public issue for a security problem. Use **Security, Report a vulnerability** on this page, or write to hello@brandilite.com.

Tell us which version you use, what happens and how to repeat it. We answer as soon as we can and tell you when it is fixed. If you want, we name you in the release notes.

Only the newest version gets fixes.

## What we want to hear about

- A way around the guardrails: something is sent, published, bought, deleted or run without the OK it needs.
- A page, file or message that makes an agent do something the user did not ask for.
- An agent that can read keys or sign-ins, or change its own rules.
- A saved login that an agent can read, or that is filled in on a site it was not saved for.
- One brand or chat that can see the browser tabs of another.
- An update or add-on that is installed without its check.

## What you should know

Agents read pages, files and messages that other people wrote, and such text can try to give them orders. The app checks each step on your computer and closes the files with your rules, keys and sign-ins. That lowers the risk but can't remove it. Look at what you are asked to allow, and connect only tools you trust.

Saved logins and the sign-ins to ChatGPT and Brandy are encrypted with the protection of your Windows account. API keys and tool sign-ins are encrypted the same way when you quit the app. While it runs, the engine needs them readable, in a file that only your Windows account can open. After a crash that file stays readable until the next normal quit. So a program that runs under your account can read them. Services with their own program, such as Claude Code, keep their sign-in themselves.
