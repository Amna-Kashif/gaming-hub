/**
 * Light-touch chat moderation: strips control characters, collapses whitespace and masks
 * words from a small blocklist. Reports (with server-captured chat lines) cover the rest.
 */
const BLOCKLIST = ['fuck', 'shit', 'bitch', 'asshole', 'bastard', 'cunt', 'dick', 'pussy', 'slut', 'whore', 'nigger', 'nigga', 'faggot', 'retard', 'rape', 'kys'];
const PATTERN = new RegExp(`\\b(${BLOCKLIST.join('|')})(s|es|ed|ing|er|ers)?\\b`, 'gi');

export function cleanChatText(raw: string): string {
  const text = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
  return text.replace(PATTERN, (m) => m[0] + '*'.repeat(m.length - 1));
}
