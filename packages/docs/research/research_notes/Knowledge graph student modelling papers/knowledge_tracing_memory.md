# Student modelling: knowledge tracing and memory/forgetting models (reading list for Retently)

Context: Retently already logs, for each answer: correctness, self-reported confidence given _before_ the options are shown (Sure / Think so / No idea), latency, the distractor chosen, and an FSRS-6 state per item. The goal now is mastery at the concept level.

How the sources were checked: these items were opened during this session: the srs-benchmark README, the FSRS algorithm wiki, the Gervet et al. JEDM page, and the arXiv abstracts for SAINT+, Option Tracing, Schmucker et al., simpleKT, and Bhattacharyya et al. 2026. Search results confirmed SKT, DAS3H and pyKT. All other links are standard DOIs, arXiv IDs or ACL Anthology IDs for well-known papers. I did not open those links in this session. The equations come from the original papers in standard notation; the FSRS formulas were checked against the wiki.

Notation used throughout: σ(x) = 1/(1+e^(−x)). s = student, i = item, k = knowledge component (KC) or concept.

---

## Q1. What are the update equations and parameters of each model, and which are interpretable vs deep?

### Takeaway

There are three families of models:

- **Interpretable classical models:** BKT, which is a 2-state HMM with 4 parameters per skill, and logistic/IRT/Elo models with additive per-student, per-item and per-KC parameters plus practice counts.
- **Deep sequence models:** DKT, DKVMN, SAKT, AKT and SAINT, which use latent vectors that have no direct meaning.
- **Graph-based deep models:** GKT, GIKT and SKT, which pass information along a concept graph.

The memory models fall into two groups. HLR, DASH, ACT-R and FSRS are interpretable, mostly with fewer than 25 parameters. GRU/LSTM/RWKV memory models predict better but are opaque.

### Cited findings: classical, interpretable

- **Bayesian Knowledge Tracing (BKT).** Corbett, A. T. & Anderson, J. R. (1994). _Knowledge tracing: Modeling the acquisition of procedural knowledge._ User Modeling and User-Adapted Interaction 4(4):253–278 — [DOI 10.1007/BF01099821](https://doi.org/10.1007/BF01099821)
  - State: a binary latent variable L_t (skill mastered or not). Parameters per KC: P(L0) (prior), P(T) (learn), P(G) (guess), P(S) (slip). The original has no forgetting, so P(F) = 0.
  - Prediction: P(correct_t) = P(L_t)(1−S) + (1−P(L_t))G.
  - Posterior after a correct answer: P(L_t | 1) = P(L_t)(1−S) / [P(L_t)(1−S) + (1−P(L_t))G].
  - Posterior after an incorrect answer: P(L_t | 0) = P(L_t)S / [P(L_t)S + (1−P(L_t))(1−G)].
  - Transition: P(L_{t+1}) = P(L_t | obs) + (1 − P(L_t | obs))·T.
  - **Why it matters for Retently:** this is the simplest model that gives each concept a mastery probability. A "mastered if P(L) ≥ 0.95" rule maps directly onto a mastery display in the UI. Retently's confidence signal could be used to set slip/guess per response; for example, "No idea" + correct ⇒ a high guess probability.

- **Individualized BKT.** Yudelson, M., Koedinger, K. & Gordon, G. (2013). _Individualized Bayesian Knowledge Tracing Models._ AIED 2013, LNCS 7926:171–180 — [DOI 10.1007/978-3-642-39112-5_18](https://doi.org/10.1007/978-3-642-39112-5_18)
  - Splits each BKT parameter into a skill component and a student component, combined additively in logit space. The paper reports that per-student P(T) (learning speed) adds more than per-student P(L0).
  - **Why it matters for Retently:** students differ in how fast they learn. One "learning-rate" offset per user is cheap to fit and can be explained to the user.

- **BKT with forgetting, and how it compares with DKT.** Khajah, M., Lindsey, R. V. & Mozer, M. C. (2016). _How Deep is Knowledge Tracing?_ EDM 2016 — [arXiv 1604.02416](https://arxiv.org/abs/1604.02416)
  - Adds three things to BKT: (a) forgetting, P(F) > 0, so a mastered state can decay back to unmastered; (b) per-student ability, which is IRT-like; and (c) automatic skill discovery. With these additions BKT matches DKT on the standard datasets.
  - Qiu, Qi, Lu, Pardos & Heffernan (2011), _Does Time Matter? Modeling the Effect of Time with Bayesian Knowledge Tracing_ (EDM 2011), makes P(F) depend on the time gap between sessions. I did not verify a URL for this paper.
  - **Why it matters for Retently:** forgetting BKT is the smallest change that makes concept mastery decay over time, the way FSRS retrievability does.

- **Wilson et al. (2016).** Wilson, K. H. et al. (2016). _Back to the Basics: Bayesian extensions of IRT outperform neural networks for proficiency estimation._ EDM 2016 — [arXiv 1604.02336](https://arxiv.org/abs/1604.02336)
  - Hierarchical and temporal IRT is competitive with DKT. **Why it matters for Retently:** a probabilistic IRT is strong enough to be the baseline.

- **Additive Factors Model (AFM) and Performance Factors Analysis (PFA).** Pavlik, P. I., Cen, H. & Koedinger, K. R. (2009). _Performance Factors Analysis — A New Alternative to Knowledge Tracing._ AIED 2009, FAIA 200:531–538 — [DOI 10.3233/978-1-60750-028-5-531](https://doi.org/10.3233/978-1-60750-028-5-531)
  - AFM: logit P = θ_s + Σ_k q_ik(β_k + γ_k·T_sk), where T_sk is the number of prior attempts by student s on KC k.
  - PFA: logit P = Σ_{k∈KC(i)} (β_k + γ_k·s_sk + ρ_k·f_sk), where s and f are the student's prior successes and failures on KC k. Each KC has 3 parameters. The "update" after an answer is just incrementing s or f.
  - **Why it matters for Retently:** this is the template for concept-level logistic models. Extra columns can be added for confidence, latency and distractor, as in LKT and Best-LR below.

- **Logistic Knowledge Tracing (LKT).** Pavlik, P. I., Eglington, L. G. & Harrell-Williams, L. M. (2021). _Logistic Knowledge Tracing: A Constrained Framework for Learner Modeling._ IEEE Transactions on Learning Technologies 14(5):624–639 — [arXiv 2005.00869](https://arxiv.org/abs/2005.00869)
  - A framework and R package that builds logistic models from feature functions. Examples include exponentially decayed success/failure counts, recency (t^−d), and logit-transformed proportions. It unifies AFM, PFA, R-PFA and PPE-style spacing.
  - **Why it matters for Retently:** this is a practical way to combine practice counts, recency and spacing at the concept level in one interpretable model.

- **IRT and Rasch.**
  - Rasch / 1PL: P(correct) = σ(θ_s − b_i).
  - 2PL: σ(a_i(θ_s − b_i)), where a_i is item discrimination.
  - 3PL: c_i + (1 − c_i)σ(a_i(θ_s − b_i)), where c_i is the guessing floor.
  - The reference text is Rasch (1960) / Lord (1980). The modern ML framing is Wilson et al. 2016 (above) and Vie & Kashima 2019 (below).
  - **Why it matters for Retently:** item difficulty b_i can be estimated from every user's answers, which separates "hard question" from "weak student." The 3PL guessing parameter c_i is a natural fit for multiple-choice questions (MCQs).

- **Elo-based student models.** Pelánek, R. (2016). _Applications of the Elo rating system in adaptive educational systems._ Computers & Education 98:169–179 — [DOI 10.1016/j.compedu.2016.03.017](https://doi.org/10.1016/j.compedu.2016.03.017)
  - Prediction: p = σ(θ_s − d_i).
  - Online update after each answer: θ_s ← θ_s + K·(correct − p); d_i ← d_i − K·(correct − p).
  - The step size uses an uncertainty function, K(n) = α/(1 + β·n), where n is the number of attempts.
  - Elo is an online approximation of Rasch with no batch fitting.
  - **Why it matters for Retently:** O(1) update per answer, which is ideal for a web app. It runs well alongside FSRS.

- **Elo for fact learning.** Pelánek, R., Papoušek, J., Řihák, J., Stanislav, V. & Nižnan, J. (2017). _Elo-based learner modeling for the adaptive practice of facts._ UMUAI 27:89–118 — [DOI 10.1007/s11257-016-9185-7](https://doi.org/10.1007/s11257-016-9185-7)
  - Introduces a hierarchical/concept Elo and PFAE (PFA with Elo-style updates). It also adjusts for elapsed time and for MCQ guessing, using 1/#options as a guess floor.
  - **Why it matters for Retently:** this is closest to Retently's setting: fact retrieval plus MCQs plus concept hierarchy.

- **Multivariate Elo.** Abdi, S., Khosravi, H., Sadiq, S. & Gasevic, D. (2019). _A Multivariate Elo-based Learner Model for Adaptive Educational Systems._ EDM 2019 — [arXiv 1910.12581](https://arxiv.org/abs/1910.12581)
  - Keeps one θ per concept. An item tagged with several concepts updates all of them, with weights.
  - **Why it matters for Retently:** this is the direct "concept mastery via Elo" design.

- **Knowledge Tracing Machines (KTM).** Vie, J.-J. & Kashima, H. (2019). _Knowledge Tracing Machines: Factorization Machines for Knowledge Tracing._ AAAI 2019 — [arXiv 1811.03388](https://arxiv.org/abs/1811.03388)
  - Uses a factorization machine over sparse one-hot features (user, item, skills, win/fail counts). The prediction is logit p = μ + Σ w_j x_j + Σ_{j<l} ⟨v_j, v_l⟩ x_j x_l. With embedding dimension d = 0 it reduces to IRT, AFM or PFA.
  - **Why it matters for Retently:** one model that can take any extra side features, including confidence, latency bucket and distractor id.

### Cited findings: deep sequence models

- **Deep Knowledge Tracing (DKT).** Piech, C. et al. (2015). _Deep Knowledge Tracing._ NeurIPS 2015 — [arXiv 1506.05908](https://arxiv.org/abs/1506.05908)
  - Input x_t is a one-hot encoding of (KC, correct), dimension 2M.
  - State update: h_t = tanh(W_hx x_t + W_hh h_{t−1} + b_h).
  - Prediction: y_t = σ(W_yh h_t + b_y), which gives P(correct) for every KC at once.
  - Uses an LSTM in practice. Mastery per KC can be read off y_t, but the state h_t has no meaning on its own.
  - **Why it matters for Retently:** this is the baseline deep model. Gervet et al. found it needs large data to beat logistic models (see Q3).

- **Dynamic Key-Value Memory Networks (DKVMN).** Zhang, J., Shi, X., King, I. & Yeung, D.-Y. (2017). _Dynamic Key-Value Memory Networks for Knowledge Tracing._ WWW 2017 — [arXiv 1611.08108](https://arxiv.org/abs/1611.08108)
  - Two memories: a static key memory M^k (N latent concepts × d_k) and a dynamic value memory M^v_t, which holds the mastery state per latent concept.
  - Attention: w_t(i) = softmax(k_tᵀ M^k(i)).
  - Read: r_t = Σ_i w_t(i) M^v_t(i); f_t = tanh(W_1[r_t; k_t] + b_1); p_t = σ(W_2 f_t + b_2).
  - Write uses erase and add: e_t = σ(E v_t), a_t = tanh(D v_t), and M^v_t(i) = M^v_{t−1}(i)⊙(1 − w_t(i)e_t) + w_t(i)a_t.
  - **Why it matters for Retently:** its slots look like "concept-level mastery" and give some interpretability. With known concept tags, the keys can be fixed to Retently's own concepts.

- **Self-Attentive Knowledge Tracing (SAKT).** Pandey, S. & Karypis, G. (2019). _A Self-Attentive Model for Knowledge Tracing._ EDM 2019 — [arXiv 1907.06837](https://arxiv.org/abs/1907.06837)
  - The query is the embedding of the next exercise. Keys and values are embeddings of past (exercise, response) interactions. It uses causal scaled dot-product attention, then a feed-forward layer, then σ.
  - **Why it matters for Retently:** handles sparse data better than an RNN. Attention weights show which past answers drove a prediction.

- **AKT (Context-Aware Attentive KT).** Ghosh, A., Heffernan, N. & Lan, A. S. (2020). _Context-Aware Attentive Knowledge Tracing._ KDD 2020 — [arXiv 2007.12324](https://arxiv.org/abs/2007.12324)
  - Rasch-style embeddings: x_t = c_{c_t} + μ_{q_t}·d_{c_t}, where μ is a scalar difficulty per question and c, d are concept embeddings.
  - "Monotonic attention" multiplies attention scores by exp(−θ·d(t,τ)). Here d(t,τ) is a context-aware distance between steps and θ > 0 is a learned decay per attention head. This builds forgetting into the attention.
  - **Why it matters for Retently:** a strong model on pyKT benchmarks that combines IRT-like difficulty with a recency decay, which is close to Retently's needs.

- **SAINT and SAINT+.**
  - Choi, Y. et al. (2020). _Towards an Appropriate Query, Key, and Value Computation for Knowledge Tracing_ (SAINT). L@S 2020 — [arXiv 2002.07033](https://arxiv.org/abs/2002.07033). An encoder–decoder Transformer: exercises go into the encoder, responses into the decoder.
  - Shin, D. et al. _SAINT+: Integrating Temporal Features for EdNet Correctness Prediction._ LAK 2021 — [arXiv 2010.12042](https://arxiv.org/abs/2010.12042). Adds elapsed time (latency) and lag time (gap since the last interaction) to the decoder input.
  - **Why it matters for Retently:** this is the standard example of latency and gap features in deep KT. Retently logs both.

### Cited findings: graph-based models

- **Graph-based Knowledge Tracing (GKT).** Nakagawa, H., Iwasawa, Y. & Matsuo, Y. (2019). _Graph-based Knowledge Tracing: Modeling Student Proficiency Using Graph Neural Network._ IEEE/WIC/ACM WI 2019 — [DOI 10.1145/3350546.3352513](https://doi.org/10.1145/3350546.3352513)
  - Concepts are graph nodes, each holding a hidden state h_k. After an answer on concept i, the model aggregates [h_i, x_t] with the states of i's neighbours. It updates the answered node and its neighbours with an erase-add/GRU step, then predicts per concept.
  - The graph can be given (prerequisites) or learned (statistical, attention or VAE variants).
  - **Why it matters for Retently:** this is the direct "concept graph to mastery" model. An answer on one concept updates the neighbouring concepts.

- **GIKT (Graph-based Interaction KT).** Yang, Y. et al. (2020). _GIKT: A Graph-based Interaction Model for Knowledge Tracing._ ECML-PKDD 2020 — [arXiv 2009.05991](https://arxiv.org/abs/2009.05991)
  - Runs a GCN over the bipartite question–skill graph to build question embeddings. A "recap" module picks the most relevant past interactions, and an interaction module scores the result.
  - **Why it matters for Retently:** helpful when a question has many concept tags and the data is sparse.

- **SKT (Structure-based KT).** Tong, S., Liu, Q., Huang, W., Huang, Z., Chen, E., Liu, C., Ma, H. & Wang, S. (2020). _Structure-based Knowledge Tracing: An Influence Propagation View._ ICDM 2020, pp. 541–550 — [arXiv 2006.16915](https://arxiv.org/abs/2006.16915); code: [XKT](https://github.com/tswsxk/XKT)
  - Models several relation types: directed prerequisite edges and undirected similarity edges. An answer propagates influence along the edges ("synchronization" for undirected, "partial propagation" for directed). It also models the temporal effect within the answer sequence.
  - **Why it matters for Retently:** Retently's concept graph already has prerequisite-style links. SKT shows how practising one concept should change the estimate for its prerequisites and for concepts that depend on it.

- **Surveys.**
  - Abdelrahman, G., Wang, Q. & Nunes, B. (2023). _Knowledge Tracing: A Survey._ ACM Computing Surveys 55(11), Article 224 — [arXiv 2201.06953](https://arxiv.org/abs/2201.06953); [DOI 10.1145/3569576](https://doi.org/10.1145/3569576)
  - Shen, S. et al. _A Survey of Knowledge Tracing: Models, Variants, and Applications_ (IEEE TLT 2024) — [arXiv 2105.15106](https://arxiv.org/abs/2105.15106). It covers forgetting-aware KT and notes that "basic KT models, such as BKT, usually do not take forgetting into consideration".
  - **Why it matters for Retently:** these give the full taxonomy and can be cited as the background section for Retently's design document.

- **pyKT.** Liu, Z., Liu, Q., Chen, J., Huang, S., Tang, J. & Luo, W. (2022). _pyKT: A Python Library to Benchmark Deep Learning based Knowledge Tracing Models._ NeurIPS 2022 Datasets & Benchmarks — [arXiv 2206.11460](https://arxiv.org/abs/2206.11460); [proceedings](https://proceedings.neurips.cc/paper_files/paper/2022/hash/75ca2b23d9794f02a92449af65a57556-Abstract.html)
  - Standardised preprocessing of 7 datasets and 10 deep-KT models. It warns that "wrong evaluation setting may cause label leakage that generally leads to performance inflation".
  - **Why it matters for Retently:** use it for offline comparison on exported Retently logs, with the leakage-safe protocol.

### Cited findings: memory and forgetting models

- **Ebbinghaus forgetting curve.**
  - Ebbinghaus (1885), _Über das Gedächtnis_.
  - Modern replication: Murre, J. M. J. & Dros, J. (2015). _Replication and Analysis of Ebbinghaus' Forgetting Curve._ PLOS ONE 10(7):e0120644 — [DOI 10.1371/journal.pone.0120644](https://doi.org/10.1371/journal.pone.0120644)
  - Simple exponential form: R(t) = exp(−t/S). Empirical forgetting curves fit power or summed-exponential forms better.
  - **Why it matters for Retently:** explains why FSRS uses a power-law R curve.

- **ACT-R declarative memory and the spacing effect.** Pavlik, P. I. & Anderson, J. R. (2005). _Practice and forgetting effects on vocabulary memory: An activation-based model of the spacing effect._ Cognitive Science 29(4):559–586 — [DOI 10.1207/s15516709cog0000_14](https://doi.org/10.1207/s15516709cog0000_14)
  - Activation: m_n = ln Σ_{k=1..n} t_k^(−d_k), where t_k is the time since the k-th practice.
  - Decay depends on spacing: d_k = c·e^(m_{k−1}) + α. Practice that comes while activation is still high decays faster, which produces the spacing effect.
  - Recall probability: P = 1/(1 + e^((τ − m)/s)).
  - **Why it matters for Retently:** this is the theory behind spacing. srs-benchmark ships it as a 5-parameter baseline.

- **Half-Life Regression (HLR, Duolingo).** Settles, B. & Meeder, B. (2016). _A Trainable Spaced Repetition Model for Language Learning._ ACL 2016, pp. 1848–1858 — [ACL Anthology P16-1174](https://aclanthology.org/P16-1174/)
  - Recall: p = 2^(−Δ/h). Half-life: ĥ = 2^(Θ·x), where x holds counts of correct and incorrect answers plus lexeme (word) indicator features.
  - Loss: (p − p̂)² + α(h − ĥ)² + λ‖Θ‖².
  - **Why it matters for Retently:** a log-linear half-life with feature weights shared across items. The same idea transfers to concept-tag features. It scores well below FSRS in srs-benchmark (Q3).

- **DASH (Difficulty, Ability, Study History).** Lindsey, R. V., Shroyer, J. D., Pashler, H. & Mozer, M. C. (2014). _Improving students' long-term knowledge retention through personalized review._ Psychological Science 25(3):639–647 — [DOI 10.1177/0956797613504302](https://doi.org/10.1177/0956797613504302)
  - P(recall) = σ(a_s − d_i + Σ_w [θ_{2w−1}·log(1 + c_{s,i,w}) − θ_{2w}·log(1 + n_{s,i,w})]).
  - c and n count correct answers and attempts in expanding time windows w.
  - Used in a semester-long classroom study of personalised review.
  - **Why it matters for Retently:** puts IRT and forgetting in one logistic model.

- **DAS3H (DASH extended to multiple skills).** Choffin, B., Popineau, F., Bourda, Y. & Vie, J.-J. (2019). _DAS3H: Modeling Student Learning and Forgetting for Optimally Scheduling Distributed Practice of Skills._ EDM 2019 — [arXiv 1905.06873](https://arxiv.org/abs/1905.06873)
  - logit P = α_s − δ_i + Σ_{k∈KC(i)} β_k + Σ_{k∈KC(i)} Σ_w [θ_{k,2w−1}·log(1 + c_{s,k,w}) − θ_{k,2w}·log(1 + a_{s,k,w})].
  - Time-window counts are kept per skill, and each skill has its own forgetting weights. It is built on the KTM framework.
  - The authors report it "outperforms other state-of-the-art EDM models on three real-world educational datasets," and say that "most models encountered in knowledge tracing involve multiple skills, but do not model forgetting."
  - **Why it matters for Retently:** this is the most direct published answer to "concept-level mastery plus forgetting" in a small interpretable model.

- **FSRS / DSR model.**
  - Ye, J., Su, J. & Cao, Y. (2022). _A Stochastic Shortest Path Algorithm for Optimizing Spaced Repetition Scheduling._ KDD 2022 — [DOI 10.1145/3534678.3539081](https://doi.org/10.1145/3534678.3539081)
  - Su, J., Ye, J., Nie, L., Cao, Y. & Chen, Y. (2023). _Optimizing Spaced Repetition Schedule by Capturing the Dynamics of Memory._ IEEE TKDE 35(10) — [DOI 10.1109/TKDE.2023.3251721](https://doi.org/10.1109/TKDE.2023.3251721)
  - Algorithm wiki: [awesome-fsrs wiki](https://github.com/open-spaced-repetition/awesome-fsrs/wiki/The-Algorithm)
  - State per item: Difficulty D ∈ [1, 10], Stability S (days until R falls to 90%), Retrievability R.
  - FSRS-6 forgetting curve (the decay exponent w20 is trainable): R(t,S) = (1 + factor·t/S)^(−w20), with factor = 0.9^(−1/w20) − 1, so that R(S,S) = 0.9.
  - Same-day stability: S′ = S·e^(w17·(G − 3 + w18))·S^(−w19).
  - Difficulty:
    - D0(G) = w4 − e^(w5(G−1)) + 1.
    - ΔD = −w6(G − 3), applied with linear damping: D′ = D + ΔD·(10 − D)/9.
    - Mean reversion toward D0(4) with weight w7.
  - Stability after a successful recall (form from FSRS-4.5/5): S′_r = S·(1 + e^(w8)·(11 − D)·S^(−w9)·(e^(w10(1−R)) − 1)·[hard: w15 | easy: w16]).
  - Stability after a lapse: S′_f = w11·D^(−w12)·((S + 1)^(w13) − 1)·e^(w14(1−R)).
  - FSRS-6 has 21 parameters and FSRS-5 has 19. The wiki gives the FSRS-6 R and same-day formulas explicitly; the S′_r/S′_f forms come from the FSRS-5 section and the original source and are assumed unchanged in FSRS-6. The wiki lists three changes from FSRS-5 to FSRS-6: the decay is trainable, an S^(−w19) saturation term is added, and two parameters are added.
  - **Why it matters for Retently:** this is the model Retently already runs per item. Concept mastery should sit on top of it or take features from it, not replace it.

### Inferences

- Interpretable and updatable online in O(1): BKT and its variants, PFA/AFM/LKT, Elo, IRT (with online θ), HLR, DASH/DAS3H, ACT-R, FSRS.
- Opaque: DKT, DKVMN (partly interpretable through its memory slots), SAKT, AKT (partly interpretable through μ_q and θ decay), SAINT, GKT/GIKT/SKT.
- For a product that has to explain "why is this concept at 62%", the classical and FSRS-style models are much easier to justify.

### Gaps

- I did not open the full texts of GKT, GIKT and SKT to copy their exact aggregation equations. The descriptions above are summaries.
- Qiu et al. 2011 (time-aware BKT forgetting): I did not verify a URL.

---

## Q2. Which models use extra signals (response time, confidence, hints, distractor choice) and how much do they help?

### Takeaway

- **Time** gives consistent but modest gains. This covers both latency and the gap since the last interaction (SAINT+, LPKT, DKT+forgetting, Best-LR-style features).
- **Distractor choice** is well studied as a prediction target (Option Tracing) but has rarely been quantified as an input.
- **Self-reported confidence given before the options are shown** has almost no KT literature. This is an open niche for Retently.

### Cited findings

- **SAINT+ (latency and lag time).** On EdNet, SAINT+ improves AUC by 1.25% over SAINT by adding elapsed time and lag time. The figure covers the whole SAINT+ change and is not reported as absolute vs relative — [arXiv 2010.12042](https://arxiv.org/abs/2010.12042)

- **Option Tracing (distractor choice).** Ghosh, A., Raspat, J. & Lan, A. (2021). _Option Tracing: Beyond Correctness Analysis in Knowledge Tracing._ AIED 2021 — [arXiv 2104.09043](https://arxiv.org/abs/2104.09043)
  - Extends KT to predict "the exact option students select in multiple choice questions". Incorrect options are clustered to reveal common errors.
  - **Why it matters for Retently:** Retently logs the distractor chosen. Distractors could be mapped to misconception tags, which then become negative evidence for specific concepts.

- **Schmucker et al. (richer logistic features).** Schmucker, R., Wang, J., Hu, S. & Mitchell, T. M. (2022). _Assessing the Performance of Online Students – New Data, New Approaches, Improved Accuracy._ JEDM — [arXiv 2109.01753](https://arxiv.org/abs/2109.01753); [JEDM 541](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/541)
  - Adds features such as "the pattern in the student's most recent answers", video watch/skip behaviour, and prerequisite structure. Average AUC is 0.808 vs 0.767 for the previous best logistic regression across 4 datasets.
  - **Why it matters for Retently:** shows that side-channel features (Retently's confidence, latency and distractor) are worth adding to a logistic model.

- **Uncertainty-aware KT is about model uncertainty, not student confidence.**
  - Recent work (Eedi, [arXiv 2509.21514](https://arxiv.org/abs/2509.21514)) quantifies the _model's_ uncertainty using MC dropout. It does not use student-reported confidence.
  - A confidence-based practice system with a "ZPD-KT" model reportedly beat BKT, but the evidence is a simulation plus expert interviews ([CJLT 2024](https://www.erudit.org/en/journals/cjlt/2024-v50-n3-cjlt010014/1117833ar.pdf)). I only saw this in a search snippet; treat it as weak evidence.

- **Hypercorrection (cognitive science, not KT).** High-confidence errors are more likely to be corrected after feedback than low-confidence errors. Butterfield, B. & Metcalfe, J. (2001), JEP:LMC 27(6):1491–1494 — [DOI 10.1037/0278-7393.27.6.1491](https://doi.org/10.1037/0278-7393.27.6.1491)
  - **Why it matters for Retently:** "Sure + wrong" is a distinct, informative event, not just a lapse.

- **DKT with forgetting features (time gaps and counts).** Nagatani, K. et al. (2019). _Augmenting Knowledge Tracing by Considering Forgetting Behavior._ WWW 2019 — [DOI 10.1145/3308558.3313565](https://doi.org/10.1145/3308558.3313565)
  - Adds repeated time gap, sequence time gap and past trial counts to DKT inputs, and reports gains over DKT.

- **Hints and partial credit.** Wang, Y. & Heffernan, N. (2013). _Extending Knowledge Tracing to allow Partial Responses and Multiple Attempts._ AIED 2013. I did not verify a URL for this paper. It is the classic BKT extension that counts hints and partial responses as evidence.

### Inferences

- For Retently, confidence can be added at three levels:
  1. A response-type feature in a logistic or KTM model: the cross of {Sure, Think so, No idea} × {correct, wrong}, giving 6 categories.
  2. Per-response guess and slip values in BKT. For example, "No idea" + correct ⇒ the guess probability should be about 1/#options, so the observation carries little evidence of mastery.
  3. A mapping to FSRS grades (Again/Hard/Good/Easy). Retently may already do this.
- None of these mappings has been validated in the literature. Retently would need to A/B test or check them offline using log-loss.

### Gaps

- I found no peer-reviewed KT paper that uses _self-reported confidence collected before the options are shown_ as an input and reports a gain in AUC or log-loss.
- I found no quantified AUC gain from using distractor choice as an _input_ for predicting correctness.
- I could not isolate how much of SAINT+'s gain comes from the temporal features alone.

---

## Q3. What is the state of the art on standard benchmarks, and how do simple models compare with deep KT?

### Takeaway

On KT benchmarks, well-featured logistic regression (Best-LR and its successors) matches or beats deep KT on moderate-size data. Deep models win mainly on very large datasets.

Within deep KT, gains after AKT are small and depend on the evaluation protocol. The ICLR 2023 simpleKT baseline already ranks top-3. LLMs do not beat specialised KT models (2026).

For item-level memory, FSRS-6 is the best interpretable model in srs-benchmark. Only opaque neural models (LSTM, GRU, RWKV) beat it.

### Cited findings

- **Gervet et al. (2020).** Gervet, T., Koedinger, K., Schneider, J. & Mitchell, T. _When is Deep Learning the Best Approach to Knowledge Tracing?_ JEDM 12(3):31–54 — [JEDM 451](https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451)
  - Covers nine datasets.
  - Best-LR, a logistic model with counts of prior successes and attempts at the item and skill level plus time-window features, leads on datasets of moderate size and on datasets with very many interactions per student.
  - DKT leads on large datasets or where precise temporal information matters most.
  - BKT lags behind.

- **Schmucker et al. (2022) (logistic regression, improved).** Average AUC 0.808 vs 0.767 for the previous best logistic regression, and the authors report it outperforms "state-of-the-art deep neural net approaches" — [arXiv 2109.01753](https://arxiv.org/abs/2109.01753)

- **simpleKT (ICLR 2023).** Liu, Z., Liu, Q., Chen, J., Huang, S. & Luo, W. _simpleKT: A Simple But Tough-to-Beat Baseline for Knowledge Tracing._ ICLR 2023 — [arXiv 2302.06881](https://arxiv.org/abs/2302.06881)
  - Combines Rasch-style question embeddings with plain dot-product attention.
  - Against 12 deep-KT baselines on 7 datasets: 57 wins, 3 ties, 16 losses, and "always rank[s] top 3" in AUC.
  - The paper notes that reported DKT AUC on ASSISTments2009 ranges from 0.721 to 0.821 across papers, which shows how inconsistent the evaluations are.

- **pyKT.** Flags label leakage from evaluation settings as a source of inflated AUCs — [arXiv 2206.11460](https://arxiv.org/abs/2206.11460)

- **Khajah et al. (2016).** BKT with forgetting, student abilities and skill discovery matches DKT — [arXiv 1604.02416](https://arxiv.org/abs/1604.02416)
- **Wilson et al. (2016).** Temporal and hierarchical IRT beats DKT — [arXiv 1604.02336](https://arxiv.org/abs/1604.02336)

- **LLMs vs specialised KT (2026).** Bhattacharyya, P., Mitton, J., Abboud, R. & Woodhead, S. (2026). _Faster, Cheaper, More Accurate: Specialised Knowledge Tracing Models Outperform LLMs._ arXiv preprint — [arXiv 2603.02830](https://arxiv.org/abs/2603.02830)
  - On 512k responses from 12.8k students:

    | Model                   | Accuracy | Macro F1 |
    | ----------------------- | -------- | -------- |
    | SAKT                    | 72.7%    | 0.669    |
    | DKT                     | 71.8%    | 0.650    |
    | Gemini-2.5-flash-lite   | 66.5%    | 0.527    |
    | GPT-4o-mini             | 58.6%    | 0.579    |
    | Majority-class baseline | 66.5%    | —        |

  - KT models are 615–12,400× cheaper to run.

- **Memory benchmark: srs-benchmark** (open-spaced-repetition) — [GitHub](https://github.com/open-spaced-repetition/srs-benchmark)
  - About 10k Anki users. Excluding same-day reviews, the evaluation covers ~350M reviews. Values are mean ± 99% CI.

    | Model        | Log loss | RMSE(bins) | AUC    |
    | ------------ | -------- | ---------- | ------ |
    | FSRS-6       | 0.3460   | 0.0653     | 0.7034 |
    | FSRS-5       | 0.3561   | —          | 0.7010 |
    | DASH         | 0.3682   | —          | 0.6311 |
    | ACT-R        | 0.4033   | —          | 0.5225 |
    | HLR          | 0.4694   | 0.1275     | 0.6369 |
    | Ebisu v2     | 0.4989   | —          | 0.6051 |
    | LSTM         | 0.3332   | —          | 0.7329 |
    | GRU          | 0.3328   | —          | 0.7324 |
    | RWKV-Instant | 0.2773   | —          | 0.8329 |

  - In that benchmark DASH uses only the Ability and Study History terms, because there is no item difficulty across users.

### Inferences

- For Retently's likely data scale (thousands of users, not millions), the evidence favours a well-featured logistic or IRT-family concept model (Best-LR / DAS3H / KTM / multivariate Elo) over DKT, SAKT or AKT.
- AKT and simpleKT are the deep baselines to try if data grows.
- FSRS-6 is already close to the best interpretable model for item retention.

### Gaps

- I could not retrieve a current (2025–2026) pyKT leaderboard; the pykt.org pages either had no results or returned 404. I found no definitive "SOTA as of 2026" table.
- Absolute AUCs across KT papers are not comparable because protocols differ.

---

## Q4. Which models combine forgetting/spacing with concept-level knowledge tracing?

### Takeaway

The main published options, from simplest to most complex:

1. BKT with forgetting, or time-dependent forgetting.
2. Logistic models with decayed or windowed counts per KC: R-PFA/LKT, DASH, and DAS3H, which is the canonical multi-skill learning-plus-forgetting model.
3. Elo with time decay (Pelánek et al. 2017).
4. Deep models with time features: DKT+forgetting, AKT's monotonic attention, SAINT+, LPKT, HawkesKT.
5. Recent concept-driven forgetting models: CPF 2024 and MemoryKT 2025.

None of them uses an FSRS-style D/S/R state at the concept level. Adapting that is open work.

### Cited findings

- **DAS3H.** Per-skill time-window counts with skill-specific forgetting weights. It addresses the gap that most multi-skill KT models "do not model forgetting" — [arXiv 1905.06873](https://arxiv.org/abs/1905.06873)
- **Forgetting BKT.** P(F) > 0 transition back to unmastered — [arXiv 1604.02416](https://arxiv.org/abs/1604.02416)
- **AKT.** exp(−θ·distance) decay in attention — [arXiv 2007.12324](https://arxiv.org/abs/2007.12324)
- **DKT + forgetting features** — [DOI 10.1145/3308558.3313565](https://doi.org/10.1145/3308558.3313565)
- **LPKT.** Shen, S. et al. (2021). _Learning Process-consistent Knowledge Tracing._ KDD 2021 — [DOI 10.1145/3447548.3467237](https://doi.org/10.1145/3447548.3467237)
  - Uses answer time and interval time to drive learning gains and forgetting gates on the knowledge state.
- **HawkesKT.** Wang, C. et al. (2021). _Temporal Cross-Effects in Knowledge Tracing._ WSDM 2021 — [DOI 10.1145/3437963.3441802](https://doi.org/10.1145/3437963.3441802)
  - Uses a Hawkes process: past interactions on related skills excite or decay over time.
- **CPF (Personalized Forgetting Mechanism with Concept-Driven KT), 2024** — [arXiv 2404.12127](https://arxiv.org/abs/2404.12127)
  - Argues that models based on forgetting-curve theory "only consider the general forgetting caused by time intervals". It adds forgetting effects from relationships between concepts.
- **MemoryKT (2025).** _MemoryKT: An Integrative Memory-and-Forgetting Method for Knowledge Tracing_ — [arXiv 2508.08122](https://arxiv.org/abs/2508.08122)
- **Elo with time effects for fact learning** — [DOI 10.1007/s11257-016-9185-7](https://doi.org/10.1007/s11257-016-9185-7)
- **LKT with recency and spacing feature functions** — [arXiv 2005.00869](https://arxiv.org/abs/2005.00869)

### Inferences (design options for Retently; my synthesis, not taken from a paper)

1. **Bottom-up aggregation from FSRS.** Treat each item's FSRS retrievability R_i(t) as a noisy measure of the concept. Concept mastery can be a weighted mean of R_i, or a Bayesian aggregate weighted by item discrimination. This is cheap, consistent with what Retently already shows, and keeps forgetting.
2. **DAS3H/KTM-style concept model with FSRS features.** logit P(correct on i) = α_s − δ_i + Σ_{k∈KC(i)} [β_k + windowed success/attempt terms for k] + features of the response (confidence × correctness, latency bucket, distractor-misconception flag) + the log-odds of the item's FSRS R.
   - The concept mastery estimate for k is then the model's prediction for a typical item on k at time t.
3. **Multivariate Elo with decay** if fully online updates are required.

Use pyKT-style leakage-safe splits and log-loss / calibration (not just AUC) to compare options 1–3 against "FSRS-6 alone" on Retently's logs.

### Gaps

- I did not read the full CPF, MemoryKT and HawkesKT papers, so their equations and reported gains are not summarised here.
- I found no published model that keeps an FSRS-style D/S/R state per concept.
