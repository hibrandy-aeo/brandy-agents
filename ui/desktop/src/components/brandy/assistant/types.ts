/** Something Buddy passes on to the main chat of a brand. */
export interface HandOff {
  id: string;
  text: string;
  files: string[];
  /** The brand or project it is for. */
  place: string;
  /** `ask` waits for the user, because the text would leave this computer. */
  state: 'ask' | 'sent' | 'answered';
  /** The main chat it went to. */
  lead?: string;
  at: number;
}

export interface BuddyNote {
  id: string;
  text: string;
}

/** What the app keeps for Buddy, in one file on this computer. */
export interface Assistant {
  on: boolean;
  /** The conversation with Buddy that is open now. */
  chat: string;
  notes: BuddyNote[];
  handOffs: HandOff[];
  /** Whether it may speak up on the desktop. */
  desktop: boolean;
  /** The day of the last morning note. */
  briefed: string;
}
