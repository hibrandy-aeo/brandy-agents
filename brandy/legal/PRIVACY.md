# Privacy note for Brandy Agents

Last changed on 30 December 2026.

Brandy Agents runs on your computer. Brandilite LLC, the company that makes it, does not receive your chats, files, brand notes, keys, saved logins or the sign-ins of your tools. The app has no usage tracking and no ads. A Brandy account is optional, and everything about it is under "If you have a Brandy account".

Text leaves your computer when you use something that is online: an AI service you chose, a web search, a website or a tool you connected. This note lists each case.

## What stays on your computer

- **Chats, threads, schedules, reminders, settings, brand notes and memory** are in the app's own data folder. So is what you do with a thread, such as pinning or resolving it. To see it, go to Settings, Advanced, "Open the folder".
- **Buddy**, the helping hand beside your main chat, is off until you turn it on. Its chat and its notes on what you like are in the same data folder, and you can read and delete the notes. If you run it with a model on this computer, what you write to it stays here. With an online model it goes to that service, like any other chat. Buddy looks for things that need you without any AI, and it is told to ask before it passes a job or a file on to Brandy. If Buddy runs on this computer and Brandy works online, the app itself asks you first, because the text would leave your computer.
- **Files the agents make** are in the folder "Brandy Agents" in your user folder, unless you pick another one.
- **Saved logins, the ChatGPT sign-in and the sign-in of your Brandy account** are encrypted with the protection that Windows gives each user, so only your Windows account on this computer can open them. The AI never sees a saved password. In the browser of the app, a saved login is filled in by the app itself, only on the website you saved it for. An agent has to ask you before it uses one there for the first time.
- **The browser beside your chat** keeps what websites store there, such as cookies and sign-ins, in the app's own data folder, apart from Chrome and your other browsers. Cookies are encrypted with the protection of Windows too. It keeps no list of the pages you visited. "Clear browser data" in its menu deletes it.
- **The terminal command and the VS Code extension** are on your computer only if you add them under "Apps and extensions". They talk only to the app on this computer, not to the internet. Installing the terminal command adds its folder to the search path of your Windows account. You can remove both there again.
- **Keys and the sign-ins of your tools** are encrypted the same way when you quit the app. While it runs, and after a crash until the next normal quit, they are in a plain file in the data folder that only your Windows account can open, because the engine reads them from there. So don't share that folder. Programs from Google, xAI and Anthropic keep their own sign-ins in their own way.
- **The app lock** uses Windows Hello. Windows tells the app only yes or no. Your PIN, face or fingerprint never reaches it.
- **Logs** of errors stay on your computer. We see them only if you send them to us.

## What leaves your computer, and where it goes

| When | What is sent | Who gets it |
| --- | --- | --- |
| An agent works with an online AI service | Your message, the chat so far, your instructions and brand notes, and the files, pages and screenshots the agent works with | The service you chose, for example OpenAI, Anthropic, Google, xAI or OpenRouter, under your own account or key |
| You give a job in the terminal or in VS Code | The same as in the app: your message and the text or files you add to it, see the first line | The AI service you chose, or nobody with a model on this computer |
| An agent works with a model on this computer | Nothing | Nobody |
| You connect a ChatGPT plan | You sign in on OpenAI's own page. The app registers itself there and sends a random number for this computer. It keeps the sign-in and your account's email address on your computer | OpenAI |
| You connect a Claude plan | You sign in through Claude Code, a program from Anthropic. The app downloads what is missing for that from Anthropic and npm. It never sees that sign-in | Anthropic. Claude Code follows Anthropic's own privacy settings |
| You connect a Gemini plan | You sign in with your Google account on Google's own page, through Antigravity, a program from Google. The app downloads that program from Google's servers. Antigravity keeps the sign-in in the app's data folder, and the app does not read it. The app turns off the program's usage reports | Google. It may use what you do through Antigravity to improve its products, unless you turn that off in your Google account |
| You connect a Grok plan | You sign in with your own account on xAI's page, through Grok Build, a program from xAI. The app downloads that program from npm. Grok Build keeps the sign-in in the app's data folder, and the app does not read it. The app turns off the program's usage reports | xAI, under its own terms and privacy policy |
| An agent searches the web | The search words, and if used the period and the website | OpenAI, Anthropic, Google or xAI if you use their plan. With other models: You.com, only after you turned web search on, or a search tool you connected. For You.com its [terms](https://you.com/terms) and [rules of use](https://you.com/aup) count |
| An agent opens a website | What every visit sends: the address of the page and your IP address | That website |
| You open a website in the browser beside your chat | What every visit sends: the address of the page and your IP address. What you type in the address bar that is not an address goes to Google as a search | That website, or Google |
| An agent works in that browser, or in your Chrome | What it reads there becomes part of the chat, see the first line. It works in tabs of its own and sees one of yours only when you share it. It asks before it works on a new site. The Chrome extension itself talks only to the app on this computer | The websites, and your AI service |
| You let agents control the desktop | Screenshots become part of the chat, see the first line | Your AI service |
| You connect a tool | What the agent reads and writes there | That tool |
| You speak instead of type | Your recording | The speech service you chose, or nobody with a speech model on this computer |
| You download a model | Which file you want | Hugging Face |
| You look for tools on the Plugins page or install one | Your search words, or the name of the tool | The public MCP registry, GitHub, npm or PyPI, and osv.dev, which knows harmful packages |
| You add a marketplace, open it or install a plugin from it | The name of the marketplace's public folder on GitHub. The app reads its list and downloads the plugin's files from there. A plugin can bring tools that talk to other services, and the app shows you its risky parts before you turn it on | GitHub |

## What the app fetches by itself

These requests carry nothing about you or your work. As with every request on the internet, the other side sees your IP address.

- **Updates.** Shortly after the start and every six hours the app reads a small file on its public page at GitHub that says which version is newest. GitHub sees your internet address then, as with any website. You can turn this off in Settings, Updates. Nothing is installed without you.
- **Brandy accounts.** The app asks hibrandy.com whether accounts are open.
- **The list of AI models.** The engine reads the public list at models.dev.
- **Spelling dictionaries.** On Windows and Linux the built-in browser part of the app gets its English dictionaries from a Google server. Your words are not sent. You can turn spell checking off in Settings, Voice and writing.

## What other services do with your text

Once text reaches a service you chose, that service's terms and privacy policy apply, together with the settings in your account there. Some services may use text to improve their models unless you turn that off. If you work with private client details, check those settings first, or use a model on this computer.

Agents ask before they send, publish, buy or delete something, unless you changed that under Guardrails. The agents are told not to put private details into web searches, but a model can make mistakes. Please don't rely on it alone.

## If you have a Brandy account

You can use the app without one. If you make one, you do that on hibrandy.com in your browser, and we keep:

- your email address, your first name if you sign in with Google, how and when you made the account and when you last signed in
- for the second step: the public part of your passkey, or your authenticator key in encrypted form with recovery codes that we can't read
- for each computer you signed in on: the app version, when you signed in and last used it. No computer name and no IP address
- whether you want tips and updates by email, with the date and the words you agreed to

We send tips and updates only if you say yes, and every one of those emails has a link to stop them. Your chats, files, brands and keys are not part of the account and stay on your computer. To delete the account, go to Settings, Account, or to https://hibrandy.com/app/account. That works right away, and backups follow within 30 days. The full text is at https://hibrandy.com/privacy#brandy-agents.

## If you write to us

If you report an answer, or send a problem, an idea or logs to hello@brandilite.com, we keep the message so we can answer and fix the problem. We don't sell it or use it for ads. Write to the same address to have it deleted.

## See, save or delete your data

Everything is on your computer, so you can do this yourself in Settings, My data:

- "Save a backup" puts what you made in one file.
- "Delete my data" lets you pick what goes: memory, brands, chats, keys, models and more.
- "Uninstall Brandy Agents" removes the app, with or without your data.

What you sent to another service has to be deleted there.

## Changes and contact

This note is part of the app and of its public source code, so every change can be seen. The version that came with your app is under Settings, General, "Privacy note".

Brandilite LLC, 117 S Lexington St Ste 100, Harrisonville, MO 64701-2444, United States. Email: hello@brandilite.com
