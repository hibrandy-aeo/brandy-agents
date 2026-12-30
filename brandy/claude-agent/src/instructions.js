// The engine keeps its instructions to itself when Claude Code does the work, so what the
// user told the agents (guardrails, instructions, brand) is read here from the same files.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const read = (file) => {
  try {
    return readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

const HERE = `# Your tools here

- Tools of this app are named mcp__server__tool. Guides write them as server__tool: marketing__read_page is mcp__marketing__read_page for you.
- Load all the tools you need for a job in one ToolSearch call: select:mcp__marketing__make_video,mcp__marketing__check_post. In marketing you find page_seo_check, site_crawl and ai_readiness_check for websites; search_console_opportunities, ads_waste_check and ghost_url_check for exported files; find_public_contacts for outreach; check_post for texts near a limit; make_video and brand_look; offer_connection for a service that is missing; save_skill and save_agent.
- Guides are your skills: open one with the Skill tool, for example brandy:social-week. Where a guide says load_skill, use Skill. When a guide covers a big task, open it first. For a small task, start right away. A cold email is never small: open brandy:cold-outreach first.
- Your team is behind the Agent tool. Use it when a job has separate parts or the user asks for a specialist, and give each one the brand, the goal, the audience and the output you want. Do small jobs yourself.
- Save files in the working folder with Write.`;

/** The main chat hands work to threads, so it needs to know nothing about the tools for it. */
export const LEADS_HERE = `# Your tools here

- Tools of this app are named mcp__server__tool. Your instructions write them as server__tool: threads__start_thread is mcp__threads__start_thread for you.
- Load all the tools you need in one ToolSearch call: select:mcp__threads__schedule_task,mcp__threads__list_schedules.
- Skills are the guides of your agents. Name them in "guides" when you start a thread, and open one yourself only when the user asks what is in it.`;

/** The part of the engine's template that is plain text, without what only the engine's own tools need. */
export function plainPrompt(template) {
  return template
    .replace(/\{# engine #\}[\s\S]*?\{# end #\}\n*/g, '')
    .replace(/\{% if include_extensions[\s\S]*?(?=\n# Format)/, '')
    .replace(/\{%[\s\S]*?%\}|\{\{[\s\S]*?\}\}/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function instructions(configDir, workingDir, here = HERE) {
  return [
    plainPrompt(read(path.join(configDir, 'prompts', 'system.md'))),
    here,
    read(path.join(configDir, '.goosehints')),
    `# Working folder\n\n${workingDir}`,
    read(path.join(workingDir, '.goosehints')),
  ]
    .filter(Boolean)
    .join('\n\n');
}
