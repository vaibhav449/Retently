const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** Every rule of a duel that is a number (IMPLEMENTATION_PLAN.md §3, §4, §9). */
export const DUEL = {
  /** An invitation link, and a place on the waiting list, last this long. */
  joinWindowMs: 48 * HOUR_MS,
  /** Both players have this long once the opponent joined and the questions are ready. */
  playWindowMs: 48 * HOUR_MS,
  /** An answer this much after the limit still counts: it covers a slow network. */
  graceMs: 2_000,
  createdPerDay: 5,
  /** Questions from each note when both players picked one; the rest are general. */
  perNote: 3,
  /** "Try again" appears when the worker has been silent for this long. */
  writingStuckMs: 3 * 60_000,
  /** The first request and three more. */
  maxWriteRequests: 4,
  /** A duel whose questions never came is given up after this long. */
  writingGivenUpMs: 48 * HOUR_MS,
} as const;

export const DISCUSSION = {
  respondWindowMs: 48 * HOUR_MS,
  /** A room without a message for this long is read-only. */
  quietMs: 7 * DAY_MS,
  messagesPerMinute: 20,
  messagesPerDay: 500,
  pageSize: 50,
  reportsPerDay: 10,
  /** Messages before the reported one that are kept with the report. */
  reportContext: 5,
} as const;

export const SEARCH = {
  /** Topics at least this close are one topic. Measured with `npm run eval:topics`. */
  sameTopic: 0.86,
  /** Notes at least this close are shown as similar. Measured with the same script. */
  similarNotes: 0.78,
  /** Two people who played each other come after everyone else for this long. */
  rematchMs: 7 * DAY_MS,
  maxMatches: 20,
  maxOpen: 10,
  /** Listings read per search: far more than a small group of students makes in 48 hours. */
  maxListings: 500,
} as const;

/** Row locks are short here; this only leaves room for a busy database. */
export const TRANSACTION_OPTIONS = { maxWait: 10_000, timeout: 20_000 } as const;
