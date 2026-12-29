import type { ExtensionConfig } from '../../types/extensions';

/**
 * Safe without anyone watching: these read pages or files the job names, or make a new file in
 * the folder of the brand, where they never replace one that the user changed.
 */
export const READ_ONLY_TOOLS = [
  'read_page',
  'page_seo_check',
  'site_crawl',
  'ai_readiness_check',
  'ghost_url_check',
  'search_console_opportunities',
  'ads_waste_check',
  'find_public_contacts',
  'check_post',
  'campaign_links',
  'make_document',
  'make_post_images',
  'make_video',
  'checklist',
  'offer_connection',
];

const own = (name: string, description: string, args: string[], tools?: string[]) =>
  ({
    type: 'stdio',
    name,
    description,
    cmd: 'brandy-tools',
    args,
    timeout: 300,
    bundled: true,
    ...(tools && { available_tools: tools }),
  }) as ExtensionConfig;

/** What a scheduled job gets when it may only read and write drafts. */
export const SAFE_EXTENSIONS: ExtensionConfig[] = [
  own('marketing', 'Free marketing checks', [], READ_ONLY_TOOLS),
  own('search', 'Finds current pages and news on the web', ['search']),
  own('memory', 'Remembers what you prefer and what is true for your brand', ['memory']),
];
