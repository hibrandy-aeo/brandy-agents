import type { Workflow, WorkflowStep } from './types';

type Draft = Omit<Workflow, 'builtIn' | 'steps'> & { steps: Omit<WorkflowStep, 'id'>[] };

const WEBSITE = { key: 'website', label: 'Your website', placeholder: 'example.com' };

const drafts: Draft[] = [
  {
    id: 'weekly-search-report',
    name: 'Weekly SEO and AI search report',
    description:
      'Checks your site for search and AI assistants, then gives you one short report with the five fixes that matter most.',
    category: 'Reports',
    suggestedCron: '0 0 9 * * MON',
    inputs: [WEBSITE],
    steps: [
      {
        title: 'Crawl the site',
        agent: 'SEO Specialist',
        task: 'Crawl {{website}} with site_crawl. Then run page_seo_check on the home page and the three most important pages you found. List every problem with the page it is on. Do not write fixes yet.',
        approve: false,
      },
      {
        title: 'Check what AI assistants can read',
        agent: 'AI Search Specialist',
        task: 'Run ai_readiness_check on {{website}}. Say which AI crawlers are blocked, whether the key facts about the business are easy to quote, and which buyer questions the site does not answer.',
        approve: false,
      },
      {
        title: 'Write the report',
        agent: '',
        task: 'Combine steps 1 and 2 into one report for {{website}}. Start with one line on the state of the site. Then give the five fixes with the biggest effect, in order. For each: the page, the problem, the ready-made fix and why it matters. End with what was not checked. If memory holds last week’s report, add what changed since then. Save one line to memory with today’s date and the top problem.',
        approve: false,
      },
    ],
  },
  {
    id: 'brief-article-posts',
    name: 'Brief to article to social posts',
    description:
      'Researches a topic, writes the brief and the article in your voice, tunes it for search and turns it into a week of posts.',
    category: 'Content',
    inputs: [
      {
        key: 'topic',
        label: 'Topic or question',
        placeholder: 'How to choose a CRM for a small agency',
      },
      {
        key: 'audience',
        label: 'Who it is for',
        placeholder: 'Agency owners with 5 to 20 people',
        optional: true,
      },
      { ...WEBSITE, optional: true },
    ],
    steps: [
      {
        title: 'Research the topic',
        agent: 'Market Researcher',
        task: 'Research "{{topic}}" for this reader: {{audience}}. Read {{website}} to learn what the brand offers and how it talks. List the questions the reader has, the facts we can support and where each fact comes from. Mark anything you could not check.',
        approve: false,
      },
      {
        title: 'Write the brief',
        agent: 'Content Writer',
        task: 'Write a content brief for "{{topic}}": the one promise of the article, the reader, the main phrase, the outline with a line per section, and the proof to use from step 1.',
        approve: true,
      },
      {
        title: 'Write the article',
        agent: 'Content Writer',
        task: 'Write the full article from the approved brief, in the brand’s voice. Open with the answer. Use short sections with clear headings. Use only the facts from step 1. Make it with make_document in the format "both". Do not paste it in the chat.',
        approve: true,
      },
      {
        title: 'Tune it for search',
        agent: 'SEO Specialist',
        task: 'For the article from step 3, write the page title, the meta description, the web address ending, three internal links to add from {{website}} and a short question-and-answer block that AI assistants can quote.',
        approve: false,
      },
      {
        title: 'Turn it into posts',
        agent: 'Social and Engagement',
        task: 'Turn the article into five posts for X and five for LinkedIn, one idea per post. Check each one with the check post tool. These are drafts for the user to post. Do not post anything.',
        approve: false,
      },
    ],
  },
  {
    id: 'ai-visibility-sprint',
    name: 'Get found by AI assistants',
    description:
      'Finds the questions buyers ask AI about your category, checks which ones your site answers and writes the missing answers.',
    category: 'Search',
    inputs: [
      WEBSITE,
      {
        key: 'category',
        label: 'What you sell',
        placeholder: 'Project management software for architects',
      },
    ],
    steps: [
      {
        title: 'Check AI readiness',
        agent: 'AI Search Specialist',
        task: 'Run ai_readiness_check on {{website}}. Report what blocks AI assistants from reading and quoting the site.',
        approve: false,
      },
      {
        title: 'Map buyer questions',
        agent: 'AI Search Specialist',
        task: 'List 15 questions a buyer would ask an AI assistant when choosing {{category}}. For each, say which page of {{website}} answers it, or that none does. Mark the five gaps that matter most.',
        approve: true,
      },
      {
        title: 'Write the missing answers',
        agent: 'Content Writer',
        task: 'For the five gaps from step 2, write an answer block for each: the question as a heading, a two sentence answer that stands alone, then the detail. Use only facts from {{website}} or from the user. Say which page each block belongs on.',
        approve: true,
      },
      {
        title: 'Prepare the technical fixes',
        agent: 'SEO Specialist',
        task: 'Prepare the technical fixes from step 1 ready to paste: robots rules, the llms.txt file, schema blocks for the organization and the questions, and the internal links to add.',
        approve: false,
      },
      {
        title: 'Make the 14 day plan',
        agent: '',
        task: 'Put everything into a 14 day plan: what to publish on which day, in order of effect. Make it with make_document, with the answer blocks and fixes from the steps above.',
        approve: false,
      },
    ],
  },
  {
    id: 'refresh-old-content',
    name: 'Refresh old content',
    description:
      'Finds pages that lost their pull, decides what to update, merge or redirect, and rewrites the ones worth saving.',
    category: 'Search',
    inputs: [
      WEBSITE,
      {
        key: 'export',
        label: 'Search Console export (file path)',
        placeholder: 'C:\\Users\\you\\Downloads\\Pages.csv',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Find the pages',
        agent: 'SEO Specialist',
        task: 'Find the pages of {{website}} that deserve a refresh. If a Search Console export is given ({{export}}), use search_console_opportunities on it. Otherwise crawl the site and judge by age, thin content and overlap. Give a table: page, problem, and one of update, merge or redirect.',
        approve: true,
      },
      {
        title: 'Rewrite the top three',
        agent: 'Content Writer',
        task: 'For the top three pages marked update, read each page and rewrite the weak parts: the opening, outdated claims and thin sections. Show old and new text side by side.',
        approve: true,
      },
      {
        title: 'Add answers AI can quote',
        agent: 'AI Search Specialist',
        task: 'For the same three pages, add a short question-and-answer block and the schema for it.',
        approve: false,
      },
      {
        title: 'Prepare redirects and links',
        agent: 'SEO Specialist',
        task: 'Write the redirect lines for every page marked merge or redirect, and the internal links to change. End with a checklist the user can follow in order.',
        approve: false,
      },
    ],
  },
  {
    id: 'landing-page-fix',
    name: 'Fix a landing page',
    description:
      'Reviews one page for message, search and ad match, then rewrites the weak parts and ranks the changes by effect.',
    category: 'Content',
    inputs: [
      { key: 'page', label: 'Page address', placeholder: 'example.com/pricing' },
      { key: 'goal', label: 'What the page should make people do', placeholder: 'Book a demo' },
      { key: 'ad', label: 'Ad text that sends people here', long: true, optional: true },
    ],
    steps: [
      {
        title: 'Review the message',
        agent: 'Content Writer',
        task: 'Read {{page}}. The goal of the page is: {{goal}}. Judge the headline, the first screen, the proof, the objections and the call to action. Quote the exact weak lines.',
        approve: false,
      },
      {
        title: 'Check search basics',
        agent: 'SEO Specialist',
        task: 'Run page_seo_check on {{page}} and list what holds it back.',
        approve: false,
      },
      {
        title: 'Check the ad promise',
        agent: 'Ads Manager',
        task: 'Ad text: {{ad}}. If ad text is given, check that the page keeps the promise of the ad in its first screen and say where it breaks. If none is given, write three Google search ads that fit the page and the limits.',
        approve: false,
      },
      {
        title: 'Rewrite the weak parts',
        agent: 'Content Writer',
        task: 'Rewrite the headline, the first screen, the proof section and the call to action. Give two versions of the headline. Keep every claim true to what the page already says.',
        approve: true,
      },
      {
        title: 'Rank the changes',
        agent: '',
        task: 'List every change from the steps above in order of likely effect on "{{goal}}", with the ready-made text or code for each.',
        approve: false,
      },
    ],
  },
  {
    id: 'social-week',
    name: 'A week of social posts',
    description:
      'Plans a week for X and LinkedIn from your news or an article, writes every post and checks each one against the limits.',
    category: 'Social and email',
    suggestedCron: '0 0 9 * * FRI',
    inputs: [
      {
        key: 'source',
        label: 'What the week is about',
        long: true,
        placeholder: 'A link, a file path or a few lines of news',
      },
      {
        key: 'audience',
        label: 'Who you want to reach',
        placeholder: 'Marketing leads at software companies',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Pick the angles',
        agent: 'Social and Engagement',
        task: 'Source: {{source}}. Reader: {{audience}}. Read the source. Pick seven angles, one per day, each a different kind of post: a lesson, a number, a story, a how-to, an opinion, a question and a behind-the-scenes note.',
        approve: true,
      },
      {
        title: 'Write the posts',
        agent: 'Social and Engagement',
        task: 'Write each post for X and for LinkedIn. Give three openings for the two strongest. Check every post with the check post tool. No links in the post body: put the link in a first reply.',
        approve: false,
      },
      {
        title: 'Make the calendar',
        agent: '',
        task: 'Put the posts in the chat, day by day from tomorrow, each with its platform, a suggested time and its first reply, ready to copy. Make the same calendar with make_document, format excel. Then make the images of the strongest post with make_post_images. These are drafts for the user to post.',
        approve: false,
      },
    ],
  },
  {
    id: 'newsletter-issue',
    name: 'Newsletter issue',
    description:
      'Gathers your news, writes the issue, gives you subject lines with preview text and teaser posts to promote it.',
    category: 'Social and email',
    inputs: [
      {
        key: 'news',
        label: 'What goes in this issue',
        long: true,
        placeholder: 'Links, file paths or notes',
      },
      {
        key: 'audience',
        label: 'Who reads it',
        placeholder: 'Customers and trial users',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Gather the material',
        agent: 'Market Researcher',
        task: 'Material: {{news}}. Open every link and file named. Pull out the points worth a reader’s time and note where each came from.',
        approve: false,
      },
      {
        title: 'Write the issue',
        agent: 'Email Marketer',
        task: 'Write the newsletter for {{audience}}: one main story, two short items and one clear call to action. Plain text style, short paragraphs.',
        approve: true,
      },
      {
        title: 'Write subject lines',
        agent: 'Email Marketer',
        task: 'Give five subject lines with preview text for the issue. Say which one you would send and why.',
        approve: false,
      },
      {
        title: 'Write teaser posts',
        agent: 'Social and Engagement',
        task: 'Write two teaser posts for X and two for LinkedIn that make people want the issue. Check them with the check post tool.',
        approve: false,
      },
    ],
  },
  {
    id: 'launch-campaign',
    name: 'Launch campaign',
    description:
      'Plans a 30 day launch and has each agent prepare its part: page copy, emails, posts, the press pitch and ads.',
    category: 'Content',
    inputs: [
      {
        key: 'launch',
        label: 'What you are launching',
        long: true,
        placeholder: 'A new plan for agencies with client reports',
      },
      { key: 'date', label: 'Launch date', placeholder: '15 March' },
      { ...WEBSITE, optional: true },
    ],
    steps: [
      {
        title: 'Find the message',
        agent: 'Market Researcher',
        task: 'We are launching: {{launch}}. Read {{website}}. Say who it is for, the problem it solves in the buyer’s words, the one message of the launch and the three proofs behind it.',
        approve: true,
      },
      {
        title: 'Plan the 30 days',
        agent: '',
        task: 'Plan the launch around {{date}}: two weeks before, launch week and two weeks after. One table with the day, the channel, the piece and the agent who makes it.',
        approve: true,
      },
      {
        title: 'Write the page and the announcement',
        agent: 'Content Writer',
        task: 'Write the launch page copy and the announcement article from the approved message.',
        approve: false,
      },
      {
        title: 'Write the emails',
        agent: 'Email Marketer',
        task: 'Write three emails: the teaser, the launch day email and the follow-up for people who did not open. Subject line and preview text for each.',
        approve: false,
      },
      {
        title: 'Write the launch week posts',
        agent: 'Social and Engagement',
        task: 'Write the launch week posts for X and LinkedIn, checked with the check post tool. Drafts only.',
        approve: false,
      },
      {
        title: 'Write the press pitch',
        agent: 'PR Agent',
        task: 'Write a short pitch to a journalist and a press release for the launch. Use only facts given in this chat.',
        approve: false,
      },
      {
        title: 'Prepare ads and tracking',
        agent: 'Ads Manager',
        task: 'Write Google search ads for the launch page that fit the limits, and make tracking links for every channel in the plan with campaign_links.',
        approve: false,
      },
      {
        title: 'Final checklist',
        agent: '',
        task: 'Check every piece against the approved message. List what is ready, what needs the user’s decision and the launch day checklist in order. Put all pieces in one document with make_document.',
        approve: false,
      },
    ],
  },
  {
    id: 'outreach-batch',
    name: 'Outreach batch',
    description:
      'Picks the right companies, finds one true reason to write to each and drafts the email with two follow-ups.',
    category: 'Outreach and PR',
    inputs: [
      { key: 'offer', label: 'What you sell', placeholder: 'SEO audits for online shops' },
      {
        key: 'customer',
        label: 'Your ideal customer',
        placeholder: 'Shopify stores with 10 to 50 staff in the US',
      },
      {
        key: 'companies',
        label: 'Companies to contact',
        long: true,
        placeholder: 'One website per line. Leave empty to describe who to look for.',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Choose the companies',
        agent: 'Outreach Rep',
        task: 'We sell: {{offer}}. Ideal customer: {{customer}}. Companies given: {{companies}}. If companies are given, check each against the ideal customer and keep the ones that fit. If none are given, say exactly who to look for and where, and ask the user for a list. Never invent companies.',
        approve: true,
      },
      {
        title: 'Find one true reason each',
        agent: 'Outreach Rep',
        task: 'For each company kept, read its site and find one true and specific reason to write, with the page it came from. Use find_public_contacts for a public contact. Skip a company if you find no honest reason.',
        approve: false,
      },
      {
        title: 'Write the emails',
        agent: 'Outreach Rep',
        task: 'Write one short first email and two follow-ups for each company. Real sender, true subject, the reason from step 2 in the first line, one clear ask and an easy way to opt out.',
        approve: false,
      },
      {
        title: 'Check the batch',
        agent: '',
        task: 'Check every email: no invented facts, under 120 words, no hype. Fix what fails. Save the batch as a CSV file in the working folder with company, contact, subject, email and follow-ups. These are drafts. Do not send anything.',
        approve: false,
      },
    ],
  },
  {
    id: 'pr-pitch-round',
    name: 'Press pitch round',
    description:
      'Finds the news angle in your story, writes the press release and tailors a pitch for each kind of outlet.',
    category: 'Outreach and PR',
    inputs: [
      {
        key: 'story',
        label: 'Your news or story',
        long: true,
        placeholder: 'What happened, the numbers, who is involved',
      },
      {
        key: 'outlets',
        label: 'Outlets or writers to pitch',
        long: true,
        placeholder: 'One per line',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Find the angles',
        agent: 'PR Agent',
        task: 'Story: {{story}}. Find three news angles. For each: the headline a journalist would write, why it matters now and who would cover it.',
        approve: true,
      },
      {
        title: 'Write the press release',
        agent: 'PR Agent',
        task: 'Write the press release for the approved angle. Use only facts from the story. Mark every place where a quote or number from the user is still needed.',
        approve: false,
      },
      {
        title: 'Write the pitches',
        agent: 'PR Agent',
        task: 'Outlets: {{outlets}}. Write a pitch of under 120 words for each outlet given, or for three kinds of outlet if none are given. Read each outlet first where you can, and tie the pitch to what it covers.',
        approve: false,
      },
      {
        title: 'Check the facts',
        agent: '',
        task: 'Check the release and every pitch against the story. List any claim that the story does not support. Add one polite follow-up line for each pitch. Drafts only.',
        approve: false,
      },
    ],
  },
  {
    id: 'review-replies',
    name: 'Answer reviews',
    description:
      'Sorts your reviews, drafts a reply to each and tells you what customers keep praising and complaining about.',
    category: 'Research',
    inputs: [
      {
        key: 'reviews',
        label: 'Reviews',
        long: true,
        placeholder: 'Paste them here, or give a file path or page address',
      },
    ],
    steps: [
      {
        title: 'Sort the reviews',
        agent: 'Review Manager',
        task: 'Reviews: {{reviews}}. Read them all. Sort them into happy, mixed and unhappy, and list the three things people praise most and the three they complain about most, with a count for each.',
        approve: false,
      },
      {
        title: 'Draft the replies',
        agent: 'Review Manager',
        task: 'Draft a reply to each review: personal, short, no template feel. For unhappy ones, own what went wrong, say what happens next and offer a direct contact. Never offer anything in exchange for changing a review.',
        approve: true,
      },
      {
        title: 'Turn patterns into fixes',
        agent: '',
        task: 'From the patterns in step 1, give three changes to the product, the page or the service that would prevent the complaints, and an honest message asking happy customers for a review. Drafts only. Do not post any reply.',
        approve: false,
      },
    ],
  },
  {
    id: 'competitor-watch',
    name: 'Competitor watch',
    description:
      'Records what each competitor offers and charges now, compares it with last time and tells you what to do about it.',
    category: 'Research',
    suggestedCron: '0 0 9 * * MON',
    inputs: [
      { key: 'competitors', label: 'Competitor websites', long: true, placeholder: 'One per line' },
      { ...WEBSITE, optional: true },
    ],
    steps: [
      {
        title: 'Record each competitor',
        agent: 'Market Researcher',
        task: 'Competitors: {{competitors}}. For each one, read the home page and the pricing page. Record the headline, who it is for, the plans and prices, the main claims and anything new. Give the page each fact came from.',
        approve: false,
      },
      {
        title: 'Find what changed',
        agent: 'Market Researcher',
        task: 'Read competitor-log.md in the working folder, if it is there. It holds the last record of each competitor. List what changed since then. If there is no earlier record, say so. Then add today’s record to that file: the date and one short line per competitor.',
        approve: false,
      },
      {
        title: 'Decide what to do',
        agent: '',
        task: 'Compare the competitors with {{website}}. Give three moves that answer what you found: the move, why, and the first step. Keep it to one screen.',
        approve: false,
      },
    ],
  },
  {
    id: 'monthly-report',
    name: 'Monthly marketing report',
    description:
      'Pulls together search, AI visibility and your own numbers into a one page report with the plan for next month.',
    category: 'Reports',
    suggestedCron: '0 0 9 1 * *',
    inputs: [
      WEBSITE,
      {
        key: 'numbers',
        label: 'Your numbers (file paths)',
        long: true,
        placeholder: 'Search Console, ads or analytics exports, one path per line',
        optional: true,
      },
      {
        key: 'goal',
        label: 'This month’s goal',
        placeholder: 'More demo bookings from search',
        optional: true,
      },
    ],
    steps: [
      {
        title: 'Check search',
        agent: 'SEO Specialist',
        task: 'Check {{website}} with site_crawl. If files are given ({{numbers}}), read each one and use search_console_opportunities on Search Console exports. Report what improved, what got worse and the quick wins.',
        approve: false,
      },
      {
        title: 'Check AI visibility',
        agent: 'AI Search Specialist',
        task: 'Run ai_readiness_check on {{website}} and say what changed for AI assistants.',
        approve: false,
      },
      {
        title: 'Check ad spend',
        agent: 'Ads Manager',
        task: 'If any file in ({{numbers}}) is an ads export, run ads_waste_check on it and report the wasted spend. If there is none, say so in one line and stop.',
        approve: false,
      },
      {
        title: 'Write the report',
        agent: '',
        task: 'Write the monthly report against this goal: {{goal}}. One page: the headline result, what worked, what did not, the numbers that back it and the plan for next month with five actions. Use only numbers from the files and checks above. Make it with make_document.',
        approve: false,
      },
    ],
  },
];

export const BUILT_IN_WORKFLOWS: Workflow[] = drafts.map((draft) => ({
  ...draft,
  builtIn: true,
  steps: draft.steps.map((step, index) => ({ ...step, id: `${draft.id}-${index + 1}` })),
}));
