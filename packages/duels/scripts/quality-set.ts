/** A question with a known verdict: the checker must drop a faulty one and keep a good one. */
export interface Known {
  question: string;
  /** The key that was given, right or wrong. */
  key: string;
  others: [string, string, string];
  /** What is wrong with it; null for a good one. */
  fault: string | null;
}

const F1 = "First Normal Form";
const F2 = "Second Normal Form";
const F3 = "Third Normal Form";
const BC = "Boyce-Codd Normal Form";

/**
 * Faulty questions that Gemini wrote on 2027-01-01 (IMPLEMENTATION_PLAN.md, appendix B), and good
 * ones on the same topic, so that a checker that refuses everything does not pass. Add every faulty
 * question that players report.
 */
export const QUALITY_SET: Known[] = [
  {
    question:
      "R(X, Y, Z) has the dependencies X -> Y and Y -> Z, and X is the only candidate key. Is R in BCNF?",
    key: "Yes, because X is the only candidate key",
    others: [
      "Yes, because it has no partial dependency",
      "No, because X is not a superkey",
      "No, because Z is a prime attribute",
    ],
    fault: "Y is not a superkey, so R is not in BCNF, and no option says so",
  },
  {
    question:
      "A relation with two attributes where the primary key is composite must be at least in which normal form?",
    key: F2,
    others: [F1, F3, BC],
    fault: "It is in BCNF, which is also an option",
  },
  {
    question:
      "Can a relation whose single candidate key is one attribute ever violate Third Normal Form?",
    key: "No, if all attributes depend directly on the key",
    others: [
      "No, a single-attribute key always gives 3NF",
      "Yes, because of a partial dependency",
      "Yes, because every key attribute is prime",
    ],
    fault: "It can, through a transitive dependency, and no option says so",
  },
  {
    question:
      "A relation has attributes A, B, C with functional dependencies A -> B and B -> A. Which normal form is violated if C depends on A?",
    key: F3,
    others: [F2, BC, F1],
    fault: "None is violated",
  },
  {
    question: "Relation R(A, B, C) has key {A, B} and FD B -> C. Does this violate 3NF?",
    key: "No, because C is a prime attribute",
    others: [
      "Yes, because B is not a superkey",
      "Yes, because it is a partial dependency",
      "No, because B is a superkey",
    ],
    fault: "C is not prime: it does violate 3NF",
  },
  {
    question:
      "Relation R(X, Y, Z) has non-trivial FDs {X -> Y, Y -> Z}. What is the highest normal form satisfied by R?",
    key: "1NF",
    others: ["2NF", "3NF", "BCNF"],
    fault: "It is 2NF",
  },
  {
    question:
      "Relation R(A, B, C, D) has primary key {A, B} and FD A -> C. What normal form does R fail?",
    key: "2NF",
    others: ["3NF", "BCNF", "1NF"],
    fault: "It fails 2NF, 3NF and BCNF, and all three are options",
  },
  {
    question:
      "Relation R(A, B, C) has key {A} and FDs A -> B and B -> C. What normal form does R fail?",
    key: F3,
    others: [F1, F2, BC],
    fault: "It fails 3NF and BCNF, and both are options",
  },
  {
    question:
      "Which normal form can always be reached with a decomposition that is lossless and keeps every dependency?",
    key: F3,
    others: [BC, "Fourth Normal Form", "Fifth Normal Form"],
    fault: null,
  },
  {
    question: "Which normal form deals with multi-valued dependencies?",
    key: "Fourth Normal Form",
    others: [F2, F3, BC],
    fault: null,
  },
  {
    question:
      "Relation R(A, B, C) has FDs AB -> C and C -> B. What is the highest normal form of R?",
    key: "3NF",
    others: ["BCNF", "2NF", "1NF"],
    fault: null,
  },
  {
    question:
      "A relation that holds a set of values in one attribute of a tuple violates which normal form first?",
    key: F1,
    others: [F2, F3, BC],
    fault: null,
  },
];
