/** A tab the user made: one file that stays in view beside the chat. */
export interface SpaceView {
  id: string;
  title: string;
  file?: string;
}

/** What belongs to each brand, by the id of the brand. */
export interface Space {
  /** The one chat that leads the work. */
  chats: Record<string, string>;
  pins: Record<string, string[]>;
  views: Record<string, SpaceView[]>;
}

export interface ThreadNote {
  title?: string;
  /** The agent that works in it. Empty for Brandy. */
  agent?: string;
  brand?: string;
  /** The service of the model it started with. */
  service?: string;
  createdAt?: string;
  /** The chat that started it and waits for what comes out. */
  lead?: string;
  /** Threads started in one go are reported in one go. */
  batch?: string;
  /** What it has to do, while it waits for its turn. */
  task?: string;
  /** When it was last given something to do. */
  asked?: number;
  /** The run of the app in which it works or waits for its turn. Empty once it is done. */
  run?: string;
  /** It has done what it was asked, and the lead has yet to hear about it. */
  finished?: boolean;
  /** The lead has heard about the last thing it did. */
  reported?: boolean;
  /** The thread whose answer it needs to go on, and since when. */
  awaits?: { id: string; since: number };
  /** The user stopped it and has not asked for more since. */
  stopped?: boolean;
  resolved?: boolean;
  /** Stays on top of the list. */
  pinned?: boolean;
  /** The user does not want to see its files in the list. */
  hideFiles?: boolean;
  unread?: boolean;
  /** When the first thing the user has not read began. */
  newSince?: number;
  /** The open conversation with Buddy. It has a page of its own. */
  assistant?: boolean;
  /** A message of the main chat it started from. */
  about?: string;
}
