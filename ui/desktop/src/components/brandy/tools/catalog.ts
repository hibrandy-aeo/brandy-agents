/**
 * Tools that can be connected with a few clicks. Every address was checked to answer as an
 * MCP server or web API of the company named, and no address is a guess. Names belong to
 * their owners, who run these services under their own terms.
 */
export interface Tool {
  name: string;
  words: string;
  group: string;
  /** `mcp`: made for AI apps. `api`: a web API that our own helper talks to. */
  kind: 'mcp' | 'api';
  /** `{site}` stands for the address of the user's own store, site or account. */
  url: string;
  access: 'open' | 'account' | 'key';
  site?: { label: string; placeholder: string };
  key?: {
    label: string;
    /** Where the user finds it. */
    find: string;
    link?: string;
    placeholder?: string;
    /** How the key is sent when the service wants more than the key itself. */
    shape?: string;
  };
  /** Turns away the client that the engine brings along, but lets this app register itself. */
  registers?: true;
  /** Lets no unknown app in, so agents reach it through this other tool. */
  through?: string;
  /** `header Name: value {key}`, `header Name: Basic {key64}` or `query name={key}`. */
  auth?: string;
  docs?: string;
}

const account = (group: string, tools: [name: string, url: string, words: string][]): Tool[] =>
  tools.map(([name, url, words]) => ({
    name,
    url,
    words,
    group,
    kind: 'mcp',
    access: 'account',
  }));

/** A list of its own, because these need one more step while connecting. */
const registering = (group: string, tools: [name: string, url: string, words: string][]): Tool[] =>
  account(group, tools).map((tool) => ({ ...tool, registers: true }));

const throughZapier = (group: string, tools: [name: string, words: string][]): Tool[] =>
  account(
    group,
    tools.map(([name, words]) => [name, ZAPIER, words])
  ).map((tool) => ({ ...tool, through: 'Zapier' }));

const open = (group: string, tools: [name: string, url: string, words: string][]): Tool[] =>
  account(group, tools).map((tool) => ({ ...tool, access: 'open' }));

type Api = Omit<Tool, 'kind' | 'access'>;
const api = (tools: Api[]): Tool[] =>
  tools.map((tool) => ({ ...tool, kind: 'api', access: 'key' }));

const ZAPIER = 'https://mcp.zapier.com/api/v1/connect';
const BEARER = 'header Authorization: Bearer {key}';
const BASIC = 'header Authorization: Basic {key64}';

export const GROUPS = [
  'Research',
  'SEO and AI search',
  'Social media',
  'Email and SMS',
  'Ads and reports',
  'Analytics',
  'Websites and stores',
  'CRM and sales',
  'Find leads',
  'Forms and surveys',
  'Design and images',
  'Video and audio',
  'Docs and notes',
  'Planning',
  'Meetings',
  'Support and reviews',
  'PR and community',
  'Payments and finance',
  'Connect many apps',
  'Data and code',
];

/** Offered first, because most marketing jobs need them. */
export const FIRST_PICKS = [
  'Brandy',
  'Notion',
  'Mailchimp',
  'Buffer',
  'Canva',
  'HubSpot',
  'Zapier',
];

export const TOOLS: Tool[] = [
  ...open('Research', [
    [
      'Exa',
      'https://mcp.exa.ai/mcp',
      'Good at finding people and companies. The free limit is very small.',
    ],
    [
      'Firecrawl',
      'https://mcp.firecrawl.dev/mcp',
      'Reads pages that need a real browser. Small free limit.',
    ],
    ['Jina', 'https://mcp.jina.ai/v1', 'Turns web pages and PDFs into clean text.'],
    ['Bright Data', 'https://mcp.brightdata.com/mcp', 'Reads search results and public pages.'],
    [
      'Product Hunt',
      'https://mcp.producthunt.com/mcp',
      'Looks up launches, products and alternatives.',
    ],
  ]),
  ...account('Research', [
    [
      'Tavily',
      'https://mcp.tavily.com/mcp/',
      'Searches the web and sums up what it finds. A free account is enough.',
    ],
    ['Parallel', 'https://search-mcp.parallel.ai/mcp', 'Searches the web for deeper research.'],
    ['You.com', 'https://api.you.com/mcp', 'Web and news search.'],
    ['Apify', 'https://mcp.apify.com', 'Thousands of ready-made scrapers.'],
    ['Crunchbase', 'https://mcp.crunchbase.com/mcp', 'Company, funding and investor facts.'],
    ['Harmonic', 'https://mcp.api.harmonic.ai', 'Startups and the people behind them.'],
    ['Morningstar', 'https://mcp.morningstar.com/mcp', 'Market and company research.'],
  ]),
  ...api([
    {
      name: 'NewsAPI',
      group: 'Research',
      words: 'Headlines and articles from many news sites.',
      url: 'https://newsapi.org/v2',
      auth: 'header X-Api-Key: {key}',
      docs: 'https://newsapi.org/docs',
      key: {
        label: 'API key',
        find: 'Shown on your account page.',
        link: 'https://newsapi.org/account',
      },
    },
    {
      name: 'BuiltWith',
      group: 'Research',
      words: 'Shows what a website is built with.',
      url: 'https://api.builtwith.com',
      auth: 'query KEY={key}',
      docs: 'https://api.builtwith.com',
      key: { label: 'API key', find: 'Shown on the API page.', link: 'https://api.builtwith.com' },
    },
  ]),

  ...account('SEO and AI search', [
    ['Brandy', 'https://hibrandy.com/mcp', 'Shows where your brand comes up in AI answers.'],
    ['Ahrefs', 'https://api.ahrefs.com/mcp/mcp', 'Keywords, backlinks and rankings.'],
    ['Semrush', 'https://mcp.semrush.com/v1/mcp', 'Keywords, competitors and site data.'],
    ['SE Ranking', 'https://api.seranking.com/mcp', 'Rank tracking, audits and backlinks.'],
    ['DataForSEO', 'https://mcp.dataforseo.com/mcp', 'Raw search results, keywords and backlinks.'],
    ['Similarweb', 'https://mcp.similarweb.com', 'Traffic and audience estimates for any site.'],
    ['Mangools', 'https://mcp.mangools.com/mcp', 'Keyword difficulty and search volumes.'],
    ['Surfer', 'https://mcp.surferseo.com/mcp', 'Content scores and outlines for Google.'],
    ['Botify', 'https://mcp.botify.com/mcp', 'Crawl and log data for large sites.'],
    ['AirOps', 'https://app.airops.com/mcp', 'Content made and refreshed for search.'],
    ['Writesonic', 'https://mcp.writesonic.com/mcp', 'AI search tracking and content.'],
    ['Profound', 'https://mcp.tryprofound.com/mcp', 'How AI assistants talk about brands.'],
    ['Peec AI', 'https://api.peec.ai/mcp', 'AI search visibility reports.'],
    ['SparkToro', 'https://mcp.sparktoro.com/mcp', 'What your audience reads and follows.'],
  ]),
  ...api([
    {
      name: 'PageSpeed Insights',
      group: 'SEO and AI search',
      words: 'Google speed and Core Web Vitals scores for any page.',
      url: 'https://www.googleapis.com/pagespeedonline/v5',
      auth: 'query key={key}',
      docs: 'https://developers.google.com/speed/docs/insights/v5/get-started',
      key: {
        label: 'Google API key',
        find: 'Free. Press "Get a key" on the page.',
        link: 'https://developers.google.com/speed/docs/insights/v5/get-started',
      },
    },
    {
      name: 'Bing Webmaster Tools',
      group: 'SEO and AI search',
      words: 'Clicks, crawl issues and links for your sites on Bing.',
      url: 'https://ssl.bing.com/webmaster/api.svc/json',
      auth: 'query apikey={key}',
      docs: 'https://learn.microsoft.com/en-us/bingwebmaster/getting-access',
      key: {
        label: 'API key',
        find: 'In Bing Webmaster Tools: Settings, API access.',
        link: 'https://www.bing.com/webmasters',
      },
    },
  ]),

  ...account('Social media', [
    ['Buffer', 'https://mcp.buffer.com/mcp', 'Schedules the posts you approve.'],
    ['Hootsuite', 'https://mcp.hootsuite.com/mcp', 'Schedules posts and reads results.'],
    ['Metricool', 'https://ai.metricool.com/mcp', 'Plans posts and reports on all channels.'],
    ['Typefully', 'https://mcp.typefully.com/mcp', 'Drafts and schedules threads and posts.'],
    ['Blotato', 'https://mcp.blotato.com/mcp', 'Turns ideas into posts for many channels.'],
    ['Ayrshare', 'https://api.ayrshare.com/mcp', 'Posts to many networks through one account.'],
  ]),
  ...api([
    {
      name: 'YouTube',
      group: 'Social media',
      words: 'Finds public videos, channels and their numbers.',
      url: 'https://www.googleapis.com/youtube/v3',
      auth: 'query key={key}',
      docs: 'https://developers.google.com/youtube/v3/docs',
      key: {
        label: 'Google API key',
        find: 'In Google Cloud: turn on YouTube Data API v3, then create an API key.',
        link: 'https://console.cloud.google.com/apis/library/youtube.googleapis.com',
      },
    },
    {
      name: 'Mastodon',
      group: 'Social media',
      words: 'Reads and posts on your Mastodon account.',
      url: '{site}/api/v1',
      auth: BEARER,
      docs: 'https://docs.joinmastodon.org/methods/',
      site: { label: 'Your server', placeholder: 'https://mastodon.social' },
      key: {
        label: 'Access token',
        find: 'On your server: Preferences, Development, New application.',
      },
    },
    {
      name: 'DEV',
      group: 'Social media',
      words: 'Publishes and reads your articles on dev.to.',
      url: 'https://dev.to/api',
      auth: 'header api-key: {key}',
      docs: 'https://developers.forem.com/api/v1',
      key: {
        label: 'API key',
        find: 'Settings, Extensions, at the bottom of the page.',
        link: 'https://dev.to/settings/extensions',
      },
    },
  ]),

  ...account('Email and SMS', [
    ['Klaviyo', 'https://mcp.klaviyo.com/mcp', 'Email and SMS campaigns, lists and results.'],
    ['Brevo', 'https://mcp.brevo.com/v1/brevo/mcp', 'Email campaigns and contacts.'],
    ['MailerLite', 'https://mcp.mailerlite.com/mcp', 'Newsletters, groups and automations.'],
    ['beehiiv', 'https://mcp.beehiiv.com/mcp', 'Your newsletter, its readers and results.'],
    ['Customer.io', 'https://mcp.customer.io/mcp', 'Messages triggered by what people do.'],
    ['Braze', 'https://mcp.braze.com/mcp', 'Campaigns, canvases and segments.'],
    ['Resend', 'https://mcp.resend.com/mcp', 'Sends email and shows what was delivered.'],
  ]),
  ...api([
    {
      name: 'Kit',
      group: 'Email and SMS',
      words: 'Newsletters, forms and subscribers. Formerly ConvertKit.',
      url: 'https://api.kit.com/v4',
      auth: 'header X-Kit-Api-Key: {key}',
      docs: 'https://developers.kit.com',
      key: {
        label: 'API key (v4)',
        find: 'Settings, Developer, Add a new key.',
        link: 'https://app.kit.com/account_settings/developer_settings',
      },
    },
    {
      name: 'ActiveCampaign',
      group: 'Email and SMS',
      words: 'Contacts, campaigns, lists and automations.',
      url: '{site}/api/3',
      auth: 'header Api-Token: {key}',
      docs: 'https://developers.activecampaign.com/reference/overview',
      site: { label: 'Your API URL', placeholder: 'https://youraccount.api-us1.com' },
      key: { label: 'API key', find: 'Settings, Developer. The URL is on the same page.' },
    },
    {
      name: 'SendGrid',
      group: 'Email and SMS',
      words: 'Sends email and shows deliveries and opens.',
      url: 'https://api.sendgrid.com/v3',
      auth: BEARER,
      docs: 'https://www.twilio.com/docs/sendgrid/api-reference',
      key: {
        label: 'API key',
        find: 'Settings, API Keys. Give it only the access you want agents to have.',
        link: 'https://app.sendgrid.com/settings/api_keys',
      },
    },
    {
      name: 'Mailgun',
      group: 'Email and SMS',
      words: 'Sends email and reads delivery logs.',
      url: 'https://api.mailgun.net/v3',
      auth: BASIC,
      docs: 'https://documentation.mailgun.com/docs/mailgun/api-reference',
      key: {
        label: 'Private API key',
        find: 'In your account menu: API security.',
        link: 'https://app.mailgun.com/settings/api_security',
        shape: 'api:{key}',
      },
    },
    {
      name: 'Mailjet',
      group: 'Email and SMS',
      words: 'Email campaigns, contacts and statistics.',
      url: 'https://api.mailjet.com/v3/REST',
      auth: BASIC,
      docs: 'https://dev.mailjet.com/email/reference/',
      key: {
        label: 'API key and secret key',
        placeholder: 'apikey:secretkey',
        find: 'Account settings, API key management. Join both with a colon.',
        link: 'https://app.mailjet.com/account/apikeys',
      },
    },
    {
      name: 'Loops',
      group: 'Email and SMS',
      words: 'Email for software companies: contacts and events.',
      url: 'https://app.loops.so/api/v1',
      auth: BEARER,
      docs: 'https://loops.so/docs/api-reference/intro',
      key: {
        label: 'API key',
        find: 'Settings, API.',
        link: 'https://app.loops.so/settings?page=api',
      },
    },
    {
      name: 'Buttondown',
      group: 'Email and SMS',
      words: 'Your newsletter drafts, issues and readers.',
      url: 'https://api.buttondown.com/v1',
      auth: 'header Authorization: Token {key}',
      docs: 'https://docs.buttondown.com/api-introduction',
      key: {
        label: 'API key',
        find: 'Settings, Programming.',
        link: 'https://buttondown.com/settings/programming',
      },
    },
    {
      name: 'GetResponse',
      group: 'Email and SMS',
      words: 'Newsletters, contacts and autoresponders.',
      url: 'https://api.getresponse.com/v3',
      auth: 'header X-Auth-Token: api-key {key}',
      docs: 'https://apidocs.getresponse.com/v3',
      key: {
        label: 'API key',
        find: 'Integrations and API, API.',
        link: 'https://app.getresponse.com/api',
      },
    },
    {
      name: 'Postmark',
      group: 'Email and SMS',
      words: 'Delivery and opens of the email your product sends.',
      url: 'https://api.postmarkapp.com',
      auth: 'header X-Postmark-Server-Token: {key}',
      docs: 'https://postmarkapp.com/developer',
      key: { label: 'Server API token', find: 'Open your server, then API Tokens.' },
    },
    {
      name: 'ClickSend',
      group: 'Email and SMS',
      words: 'Text messages and delivery reports.',
      url: 'https://rest.clicksend.com/v3',
      auth: BASIC,
      docs: 'https://developers.clicksend.com/docs',
      key: {
        label: 'Username and API key',
        placeholder: 'username:apikey',
        find: 'API credentials in your dashboard. Join both with a colon.',
        link: 'https://dashboard.clicksend.com/account/subaccounts',
      },
    },
  ]),

  ...account('Ads and reports', [
    [
      'Google Ads with Pipeboard',
      'https://mcp.pipeboard.co/google-ads-mcp',
      'Campaigns, keywords and spend through Pipeboard.',
    ],
    [
      'Meta Ads with Pipeboard',
      'https://mcp.pipeboard.co/meta-ads-mcp',
      'Campaigns and results through Pipeboard.',
    ],
    [
      'Supermetrics',
      'https://mcp.supermetrics.com/mcp',
      'Reports from many ad and analytics accounts.',
    ],
    ['Whatagraph', 'https://mcp.whatagraph.com/mcp', 'Client reports from all your channels.'],
    ['Databox', 'https://mcp.databox.com/mcp', 'Your dashboards and goals.'],
    ['Northbeam', 'https://mcp.northbeam.io/mcp', 'Which ads bring sales.'],
  ]),

  ...account('Analytics', [
    ['PostHog', 'https://mcp.posthog.com/mcp', 'Product and web analytics.'],
    ['Amplitude', 'https://mcp.amplitude.com/mcp', 'Charts, cohorts and funnels.'],
    ['Amplitude EU', 'https://mcp.eu.amplitude.com/mcp', 'For accounts stored in the EU.'],
    ['Mixpanel', 'https://mcp.mixpanel.com/mcp', 'Events, funnels and reports.'],
    ['Mixpanel EU', 'https://mcp-eu.mixpanel.com/mcp', 'For accounts stored in the EU.'],
    ['Pendo', 'https://app.pendo.io/mcp/v0/shttp', 'How people use your product.'],
    ['Statsig', 'https://api.statsig.com/v1/mcp', 'Experiments and their results.'],
    ['LaunchDarkly', 'https://mcp.launchdarkly.com/mcp', 'Feature flags and experiments.'],
    ['RudderStack', 'https://mcp.rudderstack.com/mcp', 'Customer data pipelines.'],
    ['Hex', 'https://app.hex.tech/mcp', 'Questions answered from your data notebooks.'],
  ]),
  ...api([
    {
      name: 'Plausible',
      group: 'Analytics',
      words: 'Simple website statistics.',
      url: 'https://plausible.io/api/v1',
      auth: BEARER,
      docs: 'https://plausible.io/docs/stats-api',
      key: {
        label: 'API key',
        find: 'Account settings, API keys.',
        link: 'https://plausible.io/settings/api-keys',
      },
    },
    {
      name: 'Umami',
      group: 'Analytics',
      words: 'Private website statistics.',
      url: 'https://api.umami.is/v1',
      auth: 'header x-umami-api-key: {key}',
      docs: 'https://umami.is/docs/api',
      key: { label: 'API key', find: 'Settings, API keys.', link: 'https://cloud.umami.is' },
    },
  ]),

  ...account('Websites and stores', [
    ['Webflow', 'https://mcp.webflow.com/mcp', 'Edits pages and collections.'],
    ['Wix', 'https://mcp.wix.com/mcp', 'Manages a Wix site.'],
    [
      'WordPress.com',
      'https://public-api.wordpress.com/wpcom/v2/mcp/v1',
      'Posts, pages and statistics on WordPress.com.',
    ],
    ['Framer', 'https://mcp.framer.com/mcp', 'Pages and content of your Framer site.'],
    ['Sanity', 'https://mcp.sanity.io', 'Content in your Sanity studio.'],
    ['Contentful', 'https://mcp.contentful.com/mcp', 'Entries and assets in Contentful.'],
    ['Prismic', 'https://mcp.prismic.io/mcp', 'Pages and slices in Prismic.'],
    ['Bubble', 'https://mcp.bubble.io/mcp', 'Data and pages of your Bubble app.'],
    ['Hostinger', 'https://mcp.hostinger.com', 'Hosting, domains and sites.'],
    ['Vercel', 'https://mcp.vercel.com', 'Sites, deployments and logs.'],
    ['Netlify', 'https://netlify-mcp.netlify.app/mcp', 'Sites, forms and deployments.'],
    ['Cloudflare', 'https://mcp.cloudflare.com/mcp', 'Domains, traffic and page rules.'],
    ['Unbounce', 'https://mcp.unbounce.com/mcp', 'Landing pages and their tests.'],
    ['Leadpages', 'https://mcp.leadpages.com/mcp', 'Landing pages and leads.'],
    ['OptinMonster', 'https://mcp.optinmonster.com/mcp', 'Popups and sign-up forms.'],
    ['Kajabi', 'https://mcp.kajabi.com/mcp', 'Courses, offers and members.'],
  ]),
  ...open('Websites and stores', [
    [
      'GoDaddy domains',
      'https://api.godaddy.com/v1/domains/mcp',
      'Checks which domain names are free.',
    ],
    ['Squarespace help', 'https://mcp.squarespace.com/mcp', 'Answers about running a site there.'],
  ]),
  {
    name: 'Shopify storefront',
    group: 'Websites and stores',
    words: 'Reads products, prices and policies of any Shopify store.',
    kind: 'mcp',
    access: 'open',
    url: '{site}/api/mcp',
    site: { label: 'Store address', placeholder: 'https://yourstore.com' },
  },
  ...api([
    {
      name: 'WordPress',
      group: 'Websites and stores',
      words: 'Drafts, posts, pages and media on your own site.',
      url: '{site}/wp-json/wp/v2',
      auth: BASIC,
      docs: 'https://developer.wordpress.org/rest-api/reference/',
      site: { label: 'Your site', placeholder: 'https://yoursite.com' },
      key: {
        label: 'Username and application password',
        placeholder: 'yourname:abcd efgh ijkl mnop',
        find: 'In WordPress: Users, Profile, Application Passwords. Join both with a colon.',
      },
    },
    {
      name: 'WooCommerce',
      group: 'Websites and stores',
      words: 'Orders, products and customers of your store.',
      url: '{site}/wp-json/wc/v3',
      auth: BASIC,
      docs: 'https://woocommerce.github.io/woocommerce-rest-api-docs/',
      site: { label: 'Your store', placeholder: 'https://yourstore.com' },
      key: {
        label: 'Consumer key and secret',
        placeholder: 'ck_…:cs_…',
        find: 'WooCommerce, Settings, Advanced, REST API. Join both with a colon.',
      },
    },
  ]),

  ...account('CRM and sales', [
    ['Attio', 'https://mcp.attio.com/mcp', 'People, companies and deals.'],
    ['Close', 'https://mcp.close.com/mcp', 'Leads, calls and emails.'],
    ['folk', 'https://mcp.folk.app/mcp', 'Contacts and pipelines for small teams.'],
    ['HighLevel', 'https://services.leadconnectorhq.com/mcp/', 'Contacts, funnels and calendars.'],
    ['Common Room', 'https://mcp.commonroom.io/mcp', 'Signals from people who may buy.'],
    ['lemlist', 'https://app.lemlist.com/mcp', 'Cold email and LinkedIn campaigns.'],
    ['Instantly', 'https://mcp.instantly.ai/mcp', 'Cold email campaigns and replies.'],
    ['Smartlead', 'https://mcp.smartlead.ai/mcp', 'Cold email campaigns and inboxes.'],
    ['HeyReach', 'https://mcp.heyreach.io/mcp', 'LinkedIn outreach campaigns.'],
    ['Amplemarket', 'https://mcp.amplemarket.com/mcp', 'Leads and sales sequences.'],
  ]),
  ...api([
    {
      name: 'HubSpot',
      group: 'CRM and sales',
      words: 'Contacts, companies, deals and marketing email.',
      url: 'https://api.hubapi.com',
      auth: BEARER,
      docs: 'https://developers.hubspot.com/docs/api-reference/overview',
      key: {
        label: 'Private app token',
        find: 'Settings, Integrations, Private apps. Pick what agents may read and change.',
        link: 'https://app.hubspot.com/l/private-apps',
      },
    },
    {
      name: 'Pipedrive',
      group: 'CRM and sales',
      words: 'Deals, people and activities.',
      url: 'https://api.pipedrive.com/v1',
      auth: 'header x-api-token: {key}',
      docs: 'https://developers.pipedrive.com/docs/api/v1',
      key: {
        label: 'API token',
        find: 'Personal preferences, API.',
        link: 'https://app.pipedrive.com/settings/api',
      },
    },
  ]),

  ...account('Find leads', [
    ['Apollo', 'https://mcp.apollo.io/mcp', 'Companies and business contacts.'],
    ['Clay', 'https://api.clay.com/v3/mcp', 'Finds and enriches people and companies.'],
    ['Hunter', 'https://mcp.hunter.io/mcp', 'Finds and checks work emails.'],
    ['Lusha', 'https://mcp.lusha.com', 'Direct phone numbers and emails.'],
    ['RocketReach', 'https://mcp.rocketreach.co/mcp', 'Emails and phone numbers.'],
    ['Snov.io', 'https://mcp.snov.io/mcp', 'Finds emails and runs outreach.'],
  ]),
  ...api([
    {
      name: 'NeverBounce',
      group: 'Find leads',
      words: 'Checks whether email addresses are real.',
      url: 'https://api.neverbounce.com/v4',
      auth: 'query key={key}',
      docs: 'https://developers.neverbounce.com',
      key: {
        label: 'API key',
        find: 'Apps, Custom integration.',
        link: 'https://app.neverbounce.com',
      },
    },
  ]),

  ...account('Forms and surveys', [
    ['Tally', 'https://api.tally.so/mcp', 'Simple forms and answers.'],
    ['Jotform', 'https://mcp.jotform.com', 'Forms, answers and approvals.'],
    ['Fillout', 'https://mcp.fillout.com/mcp', 'Forms that fill your databases.'],
    ['Dovetail', 'https://dovetail.com/api/mcp', 'Customer interviews and insights.'],
    ['Productboard', 'https://mcp.productboard.com/mcp', 'Feature requests and roadmap.'],
    ['Sleekplan', 'https://mcp.sleekplan.com/mcp', 'Feedback board and changelog.'],
  ]),

  ...account('Design and images', [
    ['Canva', 'https://mcp.canva.com/mcp', 'Creates and edits designs.'],
    ['Adobe Express', 'https://adobe-creativity.adobe.io/mcp', 'Templates, photos and PDFs.'],
    ['Magnific', 'https://mcp.magnific.com', 'Creates and sharpens images.'],
    ['fal', 'https://mcp.fal.ai/mcp', 'Many image and video models.'],
    ['Replicate', 'https://mcp.replicate.com/mcp', 'Runs image, video and sound models.'],
    [
      'Cloudinary',
      'https://asset-management.mcp.cloudinary.com/mcp',
      'Stores, finds and resizes images.',
    ],
    ['Miro', 'https://mcp.miro.com/', 'Boards and diagrams.'],
    ['Lucid', 'https://mcp.lucid.app/mcp', 'Charts and diagrams.'],
    ['Whimsical', 'https://mcp.whimsical.com/mcp', 'Flowcharts, mind maps and wireframes.'],
  ]),
  ...api([
    {
      name: 'Unsplash',
      group: 'Design and images',
      words: 'Free photos, with the credit line you need.',
      url: 'https://api.unsplash.com',
      auth: 'header Authorization: Client-ID {key}',
      docs: 'https://unsplash.com/documentation',
      key: {
        label: 'Access key',
        find: 'Create an app on the developers page.',
        link: 'https://unsplash.com/oauth/applications',
      },
    },
    {
      name: 'Pexels',
      group: 'Design and images',
      words: 'Free photos and videos.',
      url: 'https://api.pexels.com/v1',
      auth: 'header Authorization: {key}',
      docs: 'https://www.pexels.com/api/documentation/',
      key: { label: 'API key', find: 'Free on the API page.', link: 'https://www.pexels.com/api/' },
    },
    {
      name: 'Pixabay',
      group: 'Design and images',
      words: 'Free photos, drawings and videos.',
      url: 'https://pixabay.com/api',
      auth: 'query key={key}',
      docs: 'https://pixabay.com/api/docs/',
      key: {
        label: 'API key',
        find: 'Shown in the documentation once you are signed in.',
        link: 'https://pixabay.com/api/docs/',
      },
    },
    {
      name: 'Bannerbear',
      group: 'Design and images',
      words: 'Fills image and video templates.',
      url: 'https://api.bannerbear.com/v2',
      auth: BEARER,
      docs: 'https://developers.bannerbear.com',
      key: { label: 'Project API key', find: 'Open your project, then Settings.' },
    },
    {
      name: 'Placid',
      group: 'Design and images',
      words: 'Makes social images and PDFs from templates.',
      url: 'https://api.placid.app/api/rest',
      auth: BEARER,
      docs: 'https://placid.app/docs/2.0/rest/introduction',
      key: { label: 'API token', find: 'Open your project, then API tokens.' },
    },
  ]),

  ...account('Video and audio', [
    ['HeyGen', 'https://mcp.heygen.com/mcp/v1/', 'Videos with talking avatars.'],
    ['Synthesia', 'https://mcp.synthesia.io/mcp', 'Training and product videos with avatars.'],
    ['Runway', 'https://mcp.runwayml.com/mcp', 'Creates and edits video.'],
    ['ElevenLabs', 'https://api.elevenlabs.io/v1/mcp', 'Voices, music and sound.'],
    ['OpusClip', 'https://mcp.opus.pro/mcp', 'Cuts long videos into short clips.'],
    ['Riverside', 'https://mcp.riverside.com/mcp', 'Podcast and video recordings.'],
    ['Vimeo', 'https://mcp.vimeo.com/mcp', 'Your videos and their numbers.'],
    ['Wistia', 'https://mcp.wistia.com/mcp', 'Business videos and who watched.'],
    ['Mux', 'https://mcp.mux.com', 'Video hosting and viewing data.'],
  ]),

  ...account('Docs and notes', [
    ['Notion', 'https://mcp.notion.com/mcp', 'Reads and writes pages and databases.'],
    ['Airtable', 'https://mcp.airtable.com/mcp', 'Tables, records and views.'],
    ['Dropbox', 'https://mcp.dropbox.com/mcp', 'Finds and reads your files.'],
    ['Atlassian', 'https://mcp.atlassian.com/v1/mcp', 'Jira tasks and Confluence pages.'],
    ['Coda', 'https://coda.io/apis/mcp', 'Docs and tables.'],
    ['Craft', 'https://mcp.craft.do/my/mcp', 'Documents and daily notes.'],
    ['Evernote', 'https://mcp.evernote.com/mcp', 'Notes and notebooks.'],
    ['Mem', 'https://mcp.mem.ai/mcp', 'Notes that find themselves.'],
    ['Readwise', 'https://mcp2.readwise.io/mcp', 'Your highlights and saved articles.'],
    ['Guru', 'https://mcp.api.getguru.com/mcp', 'Company knowledge.'],
    ['Slite', 'https://api.slite.com/mcp', 'Team knowledge base.'],
    ['GitBook', 'https://mcp.gitbook.com/mcp', 'Product documentation.'],
    ['Mintlify', 'https://mcp.mintlify.com/mcp', 'Developer documentation.'],
    ['Egnyte', 'https://mcp-server.egnyte.com/mcp', 'Company files.'],
  ]),

  ...account('Planning', [
    ['ClickUp', 'https://mcp.clickup.com/mcp', 'Tasks, docs and goals.'],
    ['monday.com', 'https://mcp.monday.com/mcp', 'Boards, items and updates.'],
    ['Linear', 'https://mcp.linear.app/mcp', 'Issues and projects.'],
    ['Todoist', 'https://ai.todoist.net/mcp', 'To-do lists.'],
    ['Basecamp', 'https://mcp.basecamp.com/mcp', 'Projects, messages and to-dos.'],
  ]),
  ...api([
    {
      name: 'Asana',
      group: 'Planning',
      words: 'Projects, tasks and comments.',
      url: 'https://app.asana.com/api/1.0',
      auth: BEARER,
      docs: 'https://developers.asana.com/reference/rest-api-reference',
      key: {
        label: 'Personal access token',
        find: 'Open the developer console, then Create new token.',
        link: 'https://app.asana.com/0/my-apps',
      },
    },
    {
      name: 'Smartsheet',
      group: 'Planning',
      words: 'Sheets, rows and reports.',
      url: 'https://api.smartsheet.com/2.0',
      auth: BEARER,
      docs: 'https://developers.smartsheet.com/api/smartsheet/openapi',
      key: { label: 'API access token', find: 'Account, Personal settings, API access.' },
    },
    {
      name: 'Slack',
      group: 'Planning',
      words: 'Reads channels and posts messages through your own Slack app.',
      url: 'https://slack.com/api',
      auth: BEARER,
      docs: 'https://docs.slack.dev/reference/methods',
      key: {
        label: 'Bot token',
        placeholder: 'xoxb-…',
        find: 'Create an app, add the scopes you want, install it, then copy the bot token.',
        link: 'https://api.slack.com/apps',
      },
    },
    {
      name: 'Discord',
      group: 'Planning',
      words: 'Reads channels and posts through your own bot.',
      url: 'https://discord.com/api/v10',
      auth: 'header Authorization: Bot {key}',
      docs: 'https://docs.discord.com/developers/reference',
      key: {
        label: 'Bot token',
        find: 'Create an application, then Bot, Reset token.',
        link: 'https://discord.com/developers/applications',
      },
    },
    {
      name: 'Telegram',
      group: 'Planning',
      words: 'Sends messages to your channel through a bot.',
      url: 'https://api.telegram.org/bot{key}',
      auth: 'none',
      docs: 'https://core.telegram.org/bots/api',
      key: {
        label: 'Bot token',
        find: 'Write to @BotFather in Telegram and send /newbot.',
        link: 'https://t.me/BotFather',
      },
    },
  ]),

  ...account('Meetings', [
    ['Cal.com', 'https://mcp.cal.com/mcp', 'Meeting links and bookings.'],
    ['Fireflies', 'https://api.fireflies.ai/mcp', 'Meeting notes and transcripts.'],
    ['Granola', 'https://mcp.granola.ai/mcp', 'Meeting notes.'],
    ['Otter', 'https://mcp.otter.ai/mcp', 'Meeting transcripts.'],
    ['Fathom', 'https://api.fathom.ai/mcp', 'Meeting recordings and notes.'],
  ]),
  ...api([
    {
      name: 'Eventbrite',
      group: 'Meetings',
      words: 'Events, tickets and attendees.',
      url: 'https://www.eventbriteapi.com/v3',
      auth: BEARER,
      docs: 'https://www.eventbrite.com/platform/api',
      key: {
        label: 'Private token',
        find: 'Account settings, Developer links, API keys.',
        link: 'https://www.eventbrite.com/platform/api-keys',
      },
    },
  ]),

  ...account('Support and reviews', [
    ['Intercom', 'https://mcp.intercom.com/mcp', 'Customer conversations and articles.'],
    ['Zendesk', 'https://mcp.zendesk.com/mcp', 'Support tickets and help articles.'],
    ['Plain', 'https://mcp.plain.com/mcp', 'Support threads and customers.'],
    ['G2', 'https://mcp.g2.com/mcp', 'Software reviews and buyer interest.'],
    ['Birdeye', 'https://mcp.birdeye.com/mcp', 'Reviews and listings for local businesses.'],
  ]),
  ...api([
    {
      name: 'Senja',
      group: 'Support and reviews',
      words: 'Your testimonials, ready to quote.',
      url: 'https://api.senja.io/v1',
      auth: BEARER,
      docs: 'https://docs.senja.io',
      key: { label: 'API key', find: 'Project settings, API.', link: 'https://app.senja.io' },
    },
    {
      name: 'Freshdesk',
      group: 'Support and reviews',
      words: 'Tickets, contacts and solutions.',
      url: '{site}/api/v2',
      auth: BASIC,
      docs: 'https://developers.freshdesk.com/api/',
      site: { label: 'Your Freshdesk address', placeholder: 'https://yourteam.freshdesk.com' },
      key: { label: 'API key', find: 'Profile settings, on the right.', shape: '{key}:X' },
    },
  ]),

  ...account('PR and community', [
    ['Muck Rack', 'https://mcp.muckrack.com/mcp', 'Journalists, pitches and coverage.'],
    ['Cision', 'https://mcp.cision.com/mcp', 'Media contacts and coverage.'],
  ]),

  ...account('Payments and finance', [
    ['Stripe', 'https://mcp.stripe.com', 'Payments, customers and subscriptions.'],
    ['PayPal', 'https://mcp.paypal.com/mcp', 'Payments and invoices.'],
    ['Square', 'https://mcp.squareup.com/mcp', 'Sales, items and customers.'],
    ['Paddle', 'https://mcp.paddle.com/mcp', 'Software sales and subscriptions.'],
    ['Polar', 'https://mcp.polar.sh/mcp/polar-mcp', 'Software sales for developers.'],
    ['RevenueCat', 'https://mcp.revenuecat.ai/mcp', 'App subscriptions.'],
    ['Mercury', 'https://mcp.mercury.com/mcp', 'Bank balances and transactions.'],
    ['Ramp', 'https://ramp-mcp-remote.ramp.com/mcp', 'Company cards and spend.'],
    ['Brex', 'https://api.brex.com/mcp', 'Company cards and spend.'],
  ]),
  ...api([
    {
      name: 'Lemon Squeezy',
      group: 'Payments and finance',
      words: 'Orders, customers and discount codes.',
      url: 'https://api.lemonsqueezy.com/v1',
      auth: BEARER,
      docs: 'https://docs.lemonsqueezy.com/api',
      key: {
        label: 'API key',
        find: 'Settings, API.',
        link: 'https://app.lemonsqueezy.com/settings/api',
      },
    },
    {
      name: 'Gumroad',
      group: 'Payments and finance',
      words: 'Products, sales and followers.',
      url: 'https://api.gumroad.com/v2',
      auth: 'query access_token={key}',
      docs: 'https://app.gumroad.com/api',
      key: {
        label: 'Access token',
        find: 'Settings, Advanced, Create application, Generate access token.',
        link: 'https://app.gumroad.com/settings/advanced',
      },
    },
  ]),

  ...account('Connect many apps', [
    ['Zapier', ZAPIER, 'Reaches thousands of other apps.'],
    ['Make', 'https://mcp.make.com', 'Runs your Make scenarios.'],
    ['Composio', 'https://connect.composio.dev/mcp', 'Hundreds of apps through one sign-in.'],
    ['Bitly', 'https://api-ssl.bitly.com/v4/mcp', 'Short links and clicks.'],
    ['Dub', 'https://mcp.dub.co/mcp', 'Short links and partner programs.'],
  ]),
  ...api([
    {
      name: 'n8n',
      group: 'Connect many apps',
      words: 'Your own n8n workflows and their runs.',
      url: '{site}/api/v1',
      auth: 'header X-N8N-API-KEY: {key}',
      docs: 'https://docs.n8n.io/api/',
      site: { label: 'Your n8n address', placeholder: 'https://yourname.app.n8n.cloud' },
      key: { label: 'API key', find: 'Settings, n8n API.' },
    },
    {
      name: 'Rebrandly',
      group: 'Connect many apps',
      words: 'Short links on your own domain.',
      url: 'https://api.rebrandly.com/v1',
      auth: 'header apikey: {key}',
      docs: 'https://developers.rebrandly.com/reference',
      key: {
        label: 'API key',
        find: 'Account settings, API keys.',
        link: 'https://app.rebrandly.com',
      },
    },
  ]),

  ...account('Data and code', [
    ['Supabase', 'https://mcp.supabase.com/mcp', 'Tables and data of your project.'],
    ['Neon', 'https://mcp.neon.tech/mcp', 'Postgres databases.'],
    ['Sentry', 'https://mcp.sentry.dev/mcp', 'Errors in your website or app.'],
  ]),
  ...open('Data and code', [
    ['Hugging Face', 'https://huggingface.co/mcp', 'Models, datasets and papers.'],
    ['Context7', 'https://mcp.context7.com/mcp', 'Up-to-date programming documentation.'],
  ]),
  ...api([
    {
      name: 'GitHub',
      group: 'Data and code',
      words: 'Repositories, issues and releases.',
      url: 'https://api.github.com',
      auth: BEARER,
      docs: 'https://docs.github.com/en/rest',
      key: {
        label: 'Personal access token',
        find: 'Fine-grained tokens let you pick the repositories.',
        link: 'https://github.com/settings/personal-access-tokens',
      },
    },
    {
      name: 'DeepL',
      group: 'Data and code',
      words: 'Translates text into many languages.',
      url: 'https://api-free.deepl.com/v2',
      auth: 'header Authorization: DeepL-Auth-Key {key}',
      docs: 'https://developers.deepl.com/docs',
      key: {
        label: 'API key (free plan)',
        find: 'Account, API keys.',
        link: 'https://www.deepl.com/your-account/keys',
      },
    },
  ]),

  ...registering('Email and SMS', [
    ['Mailchimp', 'https://mcp.mailchimp.com/mcp', 'Email campaigns and audiences.'],
  ]),
  ...registering('Ads and reports', [
    [
      'Windsor.ai',
      'https://mcp.windsor.ai',
      'Google Ads, GA4, LinkedIn, TikTok and 300 more sources.',
    ],
  ]),
  ...registering('Websites and stores', [
    ['Lovable', 'https://mcp.lovable.dev/mcp', 'Builds and changes websites by chat.'],
  ]),
  ...registering('Find leads', [
    ['Cognism', 'https://mcp.cognism.com/mcp', 'Business contacts, strong in Europe.'],
    ['Seamless.AI', 'https://mcp.seamless.ai/mcp', 'Business contacts from live search.'],
  ]),
  ...registering('Payments and finance', [
    ['Creem', 'https://mcp.creem.io/mcp', 'Software sales and affiliates.'],
  ]),
  ...api([
    {
      name: 'Typeform',
      group: 'Forms and surveys',
      words: 'Forms and their answers.',
      url: 'https://api.typeform.com',
      auth: BEARER,
      docs: 'https://www.typeform.com/developers/',
      key: {
        label: 'Personal token',
        find: 'Account settings, Personal tokens.',
        link: 'https://admin.typeform.com/user/tokens',
      },
    },
    {
      name: 'SurveyMonkey',
      group: 'Forms and surveys',
      words: 'Surveys and results.',
      url: 'https://api.surveymonkey.com/v3',
      auth: BEARER,
      docs: 'https://developer.surveymonkey.com/api/v3/',
      key: {
        label: 'Access token',
        find: 'Create a private app, then copy the token from its settings.',
        link: 'https://developer.surveymonkey.com/apps/',
      },
    },
    {
      name: 'Omnisend',
      group: 'Email and SMS',
      words: 'Email and SMS for online stores.',
      url: 'https://api.omnisend.com/v5',
      auth: 'header X-API-KEY: {key}',
      docs: 'https://api-docs.omnisend.com/reference/overview',
      key: {
        label: 'API key',
        find: 'Store settings, API keys.',
      },
    },
    {
      name: 'Gong',
      group: 'CRM and sales',
      words: 'What was said in sales calls.',
      url: 'https://api.gong.io/v2',
      auth: BASIC,
      docs: 'https://help.gong.io/docs/what-the-gong-api-provides',
      key: {
        label: 'Access key and secret',
        find: 'Company settings, Ecosystem, API. Join both with a colon.',
      },
    },
    {
      name: 'Salesloft',
      group: 'CRM and sales',
      words: 'Sales emails, calls and cadences.',
      url: 'https://api.salesloft.com/v2',
      auth: BEARER,
      docs: 'https://developers.salesloft.com/docs/api/',
      key: {
        label: 'API key',
        find: 'Your applications, API keys.',
        link: 'https://accounts.salesloft.com/oauth/applications',
      },
    },
    {
      name: 'Gamma',
      group: 'Design and images',
      words: 'Slides and one-page documents.',
      url: 'https://public-api.gamma.app/v1.0',
      auth: 'header X-API-KEY: {key}',
      docs: 'https://developers.gamma.app',
      key: {
        label: 'API key',
        find: 'Account settings, API keys.',
        link: 'https://gamma.app/settings',
      },
    },
    {
      name: 'Figma',
      group: 'Design and images',
      words: 'Reads designs and comments.',
      url: 'https://api.figma.com/v1',
      auth: 'header X-Figma-Token: {key}',
      docs: 'https://developers.figma.com/docs/rest-api/',
      key: {
        label: 'Personal access token',
        find: 'Settings, Security, Personal access tokens.',
      },
    },
    {
      name: 'Calendly',
      group: 'Meetings',
      words: 'Meeting links and bookings.',
      url: 'https://api.calendly.com',
      auth: BEARER,
      docs: 'https://developer.calendly.com/api-docs',
      key: {
        label: 'Personal access token',
        find: 'Integrations, API and webhooks.',
        link: 'https://calendly.com/integrations/api_webhooks',
      },
    },
    {
      name: 'Meta Ads',
      group: 'Ads and reports',
      words: 'Facebook and Instagram ad accounts, with your own token.',
      url: 'https://graph.facebook.com',
      auth: BEARER,
      docs: 'https://developers.facebook.com/docs/marketing-apis/',
      key: {
        label: 'Access token',
        find: 'Create one in the Graph API Explorer with the ads_read permission.',
        link: 'https://developers.facebook.com/tools/explorer/',
      },
    },
    {
      name: 'Sprout Social',
      group: 'Social media',
      words: 'Reports, messages and publishing.',
      url: 'https://api.sproutsocial.com/v1',
      auth: BEARER,
      docs: 'https://api.sproutsocial.com/docs/',
      key: {
        label: 'API token',
        find: 'Settings, Global features, API.',
      },
    },
    {
      name: 'ManyChat',
      group: 'Social media',
      words: 'Instagram, WhatsApp and Messenger chats.',
      url: 'https://api.manychat.com',
      auth: BEARER,
      docs: 'https://api.manychat.com/swagger',
      key: {
        label: 'API token',
        find: 'Settings, API, Generate your API key.',
      },
    },
  ]),
  ...throughZapier('CRM and sales', [['Salesforce', 'Accounts, leads and deals.']]),
  ...throughZapier('Payments and finance', [['Xero', 'Invoices and accounts.']]),
  ...throughZapier('Websites and stores', [['Thinkific', 'Courses and students.']]),
];
