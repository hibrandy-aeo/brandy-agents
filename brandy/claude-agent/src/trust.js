// "Always allow" for commands. Claude Code offers no such answer for a question that we insist
// on, so this adds it, and remembers what the user chose for as long as the chat is open.
const ALWAYS = 'brandy-always';

export class Trust {
  constructor() {
    this.commands = new Set();
    this.questions = new Map();
  }

  knows(command) {
    return this.commands.has(command);
  }

  /** The user trusts some command, so Claude Code's own judgement is enough for the others. */
  get some() {
    return this.commands.size > 0;
  }

  /** Adds the answer to a question about a command that comes without it. */
  offer(message) {
    if (message.method !== 'session/request_permission') return message;
    const { options, toolCall } = message.params;
    const command = toolCall.rawInput?.command;
    if (typeof command !== 'string' || options.some(({ kind }) => kind === 'allow_always')) return message;
    this.questions.set(message.id, command);
    const always = { optionId: ALWAYS, name: 'Always allow', kind: 'allow_always' };
    return { ...message, params: { ...message.params, options: [...options, always] } };
  }

  /** Takes that answer out again, because Claude Code does not know it. */
  hear(message) {
    if (message.method || !this.questions.has(message.id)) return message;
    const command = this.questions.get(message.id);
    this.questions.delete(message.id);
    if (message.result?.outcome?.optionId !== ALWAYS) return message;
    this.commands.add(command);
    return { ...message, result: { outcome: { outcome: 'selected', optionId: 'allow-once' } } };
  }
}
