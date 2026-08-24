import type { Message, User } from "../types";

const GROUP_MS = 5 * 60 * 1000;

export function getMessageTime(msg: Message): number {
  if (msg.createdAt) return msg.createdAt;
  // If no createdAt, try to parse timestamp
  if (msg.timestamp) {
    const parsed = Date.parse(msg.timestamp);
    if (!Number.isNaN(parsed)) return parsed;
  }
  // Fallback to current time
  return Date.now();
}

export function formatMessageTimestamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatDateSeparator(ms: number): string {
  return new Date(ms).toLocaleDateString("tr-TR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function isSameCalendarDay(a: Message, b: Message): boolean {
  const da = new Date(getMessageTime(a));
  const db = new Date(getMessageTime(b));
  return (
    da.getFullYear() === db.getFullYear() &&
    da.getMonth() === db.getMonth() &&
    da.getDate() === db.getDate()
  );
}

export function shouldCompactMessage(prev: Message | undefined, msg: Message, authorKey: (id: string) => string): boolean {
  if (!prev) return false;
  if (!isSameCalendarDay(prev, msg)) return false;
  if (authorKey(prev.authorId) !== authorKey(msg.authorId)) return false;
  if (msg.replyToId) return false; // Don't compact replies
  
  const timeDiff = getMessageTime(msg) - getMessageTime(prev);
  // Compact only if within 5 minutes (show profile if more than 5 minutes apart)
  return timeDiff < GROUP_MS;
}

export function enrichMessageReply(
  message: Message,
  existing: Message[],
  authorMap: Record<string, User>,
  currentUser: User,
): Message {
  if (!message.replyToId || message.replyTo) return message;
  const ref = existing.find((m) => m.id === message.replyToId);
  if (!ref) return message;
  const realId = ref.authorId === "me" ? currentUser.id : ref.authorId;
  const author = ref.authorId === "me" || ref.authorId === currentUser.id ? currentUser : authorMap[realId];
  return {
    ...message,
    replyTo: {
      id: ref.id,
      authorId: ref.authorId,
      authorName: author?.name ?? (ref.authorId === "me" ? "Sen" : "Bilinmeyen"),
      content: ref.content.slice(0, 120) || (ref.embed ? "Embed" : ""),
    },
  };
}

export function buildForwardContent(authorName: string, msg: Message): string {
  const body = msg.content || msg.embed?.url || "Embed";
  return `↪ **${authorName}**: ${body}`;
}

export function mapRawReactions(
  reactions: { emoji: string; userIds: string[] }[],
  currentUserId: string,
) {
  return reactions
    .filter((r) => r.userIds.length > 0)
    .map((r) => ({
      emoji: r.emoji,
      userIds: r.userIds.map((id) => (id === currentUserId ? "me" : id)),
    }));
}

export function patchMessageReactions(
  messages: Message[],
  messageId: string,
  reactions: { emoji: string; userIds: string[] }[],
  currentUserId: string,
): Message[] {
  const mapped = mapRawReactions(reactions, currentUserId);
  return messages.map((m) =>
    m.id === messageId ? { ...m, reactions: mapped.length > 0 ? mapped : undefined } : m,
  );
}
