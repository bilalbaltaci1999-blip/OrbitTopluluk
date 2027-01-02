// Yanıt bilgisi mesaj metninin başında taşınır: "[R]ad|alıntı\nmetin"
const PREFIX = '[R]';

export interface ParsedReply {
  reply: { name: string; snippet: string } | null;
  body: string;
}

const clean = (value: string, max: number) =>
  value.replace(/[|\n]+/g, ' ').trim().slice(0, max);

export function buildReplyText(name: string, snippet: string, body: string): string {
  return `${PREFIX}${clean(name, 40)}|${clean(snippet, 80)}\n${body.trim()}`;
}

export function parseReply(raw: string): ParsedReply {
  const match = /^\[R\]([^|\n]*)\|([^\n]*)\n([\s\S]*)$/.exec(raw);
  if (!match) return { reply: null, body: raw };
  return { reply: { name: match[1], snippet: match[2] }, body: match[3] };
}
