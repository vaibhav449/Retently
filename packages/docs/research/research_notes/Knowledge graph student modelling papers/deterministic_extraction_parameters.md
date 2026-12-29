# Deterministic Information Extraction and Interpretable Parameter Design for a Learner Knowledge Graph and Rule-Based Recommendation

> Research notes, compiled 2026-12-06. **How sources were checked:** sources marked **[verified]** were opened (full text or abstract page) during this session, and their numbers come straight from the paper. Sources marked **[canonical]** are standard citations given from the literature with DOI or Anthology links. Their formulas are standard textbook forms, but the numbers were **not** re-checked in this session. Before quoting a [canonical] number externally, check it against the original.

---

## Q1. Which deterministic extraction methods are accurate enough for educational concept tagging, and how do they compare with LLM/embedding methods?

### Takeaway

Unsupervised keyphrase extractors (TF-IDF, RAKE, TextRank, YAKE) are reproducible. They are good at _proposing candidate terms_, but their absolute accuracy is low: typical F1@10 is in the 0.1–0.3 range on standard keyphrase benchmarks. That is not enough for unsupervised _concept tagging_. The strongest deterministic pattern is: (1) a **fixed, human-curated concept list** (the syllabus), (2) deterministic linking of text and questions to that list using exact/fuzzy string match, then BM25, then embedding similarity with fixed thresholds, and (3) simple statistical relation cues such as RefD and textbook order. RefD reaches 60–77% accuracy on prerequisite pairs. For tagging questions to a fixed taxonomy, recent work finds frontier LLMs beat embedding similarity by a wide margin (about 86% F1 for GPT-4-turbo zero-shot). One 2025 study found that LLM-_generated_ KC models did worse than expert KC models and added extra labels. So use LLMs, if at all, as constrained classifiers onto a fixed list, not as free extractors.

### Cited Findings

**A1. Keyphrase / term extraction (candidate generation)**

- **TF-IDF** (baseline): score(t,d) = tf(t,d) · log(N / df(t)). Fully deterministic given a fixed corpus snapshot. Version the corpus and the tokenizer. YAKE's README reports that YAKE beats tf.idf on 100% of its benchmark datasets — [YAKE GitHub README, LIAAD](https://github.com/LIAAD/yake) [verified via search snippet]
- **RAKE**, Rose, Engel, Cramer & Cowley (2010), "Automatic Keyword Extraction from Individual Documents", in _Text Mining: Applications and Theory_, Wiley, ch. 1 — [DOI 10.1002/9780470689646.ch1](https://doi.org/10.1002/9780470689646.ch1) [canonical]. Algorithm:
  1. Split the text into candidate phrases at stopwords and phrase delimiters.
  2. Build a word co-occurrence graph within the candidates.
  3. Score each word: deg(w)/freq(w), where deg is the sum of co-occurrence counts.
  4. Score each phrase as the sum of its word scores, then take the top T (the paper uses T = one third of the number of graph words).
     Deterministic given a stoplist. Weaknesses: it is biased toward long phrases, and the stoplist choice dominates the results. YAKE's README reports YAKE beats RAKE on 100% of datasets — [LIAAD/yake](https://github.com/LIAAD/yake)
- **TextRank**, Mihalcea & Tarau (2004), EMNLP 2004 — [ACL Anthology W04-3252](https://aclanthology.org/W04-3252/) [canonical]. Algorithm:
  1. Keep only nouns and adjectives (POS filter).
  2. Build a co-occurrence graph with window N = 2..10.
  3. Run PageRank: S(Vi) = (1−d) + d · Σ_{j∈In(Vi)} S(Vj)/|Out(Vj)|, with d = 0.85, until convergence (threshold 0.0001).
  4. Take the top third of vertices and merge adjacent ones into multi-word phrases.
     The result is deterministic given the POS tagger version and the convergence threshold. On the 500N dataset, TextRank's maximum P@10 (0.265) slightly _exceeded_ YAKE's (0.251) in the ECIR-2018 comparison, so YAKE does not dominate everywhere — [summary of YAKE ECIR'18 comparison via search; secondary](https://www.academia.edu/99937030/A_Text_Feature_Based_Automatic_Keyword_Extraction_Method_for_Single_Documents)
- **YAKE!** Campos, Mangaravite, Pasquali, Jorge, Nunes & Jatowt. ECIR 2018 (short paper) and _Information Sciences_ 509:257–289 (2020) — [DOI 10.1016/j.ins.2019.09.013](https://doi.org/10.1016/j.ins.2019.09.013); code at [github.com/LIAAD/yake](https://github.com/LIAAD/yake) [verified: citation and README claim]. YAKE is single-document and needs no corpus. It uses five per-word features: casing (T_case), position (T_pos, the median sentence index), normalized frequency (T_freq), context relatedness (T_rel, left/right co-occurrence diversity), and sentence spread (T_diff). They combine as S(w) = (T_rel · T_pos) / (T_case + T_freq/T_rel + T_diff/T_rel). An n-gram keyword's score is S(kw) = Π S(w) / (TF(kw) · (1 + Σ S(w))). **Lower is better.** Near-duplicates are removed with a Levenshtein-distance threshold. The README claims YAKE outperforms tf.idf (100% of datasets), KP-Miner (55%), RAKE (100%), and TextRank (100%) on F1@10 across its benchmark collections — [LIAAD/yake README](https://github.com/LIAAD/yake). An independent 2023 comparison found LUHN and YAKE among the best unsupervised methods — [arXiv 2307.14005](https://arxiv.org/pdf/2307.14005) [search snippet]
- **KeyBERT** (embedding baseline), Grootendorst (2020), software — [github.com/MaartenGr/KeyBERT](https://github.com/MaartenGr/KeyBERT) [canonical]. Algorithm:
  1. Embed the document and the candidate n-grams with a sentence-transformer.
  2. Rank candidates by cosine(doc, candidate).
  3. Optionally diversify with Max Sum Similarity or MMR: argmax λ·sim(c,doc) − (1−λ)·max sim(c, selected).
     It is deterministic only if the model weights and tokenizer are pinned and inference runs on CPU or with deterministic kernels.
- **C-value / NC-value term extraction**, Frantzi, Ananiadou & Mima (2000), _Int. J. on Digital Libraries_ 3(2):115–130 — [DOI 10.1007/s007999900023](https://doi.org/10.1007/s007999900023) [canonical]. Candidates come from a linguistic filter, e.g. (Adj|Noun)+ Noun. For a candidate a:
  - If a is not nested in another term: C-value(a) = log2|a| · f(a).
  - Otherwise: C-value(a) = log2|a| · ( f(a) − (1/P(T_a)) Σ_{b∈T_a} f(b) ), where T_a is the set of longer candidates that contain a.
  - NC-value = 0.8·C-value + 0.2·Σ_b f_a(b)·weight(b). Context words b get weight(b) = t(b)/n, the fraction of terms that b appears next to.
    This method suits multi-word technical terms in textbooks. It is fully deterministic given the POS tagger.
- **Definition extraction (rule-based):** use lexico-syntactic patterns such as "X is a/an Y that…", "X is defined as…", "X refers to…", "we call X…", and Hearst-style "Y such as X". Feed the extracted (term, genus) pairs to the concept layer as is-a edges. _I did not fetch a primary benchmark for educational definition extraction in this session (see Gaps)._

**A2. Linking text/questions to a fixed syllabus concept list**

- **Recommended deterministic cascade.** This is the design pattern; each component is standard.
  1. Normalize text (casefold, lemmatize, unify Unicode, strip punctuation).
  2. Exact or alias match against a concept dictionary (canonical name plus curated synonyms) with a longest-match-first trie/Aho-Corasick scan.
  3. Fuzzy match (normalized Levenshtein or token-set ratio ≥ τ_fuzzy).
  4. **BM25** retrieval of concept descriptions: score(D,Q) = Σ_q IDF(q) · f(q,D)(k1+1) / ( f(q,D) + k1(1 − b + b|D|/avgdl) ), with k1 ∈ [1.2, 2.0] and b = 0.75 — Robertson & Zaragoza (2009), _Foundations and Trends in IR_ 3(4) — [DOI 10.1561/1500000019](https://doi.org/10.1561/1500000019) [canonical].
  5. Embedding cosine ≥ τ_emb with a margin rule (top1 − top2 ≥ δ). Otherwise mark the item "unlinked → human review".
     Version every τ and the model hash.
- **Embedding similarity vs LLM for KC tagging.** Tan, Wei & Kim (ICCE 2025) compared SBERT similarity with GPT-4o-mini for tagging math word problems to Common Core KCs. Embedding-based annotation underperforms LLM tagging, but combining the two improves it significantly — [ICCE 2025, APSCE library](https://library.apsce.net/index.php/ICCE/article/view/5574) [verified via search snippet; exact numbers not retrieved]
- **LLM zero-shot tagging.** Li et al. (2024), "Automate Knowledge Concept Tagging on Math Questions with LLMs", arXiv 2403.17281. GPT-4 reached about 0.88 accuracy zero-shot but only about 0.41 precision and 0.57 F1. Llama2-70B-Chat reached about 60%. Accuracy alone overstates performance when the labels are imbalanced — [arXiv 2403.17281](https://arxiv.org/abs/2403.17281) [verified via search snippet]
- **LLM with a demonstration retriever.** A knowledge-tagging system reports that GPT-4-turbo zero-shot reaches **85.9% F1** and "outperform[s] the non-LLM methods by a great margin". The baselines were embedding similarity and fine-tuned PLMs — [arXiv 2406.13885](https://arxiv.org/pdf/2406.13885) [verified via search snippet]
- **Multi-agent LLM tagging** uses S-BERT and text-embedding-3-small as baselines — [arXiv 2409.08406](https://arxiv.org/pdf/2409.08406) [search snippet; results not retrieved]
- **Counter-evidence: generating KC models with LLMs.** A 2025 study of 646 MCQs found that LLM-based simulated-textbook KC extraction "performed significantly worse than the expert-designed KC model" and "produced extraneous KC labels" — [arXiv 2511.09935](https://arxiv.org/pdf/2511.09935) [verified via search snippet]

**A3. Prerequisite cues from text**

- **RefD (Reference Distance)**, Liang, Wu, Huang & Giles, EMNLP 2015, pp. 1668–1674 — [ACL Anthology D15-1193](https://aclanthology.org/D15-1193/); [PDF](https://aclanthology.org/D15-1193.pdf) [verified, full text read].
  - Formula: RefD(A,B) = Σ_i r(c_i,B)·w(c_i,A) / Σ_i w(c_i,A) − Σ_i r(c_i,A)·w(c_i,B) / Σ_i w(c_i,B).
    - r(c,A) ∈ {0,1} indicates whether concept c refers to A (a Wikipedia link, a mention in a book, a citation).
    - w(c,A) weights how important c is to A.
  - Properties: RefD ∈ [−1,1], antisymmetric (RefD(A,B) = −RefD(B,A)), and irreflexive.
  - Decision rule:
    - B is a prerequisite of A if RefD > θ.
    - There is no relation if RefD ∈ [−θ, θ].
    - A is a prerequisite of B if RefD < −θ.
  - Weights: EQUAL sets w = 1 if c ∈ L(A), the links out of A. TFIDF sets w = tf(c,A)·log(N/df(c)).
  - **Thresholds:** θ = 0.05 was best on CrowdComp and 0.02 on the Course dataset. "A threshold between 0.02 and 0.1 yields a good performance."
  - **Accuracy:** On CrowdComp out-of-domain, average accuracy was 61.2 (TFIDF) and 60.0 (EQUAL) vs 60.4 for a MaxEnt classifier, with large variance across domains (50–74). On the Course dataset in-domain:
    - CS: accuracy 77.1, P 82.3, R 69.1, F1 75.1 (TFIDF) vs MaxEnt F1 66.1.
    - MATH: accuracy 73.9, F1 71.9 (EQUAL) vs MaxEnt F1 63.1.
  - The authors say domain variance comes from uneven Wikipedia coverage and noisy crowd labels.
- **Wikipedia link features plus a MaxEnt baseline**, Talukdar & Cohen (2012), BEA Workshop — [ACL Anthology W12-2037](https://aclanthology.org/W12-2037/) [canonical]. This is the CrowdComp dataset source used above, as cited in Liang et al. 2015 [verified via Liang et al.].
- **MOOC contextual features**, Pan et al., ACL 2017. They build semantic, contextual (video co-occurrence), and structural features such as "appears in earlier lectures", partly on top of RefD — [PDF](https://keg.cs.tsinghua.edu.cn/persons/jietang/publications/ACL17-Pan-et-al-Prerequisite-Relationship-MOOCs.pdf) [verified via search snippet]
- **Textbook-based prerequisite finding** uses textbook structure and order, with RefD as a Wikipedia-link baseline — [arXiv 2011.10337](https://arxiv.org/pdf/2011.10337) [verified via search snippet]
- **Deterministic textbook-order features** (design note, standard in that literature): first-mention position of each concept (chapter, section, offset); TOC order; "B is mentioned in A's section before A is defined"; and section containment (a subsection is a likely prerequisite-consumer of its parent's early concepts). A simple rule is: if pos_first(B) < pos_first(A) AND RefD_textbook(A,B) > θ, then propose B → A.

**A4. Q-matrix construction and validation**

- **Q-matrix** (Tatsuoka 1983, rule-space method, _J. Educational Measurement_ 20(4):345–354 — [DOI 10.1111/j.1745-3984.1983.tb00212.x](https://doi.org/10.1111/j.1745-3984.1983.tb00212.x) [canonical]): a binary items × attributes matrix. q_jk = 1 if item j requires attribute k. Deterministic construction means expert or rule tagging (the cascade in A2), followed by data-driven validation.
- **de la Torre (2008)**, "An empirically based method of Q-matrix validation for the DINA model", _J. Educational Measurement_ 45:343–362. It required identifying suspected misspecified entries a priori — [summary via bookdown CDM text](https://bookdown.org/mehdirajeb/CDM/q-matrix-validation-using-the-pvaf-method.html) [verified via search snippet]
- **de la Torre & Chiu (2016)**, "A general method of empirical Q-matrix validation", _Psychometrika_ 81(2):253–273 — [Cambridge Core](https://www.cambridge.org/core/journals/psychometrika/article/general-method-of-empirical-qmatrix-validation/678D0AF47D7F25FE8C5899AC12554690) [verified, listing]. Steps:
  1. Fit G-DINA with a provisional Q.
  2. For each item, compute the GDI ς² (the variance of success probabilities across the latent groups defined by a candidate q-vector).
  3. PVAF = ς²(candidate) / ς²(saturated q-vector).
  4. Pick the q-vector with **PVAF > 0.95 and the fewest 1s**.
     Implemented in the R package **Qval**, which also has the Wald and Hull methods — [Qval CRAN manual](https://www.stats.bris.ac.uk/R/web/packages/Qval/Qval.pdf); [Hull method postprint (Nájera et al.)](https://repositorio.comillas.edu/jspui/bitstream/11531/82865/1/202398125053938_Qhull_main_postprint.pdf) [verified via search listing]
- **Practical, non-psychometric validation** (from Gervet et al. 2020, below): on most datasets the expert-designed KC model added little predictive power. This argues for validating Q-matrices by held-out prediction lift: compare AFM/PFA with the Q-matrix against an item-only model — [JEDM 12(3)](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451) [verified]

**A5. Making LLM extraction reproducible (for comparison)**

- **Temperature 0 is not deterministic.** Atil et al., "Non-Determinism of 'Deterministic' LLM Settings", arXiv 2408.04667 (2024, revised 2025). They tested five LLMs on eight tasks with 10 runs each at T = 0 and found output still varies. They introduce TARr@N (raw-output agreement) and TARa@N (parsed-answer agreement). Parsed answers were much more stable than raw text but rarely 100% stable. They suspect co-mingled batching in inference servers. A later paper cites it as showing accuracy swings of up to 15% across identical runs — [arXiv 2408.04667](https://arxiv.org/abs/2408.04667) [verified via search snippet]
- **Reproducibility protocol** (derived from the above):
  1. Pin the model snapshot ID and the prompt hash.
  2. Set T = 0 and fix the seed where supported.
  3. Constrain output to a JSON schema whose `concept_id` is an enum of the fixed syllabus list.
  4. Reject and retry on schema failure.
  5. Run N = 3–5 times and take the majority vote per (item, concept). Record the agreement rate as a confidence field.
  6. **Cache the output** keyed by (input_hash, prompt_hash, model_id) and treat that cache as the source of truth, so replays never re-call the LLM.
  7. Report TARa@N on a validation set.

### Inferences

- With unsupervised keyphrase F1 in the tens of percent and RefD accuracy around 60–77%, deterministic extraction should _propose_, and a fixed syllabus list plus human review should _decide_. Concept tags on questions matter most for student modelling, and these are best produced by deterministic linking to a closed list, with optional LLM classification constrained to that list and cached.
- For prerequisite edges, deterministic cues (RefD over in-corpus mentions, textbook first-mention order) are good for ranking candidates, but expect noisy domain-dependent accuracy. Treat them as suggestions with a confidence score.

### Gaps

- I did not retrieve exact YAKE 2020 F1@10 tables per dataset, or a head-to-head of YAKE/TextRank vs KeyBERT vs LLMs _specifically on educational text_.
- I found no primary benchmark for rule-based definition extraction on textbooks in this session. Candidate sources to check are the DEFT corpus (SemEval-2020 Task 6) and the WCL dataset (Navigli & Velardi 2010).
- I did not retrieve exact accuracy figures from Tan et al. (ICCE 2025).

---

## Q2. Which interpretable student-state parameters predict next-answer correctness nearly as well as deep KT?

### Takeaway

A logistic regression over interpretable counts (Gervet et al.'s **Best-LR**: IRT ability and difficulty, plus per-KC log-scaled success and failure counts, plus total counts) matches or beats DKT and SAKT on small and moderate datasets: under about 1M interactions, or few learners per item and KC. It trails by roughly 0.01–0.06 AUC on large datasets. Elo with an uncertainty function is a cheap online approximation that gives nearly the same estimates as joint maximum likelihood. PFA-style Elo (PFAE) beat BKT and PFA in its original comparison.

### Cited Findings

**B1. Benchmark: Gervet, Koedinger, Schneider & Mitchell (2020), "When is Deep Learning the Best Approach to Knowledge Tracing?", _JEDM_ 12(3):31–54** — [article](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451); [PDF](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123); [code](https://github.com/theophilee/learner-performance-prediction) [verified, full text read]

- **Model formulas from the paper** (σ is the logistic function):
  - IRT/Rasch: σ(α_s − δ_q)
  - PFA: σ(Σ_{k∈KC(q)} β_k + γ_k c_{s,k} + ρ_k f_{s,k}), where c and f are the prior correct and wrong counts on KC k.
  - DAS3H: σ(α_s − δ_q + Σ_k β_k + Σ_k Σ_{w=0}^{W−1} θ_{k,2w+1} φ(c_{s,k,w}) − θ_{k,2w+2} φ(a_{s,k,w})), with φ(x) = log(1+x) and time windows {1/24, 1, 7, 30, ∞} days.
  - **Best-LR:** σ(α_s − δ_q + φ(c_s) + φ(f_s) + Σ_{k∈KC(q)} β_k + γ_k φ(c_{s,k}) + ρ_k φ(f_{s,k})). This is "PFA with rescaled count features, augmented with total counts features and IRT student ability and question difficulty parameters."
- **AUC results (Best-LR vs DKT vs SAKT vs PFA vs IRT):**
  - algebra05: Best-LR **0.831**, DAS3H 0.827, DKT 0.821, SAKT 0.801, PFA 0.769, IRT 0.768, BKT 0.621
  - bridge06: Best-LR **0.803**, DAS3H 0.791, DKT 0.790, SAKT 0.784, IRT 0.749, PFA 0.741
  - assistments09: Best-LR **0.772**, BKT+ 0.759, DKT 0.757, SAKT 0.756, PFA 0.724, IRT 0.692
  - assistments12: DKT **0.771**, Best-LR 0.751, DAS3H 0.740, SAKT 0.732, IRT 0.713, PFA 0.669
  - assistments17: DKT **0.770**, SAKT 0.722, Best-LR 0.714, BKT+ 0.710, IRT 0.681, PFA 0.619
  - statics: DKT **0.829**, Best-LR 0.819, SAKT 0.813, BKT+ 0.811, IRT 0.789, PFA 0.691
  - squirrel: DKT **0.772**, SAKT 0.771, Best-LR 0.765, DAS3H 0.746, IRT 0.733, PFA 0.614
  - spanish: Best-LR **0.863**, BKT+ 0.851, PFA 0.847, DKT 0.832, SAKT 0.831
- **What the paper concludes:**
  - Logistic regression "with the right set of features" leads on datasets of moderate size, or with a very large number of interactions per student. DKT leads on large datasets or where precise temporal order matters. BKT lags.
  - In a subsampling experiment on squirrel, Best-LR dominates below about **1 million interactions** and DKT takes over above that. Effective size is better measured as **learners per item and per KC** than as total interactions.
  - DAS3H time-window features "add no predictive power to logistic regression models", though a non-linear model can use them. On most datasets the expert-designed domain model (KC mapping) adds little predictive power.
  - **Calibration:** the best models are "severely biased on some datasets". Calibration plots binned by item-wise observed correctness show systematic bias outside the dense region, which hinders their use in adaptive policies and open learner models. Calibration plots binned by _predicted_ probability showed no bias.

**B2. Additional formulas**

- **PFA**, Pavlik, Cen & Koedinger (2009), AIED 2009 — [DOI 10.3233/978-1-60750-028-5-531](https://doi.org/10.3233/978-1-60750-028-5-531) [canonical]. logit p = Σ_k (β_k + γ_k s_{ik} + ρ_k f_{ik}). Interpretable parameters: β_k is KC easiness, γ_k is the gain per success, ρ_k is the gain per failure.
- **AFM (Additive Factors Model)**, Cen, Koedinger & Junker (2006), ITS 2006 — [DOI 10.1007/11774303_17](https://doi.org/10.1007/11774303_17) [canonical]. logit p_ij = θ_i + Σ_k q_jk (β_k + γ_k T_ik), where T_ik counts prior opportunities on KC k. It is the basis of DataShop learning curves and KC-model comparison.
- **LKT framework**, Pavlik, Eglington & Harrell-Williams (2021), "Logistic Knowledge Tracing: A Constrained Framework for Learner Modeling", _IEEE Trans. Learning Technologies_ 14(5):624–639, DOI 10.1109/TLT.2021.3128569 — [arXiv 2005.00869](https://arxiv.org/abs/2005.00869); [ERIC PDF](https://files.eric.ed.gov/fulltext/ED618076.pdf) [verified: abstract and citation]
  - It is a symbolic notation for building logistic models from component × feature pairs. Components include student, KC, and item. Features include intercept, linear and log success/failure counts, proportion correct, recency (power-law decay of time since last practice), exponential decay of past outcomes, and spacing.
  - The authors fit 12 models to 6 datasets and found no single best model. They avoid student fixed effects, using features that stand in for them, which makes cold start easier.
  - R package: [CRAN "LKT"](https://cran.r-project.org/package=LKT) [canonical].
- **Elo for students and items**, Pelánek (2016), "Applications of the Elo Rating System in Adaptive Educational Systems", _Computers & Education_, DOI 10.1016/j.compedu.2016.03.017 — [author PDF](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified, full text read]
  - Prediction: P(correct) = 1/(1 + e^{−(θ_s − d_i)}).
  - Updates: θ_s := θ_s + K(correct − P) and d_i := d_i + K(P − correct), with both initialized to 0.
  - For MCQ guessing with k options: P = 1/k + (1 − 1/k)·σ(θ − d).
  - Uncertainty function instead of a constant K: U(n) = a/(1 + b·n), where n is the number of prior answers. Recommended start: **a = 1, b = 0.05**, then tune by grid search. Earlier work used a constant K = 0.4.
  - Under adaptive item selection, the simple proportion-correct method gives poor difficulty estimates that do not improve with more students. Elo gives "nearly the same estimates as joint maximum likelihood".
  - **PFAE** uses separate K for correct and incorrect answers. In Papoušek et al. (2014) it had better predictive accuracy than both PFA and BKT, and adding timing information improved it further.
  - "More complex variants can improve performance, but the improvement is often small and may not be worth the increase in implementation complexity."
- **Glicko** (Glickman 1999) extends Elo with a per-player rating deviation, a Bayesian normal prior. Pelánek reports that principled Bayesian uncertainty is similar to U(n) = a/(1+bn) — [CAE-elo PDF](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]
- **Overview of the model family**, Pelánek (2017), "Bayesian knowledge tracing, logistic models, and beyond", _UMUAI_ 27:313–350 — [author PDF](https://www.fi.muni.cz/~xpelanek/publications/umuai-overview.pdf); [Springer](https://link.springer.com/10.1007/s11257-017-9193-2) [verified: listing]
- **IRT 2PL**: P = σ(a_i(θ_s − b_i)), where b is difficulty and a is discrimination. Item discrimination can be monitored deterministically with the point-biserial or item-rest correlation. Rasch (1PL) is Elo's functional form, per Pelánek (2016) [verified].
- **DASH** (Difficulty, Ability, Student History), Lindsey, Shroyer, Pashler & Mozer (2014), _Psychological Science_ 25(3) — [DOI 10.1177/0956797613504302](https://doi.org/10.1177/0956797613504302) [canonical]. logit p = a_s − d_i + Σ_w θ_{1w} log(1 + c_{s,i,w}) − θ_{2w} log(1 + n_{s,i,w}) over expanding time windows. **DAS3H** (Choffin et al., EDM 2019 — [arXiv 1905.06873](https://arxiv.org/abs/1905.06873) [canonical]) extends it to multiple KCs. Its exact form is the DAS3H formula above [verified via Gervet].
- **Response time**: van der Linden (2006), "A lognormal model for response times on test items", _J. Educational and Behavioral Statistics_ 31(2):181–204 — [DOI 10.3102/10769986031002181](https://doi.org/10.3102/10769986031002181) [canonical]. ln T_ij ~ N(β_i − τ_j, 1/α_i²), where β_i is item time intensity, τ_j is person speed, and α_i is item time discrimination. The hierarchical speed–accuracy framework (van der Linden 2007, _Psychometrika_ 72:287–308) links θ and τ. A deterministic feature is the standardized log-RT residual z = α_i(ln t − (β_i − τ_j)). Pelánek notes that problem-solving times are log-normal and that timing improves Elo/PFAE predictions — [CAE-elo PDF](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]

**B3. Mastery, streaks, calibration**

- **BKT mastery threshold**: Corbett & Anderson (1994), _UMUAI_ 4:253–278 — [DOI 10.1007/BF01099821](https://doi.org/10.1007/BF01099821) [canonical]. P(L) ≥ 0.95 declares mastery. The posterior update after an answer is P(L|correct) = P(L)(1−S) / [P(L)(1−S) + (1−P(L))G], and then P(L) := P(L|obs) + (1 − P(L|obs))·T.
- **N-consecutive-correct (NCC)** is the common rule of thumb, e.g. 3-in-a-row in ASSISTments. Kelly, Wang, Thompson & Heffernan (EDM 2015), "Defining Mastery: Knowledge Tracing Versus N-Consecutive Correct Responses", compare it with BKT [canonical; not opened]. Pelánek & Řihák analyse mastery criteria such as EMA thresholds [canonical; not opened]. A deterministic alternative is the exponential moving average: m := (1−λ)m + λ·correct, mastered if m ≥ τ.
- **Brier score**, Brier (1950), _Monthly Weather Review_ 78(1):1–3 — [DOI 10.1175/1520-0493(1950)078<0001:VOFEIT>2.0.CO;2](<https://doi.org/10.1175/1520-0493(1950)078%3C0001:VOFEIT%3E2.0.CO;2>) [canonical]. BS = (1/N) Σ (p_t − o_t)². It applies (a) to the _model_'s predicted p, and (b) to the _learner_'s stated confidence c_t per concept. **Overconfidence index** = mean(c_t) − mean(o_t) per concept. Positive means overconfident.
- **Calibration matters downstream**: Gervet et al. show that AUC is rescaling-invariant, so it cannot detect calibration problems. A policy built on a biased model "is of limited value, if not downright harmful" — [JEDM PDF](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123) [verified]

**B4. Deterministic propagation along prerequisite edges**

- **Knowledge Space Theory**, Doignon & Falmagne (1985), _Int. J. Man-Machine Studies_ 23:175–196 — [DOI 10.1016/S0020-7373(85)80031-6](<https://doi.org/10.1016/S0020-7373(85)80031-6>) [canonical]. A _surmise relation_ (a quasi-order) "b ≼ a" means mastery of a implies mastery of b. Two deterministic propagation rules follow:
  - Correct on a → raise evidence for all b ≼ a (prerequisites).
  - Incorrect on b → lower evidence for all a with b ≼ a (dependents).
- **Partial credit rule** (design pattern): Δevidence(prereq) = λ^d · Δevidence(target), with decay λ ∈ (0,1) per edge hop d, capped at a maximum depth. Use separate λ⁺ for successes (flows down to prerequisites) and λ⁻ for failures (flows up to dependents). Keep propagated evidence in a _separate_ field from direct evidence so it is auditable.

### Inferences

- A good default parameter set: per (student, concept), store φ(successes), φ(failures), total φ(c_s), φ(f_s), item difficulty d_i (Elo or proportion correct with shrinkage), student ability θ_s (Elo), last-seen timestamp, and an EMA. Feed Best-LR-style logistic weights fit offline. Expect AUC within about 0.00–0.06 of DKT at Retently-scale data, which will almost certainly be under 1M interactions per course.
- Fit the weights offline with frozen versions and keep the per-event updates closed-form (Elo/EMA). That gives both online behaviour and replayability.

### Gaps

- I did not fetch exact AUC numbers for LKT's 12-model comparison or for Papoušek et al. 2014 PFAE.
- I did not verify Kelly et al. 2015 or the Pelánek & Řihák mastery-criteria results in this session.
- There are no benchmark numbers for learner-confidence calibration indices (overconfidence) as predictors.
- I found no published head-to-head of graph-propagated evidence vs no propagation for prediction.

---

## Q3. How should parameters be defined so they are reproducible, versionable, and replayable from an event log?

### Takeaway

Make every learner parameter a **pure fold over an append-only event log**: state_{t+1} = f_version(state_t, event_t, config_version). Use closed-form incremental updates (counts, Elo, EMA, BKT posterior) rather than refits. Keep any offline-fitted coefficients (LR weights, item difficulties) as **versioned, immutable artifacts**. This design is implied by how the cited models are defined: as functions of prior counts and timestamps only.

### Cited Findings

- PFA, Best-LR, and DAS3H features are defined entirely from counts of _prior_ correct and incorrect attempts per student and KC, total counts, and time windows. That makes them computable by a deterministic left-to-right scan of a timestamped log — [Gervet et al. 2020](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123) [verified]
- Elo updates use only the current estimate, the outcome, and n (the answer count for U(n)). They suit online updating, unlike JMLE, which needs a global refit — [Pelánek 2016](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]
- LKT specifies models as a constrained symbolic list of (component, feature) pairs. That makes a model spec a small, hashable config — [Pavlik et al. 2021 arXiv](https://arxiv.org/abs/2005.00869) [verified]
- LLM-derived tags are not reproducible even at T = 0, so cache them as events and never recompute them during replay — [Atil et al. arXiv 2408.04667](https://arxiv.org/abs/2408.04667) [verified]

### Inferences (design rules)

1. **The event log is the source of truth**: `answer(event_id, ts, student, item, correct, rt_ms, confidence, client_version)`, `tag(item, concept, method, method_version, score)`, `edge(a, b, type, method_version, score)`.
2. **The parameter spec is data**: `{param_id, version, formula, constants (e.g., a=1, b=0.05, λ=0.5, θ_RefD=0.05, τ_emb=0.6), feature list}`, content-hashed.
3. **Write updates as pure functions** with no wall-clock reads (use event.ts), no randomness, and fixed float precision. Order is by (ts, event_id) for deterministic tie-breaks.
4. **Snapshot plus replay**: periodically checkpoint the state with (spec_hash, last_event_id). A new spec version is replayed from genesis in shadow and compared before promotion.
5. **Time-relative features** such as recency, overdue, and exam proximity are computed at _query time_ from a supplied `now`, never stored. That keeps recommendations replayable.
6. **Offline-fit coefficients** (Best-LR weights, item difficulties) are frozen artifacts with a training-data cutoff event_id. Evaluate them with forward-chaining (time-split) validation.

### Gaps

- I found no academic paper formally specifying event-sourced learner-model reproducibility. The rules above are engineering inference from the model definitions.

---

## Q4. What are documented failure modes of purely deterministic approaches?

### Takeaway

The documented failures are: low absolute accuracy and domain variance in unsupervised extraction and RefD; KC models that add little predictive value; poor proportion-correct estimates under adaptive item selection; LR's inability to exploit fine temporal order and cross-KC signal at scale; calibration bias at the extremes; and hand-picked thresholds such as NCC and 0.95 that are arbitrary.

### Cited Findings

- **Domain variance in RefD**: out-of-domain accuracy ranged roughly 50–74% across five domains. The authors attribute this to uneven Wikipedia link coverage and noisy crowd labels — [Liang et al. 2015](https://aclanthology.org/D15-1193/) [verified]
- **Threshold sensitivity in RefD**: the optimal θ differed between datasets (0.05 vs 0.02) — [Liang et al. 2015](https://aclanthology.org/D15-1193/) [verified]
- **No method dominates in keyphrase extraction**: TextRank had the higher P@10 than YAKE on 500N in one comparison — [secondary summary](https://www.academia.edu/99937030/A_Text_Feature_Based_Automatic_Keyword_Extraction_Method_for_Single_Documents)
- **Proportion-correct difficulty fails under adaptive selection** and does not improve with more students. Use Elo or JMLE instead — [Pelánek 2016](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]
- **Constant K in Elo**: a small K converges too slowly and a large K is unstable, overweighting the last few attempts — [Pelánek 2016](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]
- **LR underfits large data**: DKT overtakes Best-LR above about 1M interactions. LR uses temporal order only through coarse windows, and uses information from other KCs only through confounded total counts. On assistments17, DKT restricted to a single KC still beat Best-LR (0.744 vs 0.714) — [Gervet et al. 2020](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123) [verified]
- **Expert KC models often add little predictive power**, and time-window features add nothing to linear models — [Gervet et al. 2020](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451) [verified]
- **Calibration bias** at the extremes of item difficulty, in both Best-LR and DKT — [Gervet et al. 2020](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123) [verified]
- **No single LKT model is best** across 6 datasets, so feature choice is context-dependent — [Pavlik et al. 2021](https://arxiv.org/abs/2005.00869) [verified]
- **LLM failure modes for comparison**: extra or extraneous KC labels — [arXiv 2511.09935](https://arxiv.org/pdf/2511.09935); high accuracy but low precision and F1 under label imbalance — [arXiv 2403.17281](https://arxiv.org/abs/2403.17281); run-to-run variation at T = 0 — [arXiv 2408.04667](https://arxiv.org/abs/2408.04667) [verified via snippets]
- **Q-matrix misspecification**: de la Torre (2008) required suspected errors to be named a priori. The 2016 GDI/PVAF method relies on a fitted G-DINA model and a 0.95 cut-off — [bookdown CDM](https://bookdown.org/mehdirajeb/CDM/q-matrix-validation-using-the-pvaf-method.html) [verified via snippet]

### Inferences

- Thresholds such as θ_RefD, τ_emb, mastery 0.95, NCC = 3, and Elo a/b should be **validated per course** with replay-based grid search, not hard-coded once.
- When deterministic propagation along wrongly inferred prerequisite edges is compounded, it can spread errors. Cap depth, decay per hop, and gate edges by confidence.

### Gaps

- I found no direct study quantifying error propagation from noisy prerequisite graphs into recommendation quality.

---

## (C) Rule-based recommendation using these parameters (supplementary to Q1–Q4)

### Takeaway

Knowledge-space **outer fringe**, plus mastery-threshold gating over prerequisites, plus a transparent weighted priority score, plus a published spaced-repetition rule, gives a fully interpretable policy. Elo-based adaptive practice shows that simple models work in deployed systems. I found **no** rigorous head-to-head showing that simple rule policies match RL or complex policies on learning outcomes (see Gaps).

### Cited Findings and formulas

- **Outer fringe** (KST): for knowledge state K in structure 𝒦, the outer fringe is K^O = {q ∉ K : K ∪ {q} ∈ 𝒦}, the items the learner is "ready to learn". The inner fringe is K^I = {q ∈ K : K \ {q} ∈ 𝒦}. This is the basis of ALEKS — Doignon & Falmagne (1985) [DOI 10.1016/S0020-7373(85)80031-6](<https://doi.org/10.1016/S0020-7373(85)80031-6>); Falmagne & Doignon (2011), _Learning Spaces_, Springer [DOI 10.1007/978-3-642-01039-2](https://doi.org/10.1007/978-3-642-01039-2) [canonical]
- **Gating rule** (deterministic equivalent): eligible(c) ⇔ mastery(c) < τ_m AND ∀p ∈ prereq(c): mastery(p) ≥ τ_gate, with τ_gate optionally below τ_m (e.g., 0.8 vs 0.95).
- **Elo-driven item selection** in adaptive practice targets a desired success rate by choosing items where P(correct) is close to the target. It is "suitable mainly for adaptive practice or low stakes" settings, and needs no expert input for implementation — [Pelánek 2016](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]; see also the [UMUAI 2017 adaptive-practice paper](https://www.fi.muni.cz/~xpelanek/publications/umuai-adaptive-practice.pdf) [verified listing]
- **Priority score** (matching Retently's existing ranker): priority(c) = w1·overdue_pressure + w2·exam_proximity + w3·misconception_flag + w4·(1 − mastery) + w5·(1 − coverage). Suggested definitions:
  - overdue_pressure = min(1, (now − due)/interval)
  - exam_proximity = exp(−days_to_exam/τ)·exam_weight(c)
  - misconception_flag ∈ {0,1}, from repeated identical wrong answers
  - mastery from the Best-LR/Elo/EMA predictions above
  - coverage = fraction of the concept's items attempted
    Weights are versioned config. Emit per-feature contributions for explanation.
- **Spaced repetition rules**:
  - SM-2 (Woźniak): I1 = 1, I2 = 6, I_n = I_{n−1}·EF, with EF' = EF + (0.1 − (5−q)(0.08 + (5−q)·0.02)) and EF ≥ 1.3 — [SuperMemo SM-2 description](https://super-memory.com/english/ol/sm2.htm) [canonical]
  - Half-Life Regression (Settles & Meeder, ACL 2016): p = 2^{−Δ/h}, h = 2^{Θ·x}, with x including counts of correct and incorrect answers — [ACL Anthology P16-1174](https://aclanthology.org/P16-1174/) [canonical]
  - FSRS / SSP-MMC (Ye, Su & Cao, KDD 2022) — [DOI 10.1145/3534678.3539081](https://doi.org/10.1145/3534678.3539081) [canonical]
  - The deterministic rule: schedule a review when predicted recall falls to the target retention R* (e.g., 0.9).
- **Evidence that simple ≈ complex (for prediction, not policy)**: Best-LR ≥ DKT on 4 of 8 datasets, and within 0.06 AUC on the rest — [Gervet 2020](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/451/123). Elo + U(n) gives nearly JMLE-quality estimates, and complex variants give "often small" improvements — [Pelánek 2016](https://www.fi.muni.cz/~xpelanek/publications/CAE-elo.pdf) [verified]

### Gaps

- I did not retrieve RCT-level evidence comparing rule-based recommendation policies with RL or deep policies on learning gains. Candidates to check: Doroudi, Aleven & Brunskill (2019), "Where's the Reward?", _IJAIED_, and the ALEKS efficacy studies.
- I did not verify FSRS benchmark numbers against SM-2 or HLR.
