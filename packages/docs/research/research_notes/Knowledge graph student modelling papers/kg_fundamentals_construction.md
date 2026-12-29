# Knowledge Graph Fundamentals and Educational Concept-Graph Construction (incl. prerequisite extraction)

Researcher notes, 2026-12-06. Scope: (a) KG first principles (definitions, RDF/property graphs, ontologies, embeddings, construction pipelines); (b) educational concept graphs: concept nodes, prerequisite edges, mapping questions/text to concepts (Q-matrix, KC tagging), prerequisite relation learning, and LLM-based extraction 2023–2026. Every entry has a "Why it matters for Retently" line. Retently turns student notes into questions and wants a **shared global concept graph** (curricula as views over it) plus **per-student state**.

Verification legend: **[V]** = URL or abstract checked in this session (search result or page fetch). **[K]** = canonical identifier (arXiv ID, ACL Anthology ID, DOI, W3C URL) from well-established bibliographic knowledge; not opened this session, so re-check before publishing.

---

## Q1. Which surveys best explain KG fundamentals and construction?

### Takeaway

Read Hogan et al. (ACM CSUR 2021) first for definitions and data models, then Ji et al. (IEEE TNNLS) for representation learning and acquisition, then Pan et al. (TKDE 2024) and the LLM-era KG construction surveys (Zhu et al. 2023; Bian 2025) for how LLMs change the extraction → fusion pipeline. TransE and RotatE are the two embedding papers worth reading in full. For Retently, the practical lesson is to model concepts as a small typed property graph with a SKOS-like vocabulary (concept, broader/narrower, related, prerequisite). Do not adopt a full OWL ontology.

### Cited Findings

**Core surveys (read first)**

- **Hogan, A., Blomqvist, E., Cochez, M., et al. (2021). "Knowledge Graphs." _ACM Computing Surveys_ 54(4), Article 71.** arXiv 2003.02320. This is the standard tutorial-style survey. It covers graph data models (directed edge-labelled graphs/RDF, heterogeneous graphs, property graphs), query languages, schema/ontologies (RDFS/OWL), deductive and inductive knowledge (embeddings, GNNs, rule mining), creation/enrichment, quality, refinement and publication. — [arXiv](https://arxiv.org/abs/2003.02320) [K]; [ACM DOI 10.1145/3447772](https://doi.org/10.1145/3447772) [K]
  - _Why for Retently:_ Its "data models" and "schema" chapters give the vocabulary for deciding between a property graph (Postgres tables or Neo4j-style, edges with attributes such as confidence/source) and RDF. Its "quality/refinement" chapter maps directly to curating an LLM-extracted global concept graph.
- **Ji, S., Pan, S., Cambria, E., Marttinen, P., Yu, P. S. (2022; online 2021). "A Survey on Knowledge Graphs: Representation, Acquisition, and Applications." _IEEE TNNLS_ 33(2):494–514.** arXiv 2002.00388. Taxonomy of KG representation learning (representation space, scoring function, encoder, auxiliary info), knowledge acquisition (KG completion, entity discovery, relation extraction), temporal KGs and applications. — [arXiv](https://arxiv.org/abs/2002.00388) [K]
  - _Why:_ It frames prerequisite discovery as relation extraction / KG completion. That is how Retently should treat new prerequisite edges ("complete the graph"), as opposed to authoring every edge by hand.
- **Wang, Q., Mao, Z., Wang, B., Guo, L. (2017). "Knowledge Graph Embedding: A Survey of Approaches and Applications." _IEEE TKDE_ 29(12):2724–2743.** — [DOI 10.1109/TKDE.2017.2754499](https://doi.org/10.1109/TKDE.2017.2754499) [K]
  - _Why:_ A compact comparison of translational vs. semantic-matching embeddings. Useful if Retently later uses embeddings for concept dedup or link prediction.
- **Nickel, M., Murphy, K., Tresp, V., Gabrilovich, E. (2016). "A Review of Relational Machine Learning for Knowledge Graphs." _Proceedings of the IEEE_ 104(1).** arXiv 1503.00759. Includes the Knowledge Vault framing: combining extracted facts with graph priors. — [arXiv](https://arxiv.org/abs/1503.00759) [K]
  - _Why:_ It justifies fusing LLM-extracted edges with graph-structure priors when scoring confidence.
- **Paulheim, H. (2017). "Knowledge Graph Refinement: A Survey of Approaches and Evaluation Methods." _Semantic Web_ 8(3):489–508.** — [DOI 10.3233/SW-160218](https://doi.org/10.3233/SW-160218) [K]
  - _Why:_ Covers error detection and completion of an existing KG, plus how to evaluate them (gold standard vs. partial gold standard vs. retrospective/manual). Retently's global graph will need exactly this loop.

**Data-model standards (primary specs)**

- **W3C RDF 1.1 Concepts and Abstract Syntax (2014)**: triples (subject, predicate, object), IRIs, literals, blank nodes. — [W3C](https://www.w3.org/TR/rdf11-concepts/) [K]
- **W3C SKOS Reference (2009)**: `skos:Concept`, `broader`/`narrower`/`related`, `ConceptScheme`, plus mapping properties (`exactMatch`, `closeMatch`) between schemes. — [W3C](https://www.w3.org/TR/skos-reference/) [K]
  - _Why:_ SKOS fits "concepts global, curricula as views" closely. One global ConceptScheme holds the concepts. Each curriculum is a separate scheme (or a collection) whose items map to global concepts via `exactMatch`/`closeMatch`. SKOS has no prerequisite relation, so Retently would add a custom `requires` edge.
- **W3C OWL 2 Overview (2012)**: description-logic ontology language. — [W3C](https://www.w3.org/TR/owl2-overview/) [K]
  - _Why:_ Know it exists. It is heavy for a student app; prefer SKOS + property graph.
- **Vrandečić, D., Krötzsch, M. (2014). "Wikidata: A Free Collaborative Knowledgebase." _CACM_ 57(10).** — [DOI 10.1145/2629489](https://doi.org/10.1145/2629489) [K]
  - _Why:_ Wikidata/Wikipedia IDs are the natural external anchor for global concept identity and deduplication. Most prerequisite datasets (RefD, Wiki-based) key on Wikipedia concepts.

**Embeddings**

- **Bordes, A., Usunier, N., García-Durán, A., Weston, J., Yakhnenko, O. (2013). "Translating Embeddings for Modeling Multi-relational Data" (TransE). NeurIPS 2013.** Models a relation as a translation h + r ≈ t, scored by −‖h + r − t‖. — [NeurIPS proceedings](https://papers.nips.cc/paper/2013/hash/1cecc7a77928ca8133fa24680a88d2f9-Abstract.html) [K]
  - _Why:_ The baseline mental model for KG embeddings. TransE cannot represent symmetric or 1-to-N relations well, and prerequisite graphs are full of 1-to-N edges.
- **Sun, Z., Deng, Z.-H., Nie, J.-Y., Tang, J. (2019). "RotatE: Knowledge Graph Embedding by Relational Rotation in Complex Space." ICLR 2019.** Models a relation as a rotation t = h ∘ r with |r_i| = 1. It models symmetry, antisymmetry, inversion and composition. — [arXiv 1902.10197](https://arxiv.org/abs/1902.10197) [K]
  - _Why:_ Prerequisite is antisymmetric and (approximately) transitive/compositional. RotatE-style models can represent those patterns, which matters if Retently uses link prediction to suggest missing prerequisites.
- Related scoring functions: **DistMult** (Yang et al., ICLR 2015, [arXiv 1412.6575](https://arxiv.org/abs/1412.6575)) and **ComplEx** (Trouillon et al., ICML 2016, [arXiv 1606.06357](https://arxiv.org/abs/1606.06357)) [K]. DistMult is symmetric, so it is unsuitable for directed prerequisite edges. ComplEx handles asymmetry.

**KG + LLM construction (2023–2025)**

- **Pan, S., Luo, L., Wang, Y., Chen, C., Wang, J., Wu, X. (2024). "Unifying Large Language Models and Knowledge Graphs: A Roadmap." _IEEE TKDE_.** arXiv 2306.08302. It describes three frameworks: KG-enhanced LLMs, LLM-augmented KGs (including LLM-based KG construction), and synergized LLM+KG. — [arXiv](https://arxiv.org/abs/2306.08302) [K]
  - _Why:_ It describes Retently's architecture almost exactly: an LLM builds the concept graph from notes (LLM-augmented KG), and the graph then grounds question generation (KG-enhanced LLM).
- **Zhu, Y., et al. (2023/2024). "LLMs for Knowledge Graph Construction and Reasoning: Recent Capabilities and Future Opportunities."** arXiv 2305.13168 (published in _World Wide Web_ journal 2024). Evaluates GPT-3.5/4 on entity/relation/event extraction and link prediction. It finds GPT-4 stronger as an inference assistant than as a few-shot information extractor vs. fine-tuned SOTA. — [arXiv](https://arxiv.org/abs/2305.13168) [K]
  - _Why:_ A caution that raw LLM extraction is not automatically SOTA, so plan for verification and fusion steps.
- **Bian, H. (2025). "LLM-empowered Knowledge Graph Construction: A Survey."** arXiv 2510.20345 (reported as ICAIS 2025). It analyzes how LLMs reshape the classical three-layer pipeline of **ontology engineering → knowledge extraction → knowledge fusion**, comparing schema-based vs. schema-free extraction and schema-level/instance-level/hybrid fusion. — [arXiv](https://arxiv.org/abs/2510.20345) [V]
  - _Why:_ The pipeline vocabulary maps onto Retently's stages: fixed schema (Concept, requires, assesses) → per-note extraction → global fusion/dedup.
- **"Are Large Language Models Effective Knowledge Graph Constructors?"** (arXiv 2510.11297, 2025). A hierarchical framework covering triple extraction, coreference, entity de-duplication and source tracing. It identifies schema dependency and entity dedup as open challenges. — [arXiv](https://arxiv.org/abs/2510.11297) [V]
  - _Why:_ Entity dedup ("Bayes rule" vs. "Bayes' theorem") is Retently's biggest global-graph risk. Source tracing (which note produced which edge) supports trust and moderation.
- **Edge, D., et al. (2024). "From Local to Global: A Graph RAG Approach to Query-Focused Summarization" (Microsoft GraphRAG).** arXiv 2404.16130. LLM-extracted entity graph + community detection + community summaries used for retrieval. — [arXiv](https://arxiv.org/abs/2404.16130) [K]
  - _Why:_ A widely used open-source pattern for "extract entities from chunks, merge into one graph, cluster". It is a reasonable engineering baseline for building concept graphs from notes, though it has no prerequisite semantics.

### Inferences

- A **property graph** (nodes = concepts with canonical IDs; edges carrying `type`, `confidence`, `source`, `created_by`) is a better fit for Retently than RDF/OWL. SKOS semantics can be borrowed for the curriculum-view mapping layer.
- KG embeddings are optional for an MVP. The main construction steps are extraction, dedup/fusion and validation, and LLM text embeddings plus an LLM judge are likely sufficient early on.

### Gaps

- No single survey found that targets _educational_ KG data modelling (concept vs. curriculum vs. student-state layering). This design rationale must be synthesised.
- Bian (2025) venue (ICAIS) not independently verified beyond the arXiv listing.

---

## Q2. Established methods and datasets for prerequisite / concept-dependency extraction; how accurate?

### Takeaway

The field moved from Wikipedia link-based measures (RefD, 2015) to feature-based classifiers on MOOC/course data (Pan 2017; Liang 2017/2018), then to neural/GNN models on textbook and lecture corpora (LectureBank, VGAE, 2019–2023), and now to LLM + GNN hybrids (IJCAI 2025–2026). Benchmarks are small: a few hundred to a few thousand concept pairs per domain. Reported F1/accuracy typically falls between about 0.6 and 0.9, and numbers are not comparable across splits. Zero-shot GPT-4-class models reach roughly 0.74–0.81 accuracy/F1 on LectureBank/MOOC splits.

### Cited Findings

**Foundational methods**

- **Talukdar, P. P., Cohen, W. W. (2012). "Crowdsourced Comprehension: Predicting Prerequisite Structure in Wikipedia." 7th Workshop on Innovative Use of NLP for Building Educational Applications (BEA), NAACL-HLT 2012.** The first well-known supervised prerequisite classifier over Wikipedia pages (hyperlink, edit-history and content features, MaxEnt), with crowdsourced labels. — [ACL Anthology W12-2037](https://aclanthology.org/W12-2037/) [K]
  - _Why:_ It established crowdsourced pairwise labels as gold data. Retently can crowdsource "do you need A before B?" votes from its own students.
- **Liang, C., Wu, Z., Huang, W., Giles, C. L. (2015). "Measuring Prerequisite Relations Among Concepts." EMNLP 2015, pp. 1668–1674.** Introduces **RefD** (reference distance). If many Wikipedia articles related to B link to A, but few related to A link to B, then A is likely a prerequisite of B. Roughly: RefD(A,B) = Σ_i w(c_i,B)·r(c_i,A)/Σ_i w(c_i,B) − Σ_i w(c_i,A)·r(c_i,B)/Σ_i w(c_i,A), with a threshold θ deciding A→B, B→A or none. — [ACL Anthology D15-1193](https://aclanthology.org/D15-1193/) [V] (citation verified; formula from paper knowledge [K])
  - _Why:_ A cheap, unsupervised, explainable signal. Retently can compute a RefD analogue over its own corpus ("notes that mention B also mention A, but not vice versa") to propose candidate edges before any LLM call.
- **Pan, L., Li, C., Li, J., Tang, J. (2017). "Prerequisite Relation Learning for Concepts in MOOCs." ACL 2017 (Long), pp. 1447–1456.** Learns concept representations from MOOC video transcripts and defines semantic, contextual and structural features (video order, "complexity level distance", etc.). On three Coursera datasets it reports **F1 gains of 5.9–48.0%** over prior methods. — [ACL Anthology P17-1133](https://aclanthology.org/P17-1133/) [V]; [author PDF](https://keg.cs.tsinghua.edu.cn/persons/jietang/publications/ACL17-Pan-et-al-Prerequisite-Relationship-MOOCs.pdf) [V]
  - _Why:_ Shows that **ordering within course material** is a strong prerequisite signal. Retently can use the order of a student's notes or a syllabus's sections as a weak label.
- **Liang, C., Ye, J., Wu, Z., Pursel, B., Giles, C. L. (2017). "Recovering Concept Prerequisite Relations from University Course Dependencies." AAAI 2017.** Infers concept-level prerequisites from course-level prerequisites (course catalog). Released the widely reused **"University Course" / CMU-style dataset** (often called "University Course Dataset"; the "MOOC" benchmark in later papers is from Liang et al.). — [K; AAAI proceedings — URL not verified this session]
  - _Why:_ Curriculum structure (course A requires course B) propagates to concept edges. This mirrors "curricula as views" run in reverse: curricula supply evidence for global edges.
- **Liang, C., Ye, J., Wang, S., Pursel, B., Giles, C. L. (2018). "Investigating Active Learning for Concept Prerequisite Learning." AAAI 2018 (EAAI).** — [K; URL not verified]
  - _Why:_ Shows that active learning cuts labelling cost. Retently should ask experts or students to label only the most uncertain edges.
- **Gordon, J., Zhu, L., Galstyan, A., Natarajan, P., Burns, G. (2016). "Modeling Concept Dependencies in a Scientific Corpus." ACL 2016.** Topic-model plus cross-entropy/information-flow measures over the ACL Anthology corpus; releases a prerequisite-annotated set of NLP topics. — [ACL Anthology P16-1082](https://aclanthology.org/P16-1082/) [K]
  - _Why:_ An information-theoretic way to infer dependencies from a document corpus. It is relevant because Retently's corpus is many students' notes.
- **Wang, S., Ororbia, A., Wu, Z., Williams, K., Liang, C., Pursel, B., Giles, C. L. (2016). "Using Prerequisites to Extract Concept Maps from Textbooks." CIKM 2016.** Jointly extracts textbook concepts and prerequisite links into a concept map. — [DOI 10.1145/2983323.2983725](https://doi.org/10.1145/2983323.2983725) [K]
  - _Why:_ It is the closest classic analogue of "turn a document into a concept map with prerequisite edges", which is Retently's core flow.
- **Lu, W., et al. (2019). "Concept Extraction and Prerequisite Relation Learning from Educational Data." AAAI 2019.** iPRL combines learning-based and recovery-based models using dependencies among learning materials. — [AAAI OJS](https://ojs.aaai.org/index.php/AAAI/article/view/5033) [V]
- **Roy, S., Madhyastha, M., Lawrence, S., Rajan, V. (2019). "Inferring Concept Prerequisite Relations from Online Educational Resources" (PREREQ). IAAI/AAAI 2019.** Pairwise-link LDA topic embeddings + Siamese network. — [arXiv 1811.12640](https://arxiv.org/abs/1811.12640) [V] (note: one search aggregator mislabelled the authors as "Liang et al."; the arXiv listing is Roy et al.)

**Datasets / benchmarks**

- **Yu, J., Luo, G., Xiao, T., et al. (2020). "MOOCCube: A Large-scale Data Repository for NLP Applications in MOOCs." ACL 2020, pp. 3135–3142.** Over **700 MOOC courses, about 100k concepts, about 8 million student behaviours**, linked to external resources. Includes a prerequisite-discovery task. — [ACL Anthology 2020.acl-main.285](https://aclanthology.org/2020.acl-main.285/) [V]
  - _Why:_ The largest public resource that combines concepts, prerequisites and student behaviour. It suits pretraining or evaluating Retently's edge classifier and testing whether learner behaviour (who fails what after what) improves edges.
- **Yu, J., et al. "Exploring Student Behavior for Prerequisite Relations" (Tsinghua KEG).** Uses student behaviour patterns in MOOCs to improve prerequisite discovery. — [PDF](https://keg.cs.tsinghua.edu.cn/persons/xubin/papers/Exploring-Student-Behavior-Prerequisite-Relations.pdf) [V] (venue/year not confirmed this session)
  - _Why:_ Per-student state can feed back into the global graph. Systematic failure on B after weakness on A is evidence for A→B.
- **Li, I., Fabbri, A. R., Tung, R. R., Radev, D. R. (2019). "What Should I Learn First: Introducing LectureBank for NLP Education and Prerequisite Chain Learning." AAAI 2019** (arXiv 1811.12181). **1,352 English lecture files**, a topic taxonomy and **208 manually labelled prerequisite-relation topics**. Evaluates graph-based neural and non-neural classifiers. — [arXiv](https://arxiv.org/abs/1811.12181) [V]
  - _Why:_ Lecture slides are close to student notes. LectureBank (and LectureBank 2.0 / LectureBankCD) is the main benchmark used by the LLM papers below.
- **Fabbri, A. R., Li, I., Trairatvorakul, P., et al. (2018). "TutorialBank: A Manually-Collected Corpus for Prerequisite Chains, Survey Extraction and Resource Recommendation." ACL 2018.** — [ACL Anthology P18-1057](https://aclanthology.org/P18-1057/) [K]
- **Li, I., Yan, V., Li, T., Qu, R., Radev, D. (2021). "Unsupervised Cross-Domain Prerequisite Chain Learning using Variational Graph Autoencoders." ACL 2021.** Transfers prerequisite knowledge from an annotated domain (NLP) to new domains (e.g., CV, bioinformatics) using a VGAE over a resource–concept graph. Introduces the LectureBankCD cross-domain data. — [arXiv 2105.03505](https://arxiv.org/abs/2105.03505) [V]
  - _Why:_ Retently will have labelled edges in a few subjects and none in others. Cross-domain transfer addresses exactly this cold-start problem.
- **PRELEARN (EVALITA 2020)**: Italian shared task on prerequisite learning over Wikipedia pages in four domains (Alzetta et al.). — [Gap: URL not verified]

**Recent neural/GNN and LLM-hybrid methods (2023–2026)**

- **"A Graph Neural Network Model for Concept Prerequisite Relation Extraction." CIKM 2023.** Heterogeneous-graph GNN with node attention; reports SOTA on benchmark data. — [ACM DOI 10.1145/3583780.3614761](https://dl.acm.org/doi/10.1145/3583780.3614761) [V]
- **"Concept Prerequisite Relation Prediction by Using Permutation-Equivariant Directed Graph Neural Networks"** (arXiv 2312.09802, 2023). Directed GNN that respects edge direction. — [arXiv](https://arxiv.org/abs/2312.09802) [V]
- **DGCPL: "Dual Graph Distillation for Concept Prerequisite Relation Learning." IJCAI 2025.** Builds a knowledge-perspective graph and a learning-behaviour graph and distils them into a teacher model. — [IJCAI 2025](https://ijcai.org/proceedings/2025/930) [V]
- **LECDPR: "LLM Enhancement and Concept-Document Interactive Modeling for Prerequisite Relation Prediction." IJCAI 2026.** LLM semantic embeddings + GNN + contrastive alignment; outperforms baselines on three datasets. Its baseline table reports a GPT-4o-mini–class model at about **0.79 accuracy on LectureBank and about 0.81 on MOOC** (per search-engine reading of the paper; verify in the PDF). — [IJCAI 2026](https://ijcai.org/proceedings/2026/567) [V, numbers secondhand]
- **ProPRL: "Property-Aware Prerequisite Relation Learning in Educational Knowledge Graphs"** (arXiv 2608.03006, 2026). Evaluates on MOOC (Liang et al. 2017) and LectureBank (Li et al. 2019). It explicitly exploits relation properties such as antisymmetry and transitivity. — [arXiv](https://arxiv.org/abs/2608.03006) [V, abstract not read in full]
  - _Why (all four):_ The current state of the art combines LLM text understanding with graph structure. An LLM-only pipeline leaves accuracy on the table, and structural constraints (no cycles, transitivity) help.
- **Survey-like source:** a 2024 _Journal of Educational Data Mining_ article on prerequisite detection for educational knowledge graphs contains a literature survey of the area. — [JEDM PDF](https://jedm.educationaldatamining.org/index.php/JEDM/article/download/737/216) [V, exact title/authors not confirmed]
- **Layoun, J.-C. (2024). PhD/Master's thesis, Polytechnique Montréal**, on concept prerequisite learning. — [PDF](https://publications.polymtl.ca/58219/1/2024_Jean-CharlesLayoun.pdf) [V, contents not read]

**Formal properties**

- Prerequisite is commonly treated as **binary, anti-reflexive, antisymmetric and transitive**, so concept graphs should be DAGs. — [CEUR-WS Vol-2384 paper02](https://ceur-ws.org/Vol-2384/paper02.pdf) [V (search snippet)]

### Inferences

- Accuracy figures are dataset-specific and small-sample. Retently should build **its own held-out gold set** (for example 300–500 expert-labelled concept pairs per subject) instead of relying on published numbers.
- Signals that transfer well to a notes app: (1) RefD-style asymmetric co-reference in the corpus; (2) ordering within notes or syllabi; (3) LLM judgement; (4) learner-performance evidence from per-student state. A hybrid scorer plus a DAG constraint (cycle breaking) is the pragmatic design.

### Gaps

- RefD's exact reported accuracy (on its Wikipedia CS/Math pairs) could not be extracted: the PDF text layer did not parse this session.
- Exact URLs for Liang et al. AAAI 2017/2018 and PRELEARN not verified.
- No cross-paper, apples-to-apples leaderboard exists; numbers depend on split and negative sampling.

---

## Q3. How do educational KGs / Q-matrices get built and validated (expert, data-driven, hybrid)? What is the math?

### Takeaway

A Q-matrix is a binary item × skill matrix, originally authored by experts and then validated or refined with response data. DINA is the standard model linking Q, latent mastery and responses. Data-driven methods (Liu–Xu–Ying 2012; de la Torre 2008; de la Torre & Chiu 2016; Barnes's Q-matrix method; NMF; Learning Factors Analysis) can estimate or correct Q from responses. Hybrid "expert draft → data refinement" is the norm. Validation usually changes only a small fraction of entries, but each error biases mastery estimates.

### Cited Findings

**The math**

- **Q-matrix:** Q ∈ {0,1}^{J×K}, where q_jk = 1 if item j requires skill k. Introduced in **Tatsuoka, K. K. (1983). "Rule Space: An Approach for Dealing with Misconceptions Based on Item Response Theory." _Journal of Educational Measurement_ 20(4):345–354.** — [DOI 10.1111/j.1745-3984.1983.tb00212.x](https://doi.org/10.1111/j.1745-3984.1983.tb00212.x) [K]
- **DINA ("deterministic input, noisy-and-gate"):** Student i has a mastery vector α_i ∈ {0,1}^K. The ideal response is η_ij = ∏_k α_ik^{q_jk} (1 only if all required skills are mastered). P(X_ij = 1 | α_i) = (1 − s_j)^{η_ij} · g_j^{1−η_ij}, with slip s_j and guess g_j. **Junker, B. W., Sijtsma, K. (2001). "Cognitive Assessment Models with Few Assumptions, and Connections with Nonparametric IRT." _Applied Psychological Measurement_ 25(3):258–272.** — [DOI 10.1177/01466210122032064](https://doi.org/10.1177/01466210122032064) [K]
  - _Why:_ DINA is the simplest principled bridge from "question → concepts" (Q) to per-student mastery (α). Retently's per-student state is α (or a probabilistic version), and its question→concept tags are Q.
- **Prerequisite structure inside CDMs:** attribute hierarchies restrict permissible α patterns. Leighton, Gierl & Hunka's Attribute Hierarchy Method (2004, JEM) formalises this. — [DOI 10.1111/j.1745-3984.2004.tb01121.x](https://doi.org/10.1111/j.1745-3984.2004.tb01121.x) [K]
  - _Why:_ This is how a prerequisite graph enters student modelling. If A→B, then mastering B without A is implausible, which shrinks the state space and lets evidence propagate.

**Validation and data-driven Q estimation**

- **de la Torre, J. (2008). "An Empirically Based Method of Q-Matrix Validation for the DINA Model: Development and Applications." _Journal of Educational Measurement_ 45(4):343–362** (δ-method; requires an expert starting Q). — [DOI 10.1111/j.1745-3984.2008.00069.x](https://doi.org/10.1111/j.1745-3984.2008.00069.x) [K]; contrast with data-driven approach noted in [PMC3733574](https://pmc.ncbi.nlm.nih.gov/articles/PMC3733574) [V]
- **de la Torre, J., Chiu, C.-Y. (2016). "A General Method of Empirical Q-matrix Validation." _Psychometrika_ 81:253–273** (G-DINA–based, PVAF criterion). — [Cambridge Core](https://www.cambridge.org/core/journals/psychometrika/article/general-method-of-empirical-qmatrix-validation/678D0AF47D7F25FE8C5899AC12554690) [V]
- **Liu, J., Xu, G., Ying, Z. (2012). "Data-Driven Learning of Q-Matrix." _Applied Psychological Measurement_ 36(7):548–564.** Estimates Q from responses by minimising a loss built on a T-matrix linking Q to response patterns, and proves consistency (estimated Q → true Q as examinees grow). Companion: "Learning Item-Attribute Relationship in Q-Matrix Based Diagnostic Classification Models" (arXiv 1106.0721). — [arXiv 1106.0721](https://arxiv.org/abs/1106.0721) [V]; [PMC summary](https://pmc.ncbi.nlm.nih.gov/articles/PMC3733574) [V]
  - _Why:_ It proves Q can in principle be learned from data, but this needs many examinees per item, which Retently's per-note generated questions will not have. Hence LLM tagging plus light data correction.
- Q-matrix errors **bias item parameters and misclassify examinees**. An applied physics study (arXiv 2609.09584) reports validation changed only **2.7% of possible item–LO codings (20 of 754)**. — [arXiv 2609.09584](https://arxiv.org/abs/2609.09584) [V (search snippet)]
- **Barnes, T. (2005). "The Q-matrix Method: Mining Student Response Data for Knowledge." AAAI 2005 Workshop on Educational Data Mining.** Hill-climbing Q extraction from responses. — [K; URL not verified]
- **Desmarais, M. C. (2012). "Mapping Question Items to Skills with Non-negative Matrix Factorization." _SIGKDD Explorations_ 13(2).** — [DOI 10.1145/2207243.2207248](https://doi.org/10.1145/2207243.2207248) [K]
- **Cen, H., Koedinger, K., Junker, B. (2006). "Learning Factors Analysis — A General Method for Cognitive Model Evaluation and Improvement." ITS 2006, LNCS 4053.** Searches over KC-model refinements (split/merge KCs) scored by AFM/logistic-regression fit. This is the basis of DataShop "KC model" improvement. — [DOI 10.1007/11774303_17](https://doi.org/10.1007/11774303_17) [K]
  - _Why:_ "Split/merge a concept when learning curves are not smooth" is a concrete, data-driven rule for refining the granularity of Retently's global concepts.
- **Koedinger, K. R., Corbett, A. T., Perfetti, C. (2012). "The Knowledge-Learning-Instruction Framework." _Cognitive Science_ 36(5):757–798.** Defines **knowledge components (KCs)**, the unit that concept tags should target. — [DOI 10.1111/j.1551-6709.2012.01245.x](https://doi.org/10.1111/j.1551-6709.2012.01245.x) [K]

**Data-driven prerequisite structure from student performance (EDM line)**

- **Scheines, R., Silver, E., Goldin, I. (2014). "Discovering Prerequisite Relationships among Knowledge Components." EDM 2014** (causal discovery over KC mastery). — [K; URL not verified]
- **Chen, Y., González-Brenes, J. P., Tian, J. (2016). "Joint Discovery of Skill Prerequisite Graphs and Student Models." EDM 2016.** — [K; URL not verified]
- **Chen, P., Lu, Y., Zheng, V. W., Pian, Y. (2018). "Prerequisite-Driven Deep Knowledge Tracing." IEEE ICDM 2018.** Uses prerequisite edges as constraints in DKT. — [K; URL not verified]
- Knowledge-tracing background: **Corbett & Anderson (1994) BKT**, _UMUAI_ 4:253–278 ([DOI 10.1007/BF01099821](https://doi.org/10.1007/BF01099821) [K]); **Piech et al. (2015) Deep Knowledge Tracing, NeurIPS** ([arXiv 1506.05908](https://arxiv.org/abs/1506.05908) [K]).
  - _Why:_ Per-student state = BKT/DKT-style mastery per global concept. Prerequisite edges let evidence on B update belief about A, and the reverse.

**Educational KG construction systems**

- **Chen, P., Lu, Y., Zheng, V. W., Chen, X., Yang, B. (2018). "KnowEdu: A System to Construct Knowledge Graph for Education." _IEEE Access_ 6.** Pipeline: concept extraction from curriculum/textbooks (sequence labelling), then prerequisite (educational relation) mining from student assessment data via association rules. — [DOI 10.1109/ACCESS.2018.2839607](https://doi.org/10.1109/ACCESS.2018.2839607) [K]
  - _Why:_ A full-stack hybrid template: text for nodes, learner data for edges. This is close to Retently's eventual architecture.

### Inferences

- The recommended Retently pattern is a **hybrid**. LLM/expert-drafted Q (question→concept tags) and prerequisite edges become a prior. Student response data then refines them over time (δ-method / LFA-style checks once enough responses accumulate per concept). Curricula act as _views_, i.e. subsets of global concepts with their own ordering.
- A probabilistic DINA/BKT with prerequisite constraints is the simplest defensible per-student model.

### Gaps

- No source found that validates Q-matrices for **auto-generated** items with sparse responses (Retently's regime). This is an open research problem.

---

## Q4. Recent LLM-based approaches to building concept graphs or tagging items to concepts; how are they evaluated?

### Takeaway

2024–2026 work shows that (i) LLMs can recover NLP concept prerequisite graphs zero-shot competitively with supervised models (CGLLM, Graphusion); (ii) LLMs can tag questions to KCs with good accuracy when given concept definitions and retrieved demonstrations (MathKnowCT, KnowTS, multi-agent); (iii) LLM-generated KCs match human ones only moderately (35–56%), but experts often prefer the LLM's. Evaluation is against expert gold labels (precision/recall/F1/accuracy), plus human Likert ratings, plus downstream knowledge-tracing gains.

### Cited Findings

**Concept-graph / prerequisite construction with LLMs**

- **Yang, R., Yang, B., Ouyang, S., She, T., Feng, A., Jiang, Y., Lecue, F., Lu, J., Li, I. (2024). "Leveraging Large Language Models for Concept Graph Recovery and Question Answering in NLP Education."** arXiv 2402.14293. LLM **zero-shot concept-graph recovery is competitive with supervised methods (avg. +3% F1)**. Introduces **TutorQA** (500 expert-verified QA pairs, 5 tasks). The **CGLLM** pipeline (concept graph + LLM) gives **up to +26% F1** on TutorQA, and humans judge its answers to contain more fine-grained concepts. — [arXiv](https://arxiv.org/abs/2402.14293) [V]
  - _Why:_ The most direct evidence that (a) an LLM can build a prerequisite concept graph, and (b) feeding that graph back into generation improves educational answers. This is Retently's loop: notes → graph → questions.
- **Yang, R., et al. (2024). "Graphusion: Leveraging Large Language Models for Scientific Knowledge Graph Fusion and Construction in NLP Education"** (arXiv 2407.10794). A newer version is titled "Graphusion: A RAG Framework for Knowledge Graph Construction with a Global Perspective" (arXiv 2410.17600). Zero-shot KG construction from free text with a **global fusion module** (entity merging, conflict resolution, new-triplet discovery). **Link prediction up to 10% above supervised baselines**. Human scores **2.92/3 for concept extraction and 2.37/3 for relation recognition**. TutorQA expanded to 6 tasks / 1,200 QA pairs. Zero-shot GPT-4 on a LectureBankCD link-prediction split reached about **0.764 accuracy / 0.739 F1** (secondhand from search; verify in the PDF). — [arXiv 2407.10794](https://arxiv.org/abs/2407.10794) [V]; [arXiv 2410.17600](https://arxiv.org/abs/2410.17600) [V]
  - _Why:_ Graphusion's **local extraction → global fusion** design is the pattern Retently needs for "per-note extraction, single shared global graph". Relation recognition (2.37/3) is clearly weaker than concept extraction (2.92/3), so prerequisite edges need more verification than nodes.
- **"Learning Structure and Knowledge Aware Representation with LLMs for Concept Recommendation"** (arXiv 2405.12442, 2024). Uses GPT-3.5 to write concept explanations conditioned on each concept's prerequisites/successors, then a graph adapter maps text embeddings into graph-aware space. — [arXiv](https://arxiv.org/abs/2405.12442) [V]
  - _Why:_ Shows how to obtain concept embeddings that reflect both meaning and prerequisite position, which is useful for "what to study next" recommendations from per-student state.
- **LECDPR (IJCAI 2026)** and **ProPRL (arXiv 2026)**: see Q2. LLM + GNN hybrids currently top the LectureBank/MOOC benchmarks. — [IJCAI](https://ijcai.org/proceedings/2026/567) [V]; [arXiv 2608.03006](https://arxiv.org/abs/2608.03006) [V]
- **"A Prompt-based Approach for Discovering Prerequisite Relations Among Concepts"** (EAI proceedings, 2023). — [EUDL PDF](https://eudl.eu/pdf/10.4108/eai.24-11-2023.2343577) [V, contents not read]
- **"How Well Do LLMs Predict Prerequisite Skills? Zero-Shot Comparison to Expert-Defined Concepts"** (2025/2026). Zero-shot LLM prerequisite prediction evaluated against the **ESCO** skills taxonomy. — [ResearchGate](https://www.researchgate.net/publication/400701308_How_Well_Do_LLMs_Predict_Prerequisite_Skills_Zero-Shot_Comparison_to_Expert-Defined_Concepts) [V, venue/numbers not confirmed]

**Item → concept (KC) tagging with LLMs**

- **Li, H., Xu, T., Tang, J., Wen, Q. (2024). "Automate Knowledge Concept Tagging on Math Questions with LLMs."** arXiv 2403.17281. Benchmarks multiple LLMs on tagging and releases the **MathKnowCT** dataset (K-12 math). It finds LLMs promising for zero/few-shot tagging. — [arXiv](https://arxiv.org/abs/2403.17281) [V]
- **Li, H., et al. (2024). "Knowledge Tagging System on Math Questions via LLMs with Flexible Demonstration Retriever" (KnowTS).** arXiv 2406.13885. Zero/few-shot tagging using **question text + concept definitions**, with an RL-trained demonstration retriever. Dataset covers 24 concepts from Grades 1–3. — [arXiv](https://arxiv.org/abs/2406.13885) [V]
  - _Why:_ Tagging works best when each global concept has a **definition** and a few **exemplar items**. Retently's concept nodes should store both.
- **"Knowledge Tagging with Large Language Model based Multi-Agent System"** (arXiv 2409.08406, 2024). Splits the tag judgement across several LLM agents, each handling a sub-problem. Reports better performance than single-LLM baselines on MathKnowCT. — [arXiv](https://arxiv.org/abs/2409.08406) [V]
- **Moore, S., Schmucker, R., Mitchell, T., Stamper, J. (2024). "Automated Generation and Tagging of Knowledge Components from Multiple-Choice Questions." Learning @ Scale 2024** (DOI 10.1145/3657604.3662030; arXiv 2405.20526). GPT-4 generated KCs for Chemistry and E-Learning MCQs. The best strategy **matched human KCs on 56% (Chemistry) and 35% (E-Learning)** of questions, with higher match rates in the top-5. **When mismatched, experts preferred LLM KCs about two-thirds of the time** (significant in both domains). Also proposes an **ontology-induction algorithm** that clusters questions by KC without labels. — [arXiv](https://arxiv.org/abs/2405.20526) [V]
  - _Why:_ The closest analogue to Retently, since free-generated concepts come from items. Low exact-match rates mean **canonicalisation against a global concept list** is essential. The ontology-induction idea is a way to bootstrap global concepts.
- **Ozyurt, Y., Feuerriegel, S., Sachan, M. (2024/2025). "Automated Knowledge Concept Annotation and Question Representation Learning for Knowledge Tracing" (KCQRL).** arXiv 2410.01727 (ICLR 2025). An LLM solves each question step by step and annotates which steps require which KCs, then contrastively learns question/KC embeddings. Plugging these into many KT models improves them. — [arXiv](https://arxiv.org/abs/2410.01727) [V; venue K]
  - _Why:_ Demonstrates the full chain **LLM tagging → better per-student knowledge tracing**, which is the downstream evaluation Retently ultimately cares about.
- **Non-LLM comparison:** a RoBERTa multi-label tagger (LHABS) on about 22.5k Chinese high-school math problems, with GPT-3.5/GPT-4 zero-shot compared on 100 items. — [ScienceDirect, Expert Systems with Applications 2024](https://www.sciencedirect.com/science/article/abs/pii/S0957417424030999) [V, numbers not read]
- **Survey of generative IE with LLMs**: Xu, D., et al. (2023/2024). "Large Language Models for Generative Information Extraction: A Survey" (arXiv 2312.17617). — [arXiv](https://arxiv.org/abs/2312.17617) [V]

**How they are evaluated (summary of practice)**

- Edge/link level: accuracy, P/R/F1 against expert-labelled pairs (LectureBank, MOOC, University Course, MOOCCube). — [2402.14293](https://arxiv.org/abs/2402.14293), [2407.10794](https://arxiv.org/abs/2407.10794) [V]
- Node level: human Likert ratings of extracted concepts and relations (e.g., Graphusion 2.92/2.37 out of 3). — [2407.10794](https://arxiv.org/abs/2407.10794) [V]
- Tagging: exact/top-k match with expert KCs, plus expert preference on disagreements. — [2405.20526](https://arxiv.org/abs/2405.20526) [V]
- Downstream: QA quality on TutorQA, and knowledge-tracing AUC gains. — [2402.14293](https://arxiv.org/abs/2402.14293), [2410.01727](https://arxiv.org/abs/2410.01727) [V]

### Inferences

- For Retently, a defensible evaluation plan has three parts: (1) a small expert gold set of concept pairs and of question→concept tags per subject; (2) human ratings of extracted concepts; (3) a downstream metric, such as whether graph-aware scheduling or knowledge tracing predicts next-answer correctness better than a no-graph baseline.
- Design implication: store each global concept with **canonical name, aliases, definition, external ID (Wikidata), exemplar questions**. Store each edge with **type, confidence, provenance, and verification status**. Run LLM tagging against this candidate list (retrieval + few-shot) instead of letting the LLM invent free-text concepts.

### Gaps

- Few LLM papers outside math and NLP education. Concept-graph quality for other subjects (biology, history) is largely unmeasured.
- Exact GPT-4 zero-shot numbers on LectureBank/MOOC come from search-engine summaries of Graphusion and LECDPR. Verify against the PDFs before quoting.
- No study found that evaluates **shared, multi-user** concept graphs built from many learners' personal notes (dedup and consensus across users). This is novel territory for Retently.
