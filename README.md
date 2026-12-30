<p align="center"><img src="ui/desktop/src/images/icon.svg" width="88" alt=""></p>
<h1 align="center">Brandy Agents</h1>
<p align="center">A free, open source marketing team that runs on your own computer.</p>

![Brandy gave a coffee launch to three agents. The launch email, a week of Instagram posts and a one-page PDF are done](docs/brandy-agents.jpg)

Tell Brandy what you need. Brandy splits the job, gives each part to the right agent and comes back with finished files: articles, emails, posts, pictures, PDFs, Word and Excel files and short videos.

**Use the AI plans you already pay for.** Connect your ChatGPT plan, your Claude plan, your own keys and free models on your PC, and mix them in one team.

## Get it

**Windows 10 or 11, 64-bit:** download the file ending in `windows-setup.exe` from the [latest release](../../releases/latest) and run it.

The app is new and not signed yet, so Windows shows a blue box, "Windows protected your PC". Click **More info**, then **Run anyway**. To be sure you have our file, compare its SHA-256 with the one on the release page.

If Windows blocks the app and shows no **Run anyway**, your PC has Smart App Control turned on. It blocks every app that is not signed. Please wait for our signed version instead of turning that protection off.

**Mac:** coming soon.

## Use the AI you already have

| | What you need |
| --- | --- |
| Your ChatGPT plan | Press "Continue with ChatGPT" and sign in with OpenAI |
| Your Claude plan | Claude Code. The app helps you install it, and you sign in with Anthropic |
| Your own API key | A key from OpenAI, Anthropic, Google, xAI, Mistral, DeepSeek, OpenRouter and others |
| A free model on your computer | The app picks one that fits your PC. Models in Ollama and LM Studio work too. Nothing you type goes to an AI service, but answers are slower and simpler |
| Your Gemini or Grok plan | Early. Built in, but we have not tried it with a real plan yet |

**Mix models in one team.** One model for Brandy, another for each agent, also from different companies. Brandy can lead on your ChatGPT plan while a writer works on your Claude plan and a small job runs on a free model. On the Agents page, press **Same as Brandy** on an agent and choose its model. It counts for new threads and scheduled tasks, and you can still switch any chat or thread in its message box. The ring in the message box shows how much of your ChatGPT or Claude limit is left.

![One job, two models: Brandy works on GPT-6.3-Astra in the main chat, the social agent on Claude Opus 5.6 in its thread](docs/two-models.jpg)

The app itself is free, and you can start without an account. Steps that need extra care, such as connecting a tool, adding a plugin or saving a login, ask for a free Brandy account with two-step sign-in.

## What is in it

- **Ten agents:** SEO, AI search, content, social, email, outreach, PR, reviews, ads and research. Change them or make your own.
- **One chat for each brand.** It knows the brand's voice, colors, facts and files. Agents on one job share a thread and build on each other's work. Different jobs run side by side.
- **Projects inside a brand.** Each has its own chat, files and instructions, and still knows the brand.
- **Real files.** Agents read and make PDF, Word and Excel, build web pages with a live preview, and make carousels and short videos. Files open next to the chat and are saved in a normal folder on your computer. The Library lists every file and chat.
- **Workflows.** 13 ready jobs in several steps, such as a weekly search report, or a brief that becomes an article and a week of posts.
- **Plugins.** Tools, skills and guardrails on one page. Skills are guides for jobs such as an SEO audit or a content brief. Upload a plugin, write your own or add a marketplace from GitHub. The app shows you what is inside first.
- **Attach anything.** Files, whole folders, screenshots or your voice. Give a picture and say "make it like this".
- **Memory.** Agents remember what you tell them. It stays on your computer, and you can read, change or turn it off.
- **Schedules.** Let a report or a check run every week. The app has to run for that, and it can do so in the background.
- **Reminders.** "Remind me tomorrow at 9 to check the ads." When it is time, Brandy asks if you want to go on with it now.
- **Buddy.** A helper beside your main chat. Buddy tells you when something needs your OK, helps you plan and decide, and passes jobs and files on to Brandy. It keeps short notes on how you like to work, which you can read and delete. It is off until you turn it on, and it can run on a free model on your computer.
- **A browser beside your chat.** Open websites in the side panel and stay signed in there. Agents can work in it too, in tabs of their own while you watch, and they ask before each new site.
- **Saved logins.** Save a login once and the app fills it in, only on the site it was saved for. An agent asks before it signs in with one, and the AI never sees the password.
- **A terminal beside your chat.** It opens in the folder of your brand or project. Agents don't see it unless you press "Ask about this".
- **In your terminal.** Add the `brandy` command under "Apps and extensions" in the app. Then type `brandy` in any folder to give your team a job.
- **In VS Code.** Add the extension from the same page and chat with Brandy beside your code, with the lines you selected added. Your computer needs the app for both, and it starts by itself.
- **Work in Chrome.** Agents can also work in your own Chrome. They use tabs of their own while you keep yours. The extension is not in the Chrome Web Store yet, so you add it by hand. The app shows you how.
- **More than 200 tools to connect,** plus any MCP server.
- **App lock.** Lock the app with Windows Hello, and keep logins encrypted by Windows.
- **Free marketing checks.** Page and site checks, AI readiness, dead links that AI assistants invent, wasted ad spend and more. They run on your computer.

![A website open in the browser beside the chat. The key fills in a saved login](docs/browser.jpg)

![The Agents page: Brandy leads ten agents, from the SEO Specialist to the Market Researcher](docs/agents.png)

## You stay in charge

Agents ask before they send, publish, buy or delete anything. In Settings, under Guardrails, you decide what they may do alone, what needs your OK and what is off limits. The check runs on your computer before each step, so it does not depend on the model behaving well.

There is no usage tracking. Your chats, files and keys stay on your computer. When you use an online AI service, your text goes there under your own account there. If you make a Brandy account, we keep what the account needs, such as your email address and when you signed in. You can [delete the account](https://hibrandy.com/app/account) at any time. The [privacy page](https://hibrandy.com/privacy#brandy-agents) lists every case.

![Guardrails in Settings: for each kind of step you choose Let them, Ask me or Never](docs/guardrails.png)

## Good to know

- This is a beta. Most of the tool sign-ins have not been tried with a real account yet, so please tell us when one fails.
- Models can be wrong. Read what they write before you use it, above all numbers, prices and claims.
- Searching the web works with a ChatGPT or Claude plan. With other models, the app offers a free web search that you turn on with one click, for up to 100 searches a day. The [privacy page](https://hibrandy.com/privacy#brandy-agents) says which service it is. Without it, agents can still read a page when you give them its address.
- Saved logins are encrypted with the protection of your Windows account. API keys and tool sign-ins are encrypted the same way when you quit the app. While it runs, and after a crash until the next normal quit, they are in a plain file that only your Windows account can open. Claude keeps its sign-in in its own program.

## Build it yourself

You need Node 24, pnpm 10.30.0 and Bun 1.5.0.

```bash
cd ui
pnpm install
cd desktop
pnpm run typecheck
pnpm run test:run
```

To package the app, run `bun install` in `brandy/claude-agent` and follow [brandy/scripts/README.md](brandy/scripts/README.md). It lists the programs that ship inside the app.

| Folder | What is there |
| --- | --- |
| `ui/desktop` | The app. Our own parts are in `src/brandy` and `src/components/brandy` |
| `brandy/marketing-tools` | The tools of the agents: checks, files, web, Chrome, guardrails |
| `brandy/seed` | The agents, skills and settings that a new user gets |
| `brandy/studio` | Makes documents, pictures and videos |
| `brandy/claude-agent` | Connects the app with your Claude Code |
| `brandy/chrome-extension` | The extension for Chrome |
| `brandy/legal` | Privacy note, licenses and notices |

The headings in the released app use a font that we may not pass on. This source uses Gloock in its place, so your own build looks slightly different.

## Help out

Need help, found a bug or miss something? [Write to us](mailto:hello@brandilite.com?subject=Support%20Inquiry%20for%20Brandy%20Agents) at hello@brandilite.com and say which version you use. It is in Settings, under General, at the bottom. For code, read [CONTRIBUTING.md](CONTRIBUTING.md) first.

**Share a skill.** Have a good way to do a marketing job? [Send it with a short form](../../issues/new?template=skill.yml), or look at the [skills from the community](skills/README.md). A person reads every skill before it is added. Plugins come later.

Security problems go to us in private, see [SECURITY.md](SECURITY.md).

## License

[Apache-2.0](LICENSE). `brandy/marketing-tools` and `brandy/chrome-extension` are [MIT](brandy/legal/BRANDY-LICENSE.txt).

Brandy Agents is built on [Goose](https://github.com/aaif-goose/goose) 1.64.0. The engine inside the app is the official Goose release, unchanged. The files in `ui` started as Goose's desktop app and many of them were changed. Brandy Agents is a separate product, not made or endorsed by the Goose project. [NOTICE](brandy/legal/NOTICE.txt) names everything else that is included.

Made by [Brandy](https://hibrandy.com).
