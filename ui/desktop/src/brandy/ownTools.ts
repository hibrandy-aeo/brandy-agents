const named = (source: string, tools: string) =>
  tools.split(' ').map((tool) => `${source}__${tool}`);

/**
 * The tools the app brings along. The engine shows these to the model in full from the first step.
 * Of all others, those of connected services above all, it shows the names, and the model turns on
 * the few that a task needs: one service can have more text in its tools than the rest of the chat.
 */
export const OWN_TOOLS = [
  ...named(
    'marketing',
    'read_page page_seo_check site_crawl ai_readiness_check ghost_url_check search_console_opportunities ads_waste_check find_public_contacts check_post campaign_links save_skill save_agent make_document make_post_images make_video make_design brand_look checklist offer_connection write_to_thread set_reminder list_reminders'
  ),
  ...named(
    'threads',
    'start_thread message_thread list_threads read_thread resolve_thread schedule_task list_schedules change_schedule delete_schedule set_reminder list_reminders'
  ),
  ...named(
    'buddy',
    'keep_note drop_note list_work read_work tell_brandy read_file set_reminder list_reminders'
  ),
  ...named('search', 'search_web search_news'),
  ...named('memory', 'remember forget recall'),
  ...named('chrome', 'open read click type press scroll look attach tabs close sign_in'),
];

/** Of these, only some jobs need one. What stands together is used together. */
export const RARE_TOOLS: string[][] = [
  ...named(
    'marketing',
    'page_seo_check site_crawl ai_readiness_check ghost_url_check search_console_opportunities ads_waste_check find_public_contacts check_post campaign_links save_skill save_agent make_post_images make_video make_design brand_look write_to_thread'
  ).map((tool) => [tool]),
  named('threads', 'resolve_thread'),
  named('threads', 'schedule_task list_schedules change_schedule delete_schedule'),
  ...['threads', 'marketing', 'buddy'].map((source) =>
    named(source, 'set_reminder list_reminders')
  ),
  named('chrome', 'open read click type press scroll look attach tabs close sign_in'),
];
