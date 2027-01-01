/** A question a student might type, and how to recognise a passage that answers it. */
export interface AskQuestion {
  question: string;
  /** Matches every passage that holds the answer; null when the notes don't cover the question. */
  answer: RegExp | null;
}

/** 24 questions the notes in ./notes answer, mostly in other words than the notes use, and 6 they don't. */
export const QUESTIONS: readonly AskQuestion[] = [
  {
    question: "Why does my video call skip instead of pausing when the internet is bad?",
    answer: /dropping a late packet is better/,
  },
  {
    question: "What messages do two computers exchange before they start sending data?",
    answer: /the client sends SYN/,
  },
  {
    question: "How does my browser find the right machine when I type a website name?",
    answer: /translate easily remembered domain names/,
  },
  {
    question: "Why does a download start slowly and then speed up?",
    answer: /uses slow start to find a safe sending rate/,
  },
  {
    question: "How many layers does the standard networking model have?",
    answer: /seven abstraction layers/,
  },
  {
    question: "Which protocol makes sure nothing goes missing on the way?",
    answer: /reliable, ordered and error-checked/,
  },
  {
    question: "Why does my laptop crawl when I have too many programs open?",
    answer: /too little real memory for the work/,
  },
  {
    question:
      "Two programs are stuck because each one wants what the other is holding. What is this?",
    answer: /no member of a group can proceed/,
  },
  {
    question: "How can I run an app that needs more memory than my computer has?",
    answer: /more memory than the machine physically has/,
  },
  {
    question: "How can one processor seem to do many things at once?",
    answer: /switches between processes so quickly/,
  },
  {
    question: "What's the difference between a program and a process?",
    answer: /A program is a passive set of instructions/,
  },
  {
    question: "How do I stop two threads from using the same printer at the same time?",
    answer: /controls access to a shared resource/,
  },
  {
    question: "What happens to my money if the bank's server crashes halfway through a transfer?",
    answer: /transfer of money between two bank accounts/,
  },
  {
    question: "How do I make a slow database search faster?",
    answer: /speeds up reading data from a table/,
  },
  {
    question: "Why shouldn't I store the same customer address in many rows?",
    answer: /reduce data redundancy/,
  },
  {
    question: "How do I list all customers, even the ones with no orders?",
    answer: /left outer join returns every row/,
  },
  {
    question: "Which kind of database keeps working but may show old data for a while?",
    answer: /soft state and eventually consistent/,
  },
  {
    question: "What does 2PL do?",
    answer: /Two-phase locking \(2PL\)/,
  },
  {
    question: "What goes wrong if I add already sorted numbers to a search tree?",
    answer: /inserting keys in sorted order produces a degenerate tree/,
  },
  {
    question: "How does Google Maps find the quickest route?",
    answer: /shortest paths from one source node/,
  },
  {
    question: "What if two keys end up in the same slot?",
    answer: /same index for two different keys/,
  },
  {
    question: "How do I avoid calculating the same thing again and again in recursion?",
    answer: /solving each subproblem once/,
  },
  {
    question: "Which sorting method picks a pivot?",
    answer: /picks a pivot element/,
  },
  {
    question: "Who discovered the first antibiotic?",
    answer: /Alexander Fleming/,
  },
  { question: "How does photosynthesis turn sunlight into food?", answer: null },
  { question: "What is the time complexity of merge sort?", answer: null },
  { question: "How does TLS choose its encryption keys?", answer: null },
  {
    question: "What is the difference between supervised and unsupervised learning?",
    answer: null,
  },
  { question: "How many page faults does the FIFO policy cause compared with LRU?", answer: null },
  { question: "When is my operating systems exam?", answer: null },
];
