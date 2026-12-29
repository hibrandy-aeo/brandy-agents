import React from 'react';
import {
  getTextAndImageContent,
  type Message,
  type SystemNotificationContent,
} from '../../types/message';

/** What the engine says about making room, word for word. */
const SUMMED_UP = 'Context compacted — earlier messages archived';
const ALMOST_FULL = /^Exceeded auto-compact threshold/;
const SUM_UP_TALK = { user: '/compact', assistant: 'Compaction complete' };

/** The command and its receipt. One plain line in the conversation says it better. */
export const isSumUpTalk = (message: Message) =>
  getTextAndImageContent(message).textContent.trim() === SUM_UP_TALK[message.role];

/** The row of the tool that handed the work over already says that it runs and what came back. */
const HANDED_OVER = /^(Running s|S)ubagent \S+( \(.*\)| completed\b[\s\S]*)?$/;
const STUCK = /^Subagent \S+ failed: /;

function inPlainWords(msg: string): string {
  if (msg === SUMMED_UP) return 'The older part of this chat is summed up, so there is room again.';
  if (ALMOST_FULL.test(msg)) return 'This chat is almost full, so the app makes room first.';
  return msg.replace(STUCK, 'The other agent got stuck: ');
}

interface SystemNotificationInlineProps {
  notification: SystemNotificationContent;
}

export const SystemNotificationInline: React.FC<SystemNotificationInlineProps> = ({
  notification,
}) => {
  if (HANDED_OVER.test(notification.msg)) return null;
  return <p className="b-earlier">{inPlainWords(notification.msg)}</p>;
};

export function getInlineSystemNotification(
  message: Message
): SystemNotificationContent | undefined {
  return message.content.find(
    (content): content is SystemNotificationContent & { type: 'systemNotification' } =>
      content.type === 'systemNotification' && content.notificationType === 'inlineMessage'
  );
}
