# Using a learner knowledge graph to recommend what to learn or teach next

Scope: Knowledge Space Theory (KST) and ALEKS fringes; Zone of Proximal Development (ZPD) bandits (ZPDES); learning-path recommendation on concept graphs (CSEAL, SRC, GEHRL, surveys); reinforcement learning (RL) for pedagogical policies; spaced-repetition scheduling as control or RL (MEMORIZE, Reddy et al., SSP-MMC); information-maximising item selection (computerized adaptive testing (CAT), Fisher information, BOBCAT, NCAT); and multi-objective scheduling.

Retently context: a concept graph with prerequisites, per-student mastery, per-item FSRS memory, a daily time budget and exam dates. It needs a "teaching engine" that recommends concepts whose prerequisites are mastered.

Labels used in these notes:

- **Verified** means I opened a primary page or the paper text, or a search returned the bibliographic record.
- **(from the paper; not re-verified this session)** marks formulas I stated from the cited paper but did not re-check in this session. The report writer should treat those as needing a check.

---

## How is the "ready to learn" frontier formally defined (KST outer fringe), and how is it computed efficiently?

### Takeaway

In KST the "ready to learn" set is the **outer fringe** of the student's knowledge state K. It is every item q not in K such that K ∪ {q} is also a feasible state.

When the feasible states are exactly the down-sets of a prerequisite partial order, which is Retently's case (a DAG of AND-prerequisites), the outer fringe reduces to "unmastered concepts whose prerequisites are all mastered." That can be maintained incrementally in O(out-degree) per mastery change.

ALEKS uses exactly this mechanism at a scale of 4–5 million students per year. About 81–94% of the items students pick from their outer fringe are learned successfully.

### Cited Findings

**Core definitions (KST)**

- KST was introduced by Doignon & Falmagne (1985) as a combinatoric and probabilistic model of knowledge assessment.
  - Reference: Doignon, J.-P. & Falmagne, J.-Cl. (1985), "Spaces for the assessment of knowledge," _Int. J. Man-Machine Studies_ 23:175–196. This reference is cited inside the ALEKS paper.
  - — [Cosyn, Uzun, Doble, Matayoshi, "A practical perspective on knowledge space theory: ALEKS and its data," preprint submitted to _J. Mathematical Psychology_ (Oct 2020; published 2021)](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Outer fringe**, verbatim: "The outer fringe of a state K is the set of items q not in K such that K∪{q} is also a knowledge state. The outer fringe of a student's state may be thought of as the set of items the student is 'ready to learn.'" — [Cosyn et al. 2020/21](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Inner fringe**: the items q in K such that K \ {q} is still a state, i.e. the student's "high points." In a learning space, as in ALEKS, the state is completely determined by the pair (inner fringe, outer fringe) (their Theorem A.2). — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf); [Wikipedia: Knowledge space](https://en.wikipedia.org/wiki/Knowledge_space)
- **Math summary (standard KST, from Falmagne & Doignon, _Learning Spaces_, Springer 2011)**:
  - Domain Q; knowledge structure 𝒦 ⊆ 2^Q with ∅, Q ∈ 𝒦.
  - Fringes: K^O = {q ∈ Q∖K : K∪{q} ∈ 𝒦} and K^I = {q ∈ K : K∖{q} ∈ 𝒦}.
  - A **learning space** satisfies two axioms:
    - (L1) _learning smoothness_: if K ⊂ L are states, there is a chain K = K₀ ⊂ K₁ ⊂ … ⊂ K_p = L with |K_i∖K_{i−1}| = 1.
    - (L2) _learning consistency_: if K ⊆ L, K∪{q} ∈ 𝒦 and q ∉ L, then L∪{q} ∈ 𝒦.
  - Learning spaces are equivalent to antimatroids or well-graded union-closed families.
  - Source: [Falmagne & Doignon / Eppstein et al., "Knowledge Spaces and Learning Spaces" (arXiv 1511.06757)](https://arxiv.org/pdf/1511.06757). Axiom wording is from the cited paper; not re-verified this session.
- **Prerequisite DAG special case**: when 𝒦 is closed under both union and intersection (a _quasi-ordinal_ space), Birkhoff's theorem gives a one-to-one correspondence with a surmise (prerequisite) quasi-order. States are the down-sets, so q ∈ K^O ⇔ q ∉ K and every prerequisite of q is in K.
  - "Layers" of a state generalise the fringe to the nth-fringe when the space is defined by a partial order. — [Cosyn et al. §2, citing Doble et al. 2019](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
  - The quasi-ordinal equivalence is standard KST (Falmagne & Doignon 2011, Ch. 3). I did not re-verify it from the primary text this session.

**Efficient computation**

- **Learning sequences.** Eppstein, "Learning Sequences" (arXiv 0803.4030, 2008; chapter in Falmagne, Albert, Doble, Eppstein & Hu (eds.), _Knowledge Spaces: Applications in Education_, Springer 2013, pp. 287–304) describes the algorithms used in ALEKS. A learning space is represented by a small family of learning sequences (basic words of an antimatroid). This allows fast generation of consistent states, projections and decomposition. — [arXiv 0803.4030](https://arxiv.org/pdf/0803.4030); [Eppstein publications page](https://ics.uci.edu/~eppstein/pubs/edu.html)
- **Projection and partitioning at scale.** ALEKS works on the _projection_ of the full structure onto the items an instructor selects. For most ALEKS structures there are "too many states" to enumerate, so assessment uses a partitioning/projection algorithm (§8.8 of Falmagne et al. 2013). — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)

**How ALEKS uses the fringe**

- **Learning loop.** Initial assessment → compute outer fringe → the student _chooses_ an item from a graphical list of outer-fringe items ("pie") → practice with feedback → if performance is good enough, the item is provisionally added to K → recompute the fringe.
  - After a set amount of time or number of items, a **progress assessment** re-estimates K, which acts as retrieval practice. — [Cosyn et al. §1.2, §3](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Assessment as Bayesian search.**
  - Start from a prior over states. Ask the item whose "likelihood" (the summed probability of states containing it) is close to 0.5, i.e. a half-split. Multiplicatively update state probabilities after each answer.
  - Stop when one state has very high probability. The formal rule is Def. 13.4.4 in Falmagne & Doignon 2011.
  - Courses contain up to roughly 600 items, and the "I don't know" option exists for efficiency. — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Evidence that the fringe is well calibrated** (2016–2019 learning attempts):

  | Course           | Learning attempts | Success rate for outer-fringe items |
  | ---------------- | ----------------- | ----------------------------------- |
  | Sixth-Grade Math | 38.9M             | 0.809                               |
  | Algebra I        | 21.8M             | 0.841                               |
  | College Algebra  | 15.7M             | 0.943                               |
  - For Algebra I, the median per-item success is 0.863, 92.4% of the 500 most-used items have success ≥ 0.70, and 14 items fall below 0.60.
  - The authors attribute low-success items partly to "deficiency of the knowledge structure," meaning the item may not truly belong in the fringe. — [Cosyn et al. Table 4, §3.1](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)

- **Retention by depth.** Retention depends monotonically on an item's _inner layer_, i.e. how deep it sits under later-learned material.
  - Inner layer 1 drops steeply and levels off at a correct rate of about 0.6. Layer 2 ends at about 0.67. Layers ≥ 5 are nearly flat at about 0.8.
  - The authors read this as reinforcement from material that builds on the item. — [Cosyn et al. §3.2](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Simple response model.** The data question the basic local independence model (BLIM), which uses only per-item careless-error and lucky-guess rates. The probability of a correct answer depends on the item's layer relative to the state and is fit by a sigmoid with about 3 parameters. — [Cosyn et al. §4](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Reliability.** A related reliability study of KST assessment: [Doble, Matayoshi, Cosyn, Uzun, Karami (2019), _IJAIED_, doi 10.1007/s40593-019-00176-0](https://link.springer.com/doi/10.1007/s40593-019-00176-0)

### Inferences

- **Fringe computation for Retently.** With AND-prerequisites on a DAG, keep for each concept a counter of unmastered prerequisites. The frontier is {c unmastered : counter(c) = 0}.
  - Mastering or forgetting a concept updates only its children's counters, so the cost is O(out-degree).
  - There is no need for ALEKS-scale state enumeration, which is only required when OR-prerequisites (surmise systems / antimatroids that are not intersection-closed) or Bayesian assessment over whole states is needed.
- **Use a soft frontier.** Retently's mastery is probabilistic and decays under FSRS. "Prerequisite mastered" should be a threshold on mastery _and_ current retrievability, e.g. P(mastered) ≥ τ and R_FSRS ≥ ρ, possibly with hysteresis.
  - Otherwise items leave and re-enter the frontier as memory decays (mirroring ALEKS's progress assessments that can _remove_ items from K).
- **Design hints from ALEKS.**
  - Letting the student choose among frontier items is ALEKS's design, and the ZPDES RCT below found choice helps within an adaptive frontier.
  - Inner-layer depth predicts retention, which argues for reviewing shallow (inner-fringe) items more than deeply-built-upon ones.
  - Per-concept "fringe success rate" is a cheap diagnostic for wrong prerequisite edges.

### Gaps

- I did not retrieve the exact published citation (volume and article number) for Cosyn et al. in _J. Math. Psych._ (2021). The PDF is the preprint.
- I did not open Falmagne & Doignon 2011 directly. The L1/L2 axiom statements above come from knowledge of the cited sources.
- There is no independent large multi-site RCT of ALEKS's fringe-based sequencing itself (see the next section).

---

## What algorithms choose the next item or concept (bandits, RL, information-theoretic, heuristics), and what evidence shows learning gains in real students?

### Takeaway

Four families exist:

1. Graph-constrained heuristics (the KST fringe, as in ALEKS).
2. Learning-progress bandits restricted to a ZPD frontier (ZPDES). These have the best real-student RCT evidence among ML approaches: 265 children, beating an expert curriculum.
3. Deep RL / actor-critic learning-path recommenders on concept graphs (CSEAL, SRC, GEHRL). These are evaluated almost entirely in simulators or offline logs.
4. Information-maximising selection from CAT (Fisher information, BOBCAT, NCAT), which optimises _measurement_, not learning.

Doroudi et al.'s review finds RL policies beat baselines in a bit over half of studies, mostly when constrained by learning-science theory.

### Cited Findings

**Bandits: ZPDES / RiARiT**

- **Citation.** Clement, Roy, Oudeyer & Lopes, "Multi-Armed Bandits for Intelligent Tutoring Systems," _J. Educational Data Mining_ 7(2):20–48 (2015). Open PDF: [arXiv 1310.3174](https://arxiv.org/pdf/1310.3174); [HAL](https://hal.archives-ouvertes.fr/hal-00913669).
  - ZPDES = "Zone of Proximal Development and Empirical Success." It uses very little domain knowledge and selects activities by empirically estimated _learning progress_ inside a ZPD that expands as activities are mastered.
  - RiARiT is a second variant that uses a student-competence model. Earlier version: EDM 2014. — [arXiv abs](https://arxiv.org/abs/1310.3174)
- **Math (from the paper; not re-verified this session).**
  - Each activity a's reward is learning progress: the recent success rate minus the older success rate over a sliding window, r_a = mean(success_{t−d/2..t}) − mean(success_{t−d..t−d/2}).
  - Activities are sampled ∝ weights w_a updated as w_a ← β·w_a + η·r_a, mixed with ε-uniform exploration.
  - New activities enter the ZPD when their parent activity's success exceeds a threshold, i.e. a prerequisite graph over activities, and leave it when mastered.
- **RCT.** Clément, Sauzéon, Roy & Oudeyer, "Improved Performances and Motivation in Intelligent Tutoring Systems: Combining Machine Learning and Learner Choice" (arXiv 2402.01669, 2024, rev. 2025).
  - Field RCT with 265 children aged 7–8.
  - ZPDES improved learning performance and learning experience versus a hand-designed curriculum.
  - Adding (non-difficulty) learner choice to ZPDES raised intrinsic motivation and further improved learning. Adding choice to a fixed linear curriculum _hurt_ learning.
  - The abstract reports no numeric effect sizes. — [arXiv 2402.01669](https://arxiv.org/abs/2402.01669)
- **Extension.** Hierarchical multi-armed bandits for tutoring concepts and problems of varying difficulty concurrently: [arXiv 2408.07208](https://arxiv.org/pdf/2408.07208)

**Learning-path recommendation on concept graphs (deep RL)**

- **CSEAL.** Liu, Tong, Wu, Chen, Lv & Chen, "Exploiting Cognitive Structure for Adaptive Learning," _KDD 2019_.
  - Uses an RNN knowledge tracer for the state, and "Cognitive Navigation" on the knowledge structure, which restricts candidates to logically valid next concepts and prunes the action space.
  - The learning path is an MDP solved with actor-critic.
  - Evaluated against 7 baselines on two _simulators_ (KSS, KES) and against human experts. — [arXiv 1905.12470](https://arxiv.org/pdf/1905.12470)
- **SRC.** Chen et al., "Set-to-Sequence Ranking-Based Concept-Aware Learning Path Recommendation," _AAAI 2023_ 37(4):5027–5035.
  - A concept-aware encoder plus an attention decoder toward a target concept, trained by policy gradient.
  - An auxiliary knowledge-tracing module estimates per-concept learning effects to stabilise training.
  - Uses 2 public datasets and 1 industrial dataset. — [AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/25630); [arXiv 2306.04234](https://arxiv.org/pdf/2306.04234)
- **GEHRL.** Li et al., "Graph Enhanced Hierarchical Reinforcement Learning for Goal-oriented Learning Path Recommendation," _CIKM 2023_, pp. 1318–1327.
  - A high-level agent picks sub-goals among goal concepts. A low-level agent recommends items to achieve each sub-goal.
  - A graph-based candidate selector restricts the low-level action space using the sub-goal and the knowledge graph.
  - Reported state of the art on 3 _simulators_. — [PDF](https://simonlqy.github.io/assets/papers/gehrl-cikm2023.pdf); [DBLP](https://dblp.org/rec/conf/cikm/LiXYSR0CT023.html)
- **Survey.** Wu, Cao, Li, Cui, Qian, Jiang & Zhang, "A Comprehensive Exploration of Personalized Learning in Smart Education: From Student Modeling to Personalized Recommendations" (arXiv 2402.01666 v2; accepted at _Frontiers of Computer Science_).
  - Covers studies from Jan 2017 to Apr 2025 on student modeling and recommendation, including path recommendation. — [arXiv](https://arxiv.org/abs/2402.01666v2)
- **Related.** Knowledge-graph-in-education systematic review: [Abu-Salih & Alotaibi 2024, _Heliyon_ (PMC10847940)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10847940/).
  - KnowLP (AAAI 2026) combines prerequisite and similarity relations to address "blocked learning." — [AAAI PDF](https://ojs.aaai.org/index.php/AAAI/article/download/38479/42441)
  - UniER (2026) is a unified benchmark for item-level and path-level exercise recommendation. — [arXiv 2605.16750](https://arxiv.org/pdf/2605.16750)

**RL for pedagogical policies**

- **Review.** Doroudi, Aleven & Brunskill, "Where's the Reward? A Review of Reinforcement Learning for Instructional Sequencing," _IJAIED_ 29(4):568–620 (2019).
  - Reviews RL sequencing work back to the 1960s.
  - In a bit over half of the reviewed studies, RL-induced policies significantly outperformed baselines.
  - RL has been most successful when constrained by cognitive-psychology and learning-sciences theory. — [doi 10.1007/s40593-019-00187-x](https://dx.doi.org/10.1007/s40593-019-00187-x); open thesis version: [Doroudi CMU-CS-19-110](https://www.csd.cmu.edu/sites/default/files/phd-thesis/CMU-CS-19-110.pdf)
- **Deep RL tutor.** Reddy, Levine & Dragan, "Accelerating Human Learning with Deep Reinforcement Learning" (2017; NeurIPS 2017 workshop).
  - Frames teaching as a POMDP and learns a model-free review-scheduling policy with TRPO.
  - Evaluation was against simulated student models: exponential forgetting, half-life regression, generalised power law (my recollection; I did not open the PDF).
  - Code: [rddy/deeptutor](https://github.com/rddy/deeptutor); PDF: [siddharth.io/files/deep-tutor.pdf](https://siddharth.io/files/deep-tutor.pdf)

**Information-maximising selection (CAT)**

- **Classic IRT CAT (standard; from the cited papers).**
  - 2PL: P_j(θ) = σ(a_j(θ − b_j)).
  - Fisher information: I_j(θ) = a_j² P_j(θ)(1 − P_j(θ)).
  - Select j* = argmax_j I_j(θ̂_t), so the item difficulty matches the current ability estimate (P ≈ 0.5). The KL-information variant is also used.
  - ALEKS's "likelihood ≈ 0.5" half-split rule is the KST analogue. — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **BOBCAT.** Ghosh & Lan, "BOBCAT: Bilevel Optimization-Based Computerized Adaptive Testing," _IJCAI 2021_, pp. 2410–2417.
  - Bilevel meta-learning. The outer level learns the response model and a data-driven question-selection policy. The inner level adapts to each student.
  - The objective is predicting held-out responses.
  - Outperforms CAT baselines in test length on 5 datasets and is model-agnostic. — [IJCAI](https://www.ijcai.org/proceedings/2021/332); [arXiv 2108.07386](https://arxiv.org/abs/2108.07386); code [github.com/arghosh/BOBCAT](https://github.com/arghosh/BOBCAT)
  - Constrained extension C-BOBCAT trades accuracy against item exposure and overlap. — [arXiv 2305.18312](https://arxiv.org/pdf/2305.18312)
- **NCAT.** Zhuang, Liu, Huang, Li, Shen & Ma, "Fully Adaptive Framework: Neural Computerized Adaptive Testing for Online Education," _AAAI 2022_ 36(4):4734–4742.
  - CAT as RL, with an attentive neural policy learned from real response logs. — [AAAI](https://ojs.aaai.org/index.php/AAAI/article/view/20399); [PDF](https://cdn.aaai.org/ojs/20399/20399-13-24412-1-2-20220628.pdf)

**Evidence in real students**

| System                              | Evidence                                                                                                     | Strength                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| ZPDES                               | 265-child RCT                                                                                                | Strongest independent ML-sequencing RCT found                            |
| ALEKS                               | Some RCTs (Tennessee middle school; Memphis after-school, Craig et al.) plus many quasi-experimental studies | Vendor-associated or small; IES Algebra-1 RCT listed but no result found |
| CSEAL / SRC / GEHRL / NCAT / BOBCAT | Simulators or offline data only                                                                              | No live trials found                                                     |
| Lindsey et al. 2014                 | Classroom deployment                                                                                         | Next section                                                             |

- ALEKS sources: [McGraw Hill exec summary](https://www.mheducation.com/content/dam/mhe/research/prek-12/overview/aleks-executive-summary-k-12.pdf); [IES award](https://ies.ed.gov/use-work/awards/efficacy-aleks-improving-student-algebra-achievement); [Memphis study](https://digitalcommons.memphis.edu/facpubs/8748); [Baker lab quasi-experimental](https://learninganalytics.upenn.edu/ryanbaker/LAK18-Shirin-PSM-FINAL.pdf)

### Inferences

- **Recommended stack for Retently:**
  1. A hard graph constraint: the KST frontier, as in ALEKS, CSEAL's "cognitive navigation," and GEHRL's candidate selector.
  2. A lightweight score or bandit over frontier concepts, ZPDES-style with learning progress as reward and ε-exploration.
  3. A goal-directed bias toward exam-relevant concepts, GEHRL's sub-goals = exam syllabus ancestors.
- The academic deep-RL path recommenders constrain the action space with the graph for the same reason Retently would. Their simulator-only evaluation means their gains over simple frontier+heuristic policies are unproven on real learners.
- Fisher-information/CAT selection suits Retently's _diagnostic/placement_ phase (cold-start mastery estimation over the graph), not daily teaching. Max-information items (P ≈ 0.5) are not the same as max-learning items.

### Gaps

- I did not obtain effect sizes for the ZPDES RCT (abstract only) or for the original JEDM 2015 user study.
- I found no RCT comparing CSEAL, SRC or GEHRL against simple frontier heuristics with real students.
- Doroudi et al.'s exact count of reviewed studies was not verified.

---

## How do schedulers trade off spaced review vs new learning vs exam deadlines?

### Takeaway

Review scheduling is well formalised as optimal control or RL over a memory model:

- MEMORIZE: review intensity ∝ (1 − recall probability).
- SSP-MMC: a stochastic-shortest-path solution minimising review cost.
- Reddy 2016: a Leitner-queue model showing a phase transition when new items arrive too fast.

Multi-concept, fixed-horizon teaching under forgetting is handled by Hunziker et al. (NeurIPS 2019). The best classroom evidence is Lindsey et al. 2014: personalized review gave +16.5% over massed study and +10.0% over generic spacing on a cumulative exam.

Explicit joint optimisation of _new-concept introduction + review + exam date + daily budget_ is rare. It is typically handled by a budgeted objective, or by treating the new-item rate as the control variable.

### Cited Findings

- **MEMORIZE.** Tabibian, Upadhyay, De, Zarezade, Schölkopf & Gomez-Rodriguez, "Enhancing human learning via spaced repetition optimization," _PNAS_ 116(10):3988–3993 (2019), doi 10.1073/pnas.1815156116.
  - Uses marked temporal point processes and stochastic optimal control.
  - Evaluated in a _natural experiment_ on Duolingo logs (observational, not an RCT): learners whose schedules happened to follow MEMORIZE retained more.
  - The authors call interventional experiments future work. — [PMC6410796](https://pmc.ncbi.nlm.nih.gov/articles/PMC6410796); [project page + code](https://learning.mpi-sws.org/memorize)
  - **Math (from the paper; not re-verified this session):**
    - Recall m(t) = exp(−n(t)(t − t_last)), and forgetting rate n(t) shrinks after successful recalls and grows after failures.
    - Minimise E[∫(1 − m(t))² + ½ q u(t)² dt].
    - Optimal review intensity u*(t) = q^{−1/2}(1 − m(t)).
    - So review rate rises as recall falls. q trades review effort against retention, which maps naturally onto a daily time budget.
- **Unbounded Human Learning.** Reddy, Labutov, Banerjee & Joachims, "Unbounded Human Learning: Optimal Scheduling for Spaced Repetition," _KDD 2016_, pp. 1815–1824.
  - A queueing-network model of the Leitner system with a tractable heuristic approximation.
  - Predicts, and verifies on Mechanical Turk, a sharp **phase transition** in learning outcomes as the _rate of introducing new items_ rises. This directly addresses new-vs-review. — [arXiv 1602.07032](https://arxiv.org/abs/1602.07032)
- **SSP-MMC.** Ye, Su & Cao, "A Stochastic Shortest Path Algorithm for Optimizing Spaced Repetition Scheduling," _KDD 2022_, pp. 4381–4390, doi 10.1145/3534678.3539081.
  - Minimises expected memorization cost to reach a target memory state.
  - Reports a 12.6% improvement over state-of-the-art methods.
  - Deployed at MaiMemo. This line led to FSRS. — [code/data](https://github.com/maimemo/ssp-mmc); [Crossref](https://api.crossref.org/works/10.1145%2F3534678.3539081)
  - TKDE 2023 extension: "Optimizing Spaced Repetition Schedule by Capturing the Dynamics of Memory" (SSP-MMC-Plus). — [repo](https://awesome.ecosyste.ms/projects/github.com%2Fmaimemo%2FSSP-MMC-Plus)
- **Multi-concept fixed-horizon teaching.** Hunziker, Chen, Mac Aodha, Gomez-Rodriguez, Krause, Perona, Yue & Singla, "Teaching Multiple Concepts to a Forgetful Learner," _NeurIPS 2019_.
  - Teaching many concepts in a limited time to a forgetful learner is posed as discrete optimisation, with a greedy algorithm that has performance guarantees.
  - User studies in a vocabulary app and a species-recognition app beat popular heuristics. Reviewers noted weak baselines and a short human study. — [arXiv 1805.08322](https://www.arxiv.org/abs/1805.08322); [NeurIPS PDF](https://papers.NeurIPS.cc/paper_files/paper/2019/file/2952351097998ac1240cb2ab7333a3d2-Paper.pdf); [reviews](https://papers.nips.cc/paper/2019/file/2952351097998ac1240cb2ab7333a3d2-Reviews.html)
- **Classroom evidence.** Lindsey, Shroyer, Pashler & Mozer, "Improving students' long-term knowledge retention through personalized review," _Psychological Science_ 25:639–647 (2014).
  - Model-based personalized review selection in a semester-long middle-school Spanish course, at about 30 minutes per week.
  - On a cumulative exam, +16.5% vs massed study and +10.0% vs a one-size-fits-all spaced schedule.
  - Largest gains for early-semester material. — [open PDF](https://home.cs.colorado.edu/~mozer/Research/Selected%20Publications/reprints/LindseyShroyerPashlerMozer2014.pdf); [doi](https://journals.sagepub.com/doi/abs/10.1177/0956797613504302)
- **ALEKS's interleaving.** The learning/progress-assessment cycle interleaves new learning (fringe) with re-assessment that can remove forgotten items from K. Retention is higher for items deeper in the state. — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)

### Inferences

- **Possible daily-plan formulation** (my synthesis, not taken from a single paper):

  ```
  maximise   E[ Σ_c w_c · P(recall_c at exam date T) ]        (w_c = exam weight)
  subject to Σ time ≤ daily budget B_d,
             new concepts drawn only from the KST frontier
  ```

  - The marginal value of reviewing concept c today is ΔP_c(T) per minute, using FSRS's stability gain.
  - The marginal value of teaching a new frontier concept is w_c·P_learn(c)·P_retain(c, T), plus an "unlock" value from descendants it opens.
  - Solve greedily, knapsack-style, by value per minute. Hunziker-style guarantees motivate greedy.

- **Exam deadlines change the target.** With a deadline, the FSRS "desired retention at each review" objective becomes "retention at time T." This favours pushing reviews closer to T and introducing new concepts early enough to get 2–3 spaced reviews before T.
- Reddy 2016's phase transition argues for an adaptive _cap on new concepts per day_ that depends on review backlog.

### Gaps

- I found no peer-reviewed paper that jointly optimises prerequisite-constrained new-concept introduction, FSRS-style review and exam-date targeting with an RCT. This combination appears novel.
- I did not verify the Novikoff, Kleinberg & Strogatz (2012, _PNAS_) "Education of a model student" deadline-scheduling theory in this session. It is worth adding if confirmed.

---

## What pitfalls (exploration, feedback loops, reward design, offline vs online evaluation) are documented?

### Takeaway

The main documented failures are:

- **Model misspecification and simulator overfit.** A policy looks great on the simulator it was optimised for and fails on real students.
- **Proxy rewards.** In-system correctness or "mastery" is not long-term learning.
- **Fringe and structure errors that look like learning failures.**
- **Measurement-vs-learning confusion.**
- **Observational evaluation confounded by learner behaviour.**

Doroudi's Robust Evaluation Matrix and the review's "constrain RL with theory" conclusion are the main remedies.

### Cited Findings

- **Robust Evaluation Matrix.** Doroudi, Aleven & Brunskill, "Robust Evaluation Matrix: Towards a More Principled Offline Exploration of Instructional Policies," _L@S 2017_, pp. 3–12, doi 10.1145/3051457.3051463.
  - Policies should be evaluated across _multiple_ student models (a matrix of policies × simulators), because of the mismatch between the model used to derive a policy and the model used to test it. — [Crossref](https://api.crossref.org/works/10.1145%2F3051457.3051463); [thesis](https://www.csd.cmu.edu/sites/default/files/phd-thesis/CMU-CS-19-110.pdf)
- **Theory constraints.** RL succeeds mostly when constrained by learning-science theory, and just over half of reviewed studies beat baselines, so failures are common. — [Doroudi et al. 2019](https://dx.doi.org/10.1007/s40593-019-00187-x)
- **Simulator-only evaluation.** CSEAL and GEHRL evaluate on simulators (KSS/KES; 3 simulators), and SRC on offline logs, which is exactly the setting REM warns about. — [CSEAL](https://arxiv.org/pdf/1905.12470); [GEHRL](https://simonlqy.github.io/assets/papers/gehrl-cikm2023.pdf); [SRC](https://arxiv.org/pdf/2306.04234)
- **Observational evidence.** MEMORIZE's Duolingo evidence is a natural experiment, not an intervention. The PNAS commentary (Mozer, Wiseheart & Novikoff) frames it as a reanalysis of a big-data corpus. — [PMC6410796](https://pmc.ncbi.nlm.nih.gov/articles/PMC6410796); [commentary PMC6410845](https://pmc.ncbi.nlm.nih.gov/articles/PMC6410845)
- **Learner choice interacts with sequencing.** Choice helped in ZPDES but hurt in a linear curriculum. — [arXiv 2402.01669](https://arxiv.org/abs/2402.01669)
- **Behaviour vs structure.** ALEKS's fringe success rates differ by population (0.81 vs 0.94) for behavioural reasons, not structure quality. Low per-item success may reflect a wrong prerequisite structure _or_ poor item explanations.
  - "I don't know" usage varies with how high-stakes students perceive the assessment to be.
  - Separately, a fatigue effect in ALEKS assessments has been documented (Matayoshi et al. 2018). — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **Response-model mismatch.** The data contradict BLIM's state-independent error assumption, which affects any planner built on it. — [Cosyn et al.](https://www.mheducation.com/content/dam/mhe/research/prek-12/essa-tier-4/aleks-practical-perspective-knowledge-space-theory.pdf)
- **ALEKS evidence quality.** Efficacy evidence is mostly quasi-experimental (propensity matching) because randomisation is hard in practice. — [Baker lab LAK18](https://learninganalytics.upenn.edu/ryanbaker/LAK18-Shirin-PSM-FINAL.pdf)
- **CAT constraints.** CAT selection over-exposes the most informative items, which motivates constrained variants. — [C-BOBCAT arXiv 2305.18312](https://arxiv.org/pdf/2305.18312)

### Inferences

- **For Retently:**
  - (a) Never train the teaching policy and evaluate it on the same FSRS/mastery model. Hold out a different simulator or use A/B tests.
  - (b) Reward on _delayed_ retrieval, e.g. a later spaced check or exam-date proxy, not immediate correctness. Otherwise the engine learns to serve easy items.
  - (c) Keep ε-exploration or randomisation in recommendations so that logs support off-policy evaluation. A deterministic frontier ranker creates a feedback loop where unrecommended concepts never generate data.
  - (d) Monitor per-concept "frontier success rate" to detect bad prerequisite edges, ALEKS-style.
  - (e) Run within-student A/B tests of the scheduler before trusting simulator gains.

### Gaps

- I did not fetch dedicated papers on off-policy evaluation for education, e.g. Mandel et al. 2014 importance-sampling evaluation in a game. I suggest following up via Doroudi's thesis bibliography.
- Documented cases of harmful feedback loops in deployed learning-path recommenders were not found in this session.
