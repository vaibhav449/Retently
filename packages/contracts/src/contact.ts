/** Phone numbers, emails, links and messaging handles: first contact stays inside the app. */
const CONTACT_PATTERNS: RegExp[] = [
  /(?:\+?91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/, // Indian mobile numbers, with or without spaces
  /[\w.+-]+@[\w-]+\.[\w.-]+/, // email
  /\bhttps?:\/\/|\bwww\.|\b[\w-]+\.(?:com|in|me|gg|ly)\b|\.io\//i, // links, but not Socket.io
  /\b(?:whats\s?app|telegram|instagram|snapchat|discord)\b/i, // apps
  /(?:^|\s)@[a-z0-9_.]{3,}/i, // @handles
];

/** True when `text`, which strangers will read, carries no way to reach someone outside the app. */
export const noContactInfo = (text: string): boolean =>
  !CONTACT_PATTERNS.some((pattern) => pattern.test(text));

export const CONTACT_MESSAGE =
  "Please don't include phone numbers, emails, links or social handles.";
