# Research gaps, venues and a publication roadmap for Retently's student-modelling engine

Research date: 2026-12-06. Every venue date below is a snapshot from that date. Several come from third-party aggregators (beri.net) and must be re-checked on the official site before planning around them.

Retently's engine, for reference: it turns student notes into questions, captures confidence (Sure / Think so / No idea) before the options are shown, and logs correctness, latency and the chosen distractor. It schedules items with FSRS-6, flags "Sure + wrong" answers as misconceptions, and is adding a shared GATE-CS concept graph, per-concept mastery and a teaching engine that is aware of prerequisites.

---

## Q1. What are 3–6 concrete, feasible, novel research contributions for this engine? (Including open problems in the literature and whether confidence-before-reveal + spaced repetition + concept-level KT has been combined before)

### Takeaway

I found no published model or system that combines all three: confidence captured before the options are shown, item-level spaced-repetition scheduling (FSRS) and concept-level knowledge tracing over a prerequisite graph. Each piece exists on its own, and the closest "combination" is a commercial product (Amplifire) with no independent peer-reviewed evaluation. Recent surveys name open problems that Retently's data speaks to directly: KT that uses extra signals, LLM-enhanced KT, uncertainty, forgetting and concept graphs. The clearest publishable gap is **metacognitive (confidence-aware) knowledge tracing and scheduling**. The second is a **public dataset that pairs confidence, distractor choice and latency on LLM-generated items**.

### Cited Findings

**Open problems stated in surveys (2022–2026)**

- Shen et al., "A Survey of Knowledge Tracing: Models, Variants, and Applications" (arXiv 2105.15106, revised April 2024; published in IEEE TLT vol. 17, pp. 1898–1919) ends with a list of future research directions. I saw only snippets of that section, not the full text. — [arXiv 2105.15106](https://arxiv.org/pdf/2105.15106)
- Abdelrahman, Wang & Nunes, "Knowledge Tracing: A Survey" (ACM Computing Surveys, 2023; arXiv 2201.06953) discusses research gaps and future directions. It describes models that combine question embeddings, KC-graph embeddings and forgetting features through gating, which shows that graph + forgetting is already an established line of work. — [ACM CSUR](https://dl.acm.org/doi/10.1145/3569576); [arXiv](https://www.arxiv.org/pdf/2201.06953)
- Cho, AlMamlook & Gharaibeh (arXiv 2412.09248, Dec 2024) is a systematic review of KT + LLMs covering 2020–2024. It finds LLM-for-KT is "an emerging research field" with limited exploration so far. LLMs can generate semantic information about questions and concepts, which enables inductive KT that ID-based models cannot do. — [arXiv 2412.09248](https://arxiv.org/pdf/2412.09248)
- A survey and taxonomy of LLM-based KT (ITS 2025, LNCS vol. 15723) groups LLM roles into LLM-enhanced, LLM-integrated and LLM-standalone. Its open challenges are feature fusion, real-time and unstructured inputs, prompt design and explainability. — [Korea Univ. repository](https://pure.korea.ac.kr/en/publications/a-comprehensive-survey-andtaxonomy-onlarge-language-model-based-k-2/)
- Hooshyar et al. (arXiv 2512.23036, Dec 2025) compare DKT with an LLM. DKT reached AUC ≈ 0.83 on next-step correctness and beat the LLM in every setting, both zero-shot and fine-tuned. Fine-tuning improved the LLM by about 8% AUC but it still trailed DKT by about 6%. The LLM also showed temporal inconsistency when updating mastery. The authors argue that LLMs alone fall short for learner modelling. — [arXiv 2512.23036](https://arxiv.org/pdf/2512.23036)
- Shukurlu (arXiv 2504.15163, 2025) surveys loss-augmented KT and lists hybrid loss strategies and context-aware modelling as future directions. — [arXiv 2504.15163](https://arxiv.org/html/2504.15163v1)
- A Nov 2025 review of LLM student simulators argues that KT architectures are the foundation for the "cognitive engine" of simulated students. — [arXiv 2511.06078](https://arxiv.org/pdf/2511.06078)

**Uncertainty, confidence and metacognition in KT (closest works)**

- KeenKT (arXiv 2512.18709) uses a "confidence factor" taken from the model's own variance output, not from student self-reports. — [arXiv 2512.18709](https://arxiv.org/pdf/2512.18709)
- Uncertainty-aware KT (UKT, arXiv 2501.05415) represents uncertainty with stochastic distribution embeddings. This is model uncertainty, not learner confidence. — [arXiv 2501.05415](https://arxiv.org/pdf/2501.05415)
- An EDM 2024 poster ("Uncertainty-preserving deep KT with state-space models", Dynamic LENS) reports epistemic uncertainty alongside its predictions. — [EDM 2024 proceedings](https://educationaldatamining.org/edm2024/proceedings/2024.EDM-posters.108/index.html)
- A study on Eedi data ran Monte Carlo dropout over DKT, SAKT, AKT and an LLM transformer. High predictive entropy flagged both model errors and student misconceptions. Eedi items have one key plus three distractors written to reveal specific misconceptions. This is the closest public analogue to Retently's "chosen distractor" signal. — [Lacuna summary](https://lacuna.tiptreesystems.com/work/uncertainty-aware-knowledge-tracing-models/wrk_f670abf04099e6092b7337142eb8eb90) (secondary summary; the primary paper should be located)
- "Targeting Metacognition by Incorporating Student-Reported Confidence Estimates on Self-Assessment Quizzes" (ACM SIGCSE 2021) collected a confidence rating on each quiz answer. Repeated confidence reporting did not improve metacognitive accuracy over time, and the paper challenges the assumption that high performers are always well calibrated. — [ACM DL](https://dl.acm.org/doi/abs/10.1145/3408877.3432377)
- A 2026 preprint (arXiv 2606.28881) reports that a LightGBM model was better calibrated than student self-reports (ECE 0.068 vs 0.109), while self-reported confidence separated correct from incorrect attempts better. Removing the self-report feature cut AUC from 0.878 to 0.649. It is a preprint and not peer-reviewed. — [arXiv 2606.28881](https://arxiv.org/pdf/2606.28881)
- An ASEE work-in-progress paper found correctness rises with self-reported certainty, so certainty makes quiz items informative beyond percent correct. — [ASEE PEER](https://peer.asee.org/wip-self-reported-certainty-in-engineering-students-knowledge-of-bioinstrumentation-and-validity-of-statements-from-peers-and-llms.pdf)
- Open learner model work (Univ. of Birmingham) shows students how their confidence aligns with the system's model, to support knowledge monitoring. — [Birmingham](https://research.birmingham.ac.uk/en/publications/visualising-alignment-to-support-students-judgment-of-confidence-/)

**Spaced repetition plus KT/forgetting, and graph plus forgetting**

- A 2026 preprint (arXiv 2608.11245) pairs a forgetting-aware KT model with an RL-based spaced-repetition scheduler for language learning. It is the closest "KT + scheduling" combination I found, but it uses no confidence signal and no concept prerequisite graph. — [arXiv 2608.11245](https://arxiv.org/pdf/2608.11245)
- DGMN (Deep Graph Memory Networks) combines GNNs with memory for forgetting-aware KT over a dynamic KC graph. — [ResearchGate](https://www.researchgate.net/publication/353995766_Deep_Graph_Memory_Networks_for_Forgetting-Robust_Knowledge_Tracing)
- "Personalized Forgetting Mechanism with Concept-Driven Knowledge Tracing" (arXiv 2404.12127) models forgetting at the concept level. — [arXiv 2404.12127](https://arxiv.org/pdf/2404.12127)
- KARL (arXiv 2402.12291) adds knowledge-aware retrieval and text representations to flashcard scheduling. — [arXiv 2402.12291](https://arxiv.org/pdf/2402.12291)
- Memdora (arXiv 2607.25096) notes that FSRS and KARL "are built on recall performance rather than confidence". — [arXiv 2607.25096](https://arxiv.org/pdf/2607.25096)
- The open srs-benchmark uses about 727M Anki reviews from 10k users (`anki-revlogs-10k` on Hugging Face). Evaluated on 9,999 collections without same-day reviews, FSRS-6 scores Log Loss 0.3460, RMSE(bins) 0.0653 and AUC 0.7034. RWKV-Instant is best (AUC 0.8329, log loss 0.2773). The metrics are log loss and RMSE(bins) for calibration and AUC for discrimination. The page does not use the term "knowledge tracing", and its data has no confidence-before-reveal or distractor fields. — [srs-benchmark GitHub](https://github.com/open-spaced-repetition/srs-benchmark)

**Hypercorrection: the theory behind "Sure + wrong"**

- High-confidence errors are corrected more readily after feedback (the hypercorrection effect). The mechanism is still debated: attention to feedback versus prior knowledge. — [Hypercorrection in the classroom (ResearchGate)](https://www.researchgate.net/publication/325252938_Hypercorrection_of_high-confidence_errors_in_the_classroom)
- A secondhand summary of Butler's work says the benefit lasts about a week, after which high-confidence errors can come back. That points to scheduling a re-test inside that window. This is a blog summary and needs checking against the original. — [Durrington Research School](https://researchschool.org.uk/durrington/news/the-hypercorrection-effect-spaced-practice-and-remote-learning)

**Closest "combination" (commercial, not peer-reviewed)**

- Amplifire's "Confidence-Based Learning" asks for an answer plus confidence, flags "confidently held misinformation" and schedules "Smart Refreshers" 2–6 weeks later on items the learner struggled with. It cites hypercorrection. Its effectiveness figures (25–35% misinformation rates, learning time "cut in half") come from the vendor, and I found no independent trials. Its confidence is not captured before the options are shown, and it publishes no concept-graph KT. — [Amplifire CHM explainer](https://amplifire.com/resource/what-is-confidently-held-misinformation-amplifires-patented-confidence-based-learning-approach-explained); [Amplifire white paper](https://amplifire.com/wp-content/uploads/2024/04/Confidently-Held-Misinformation-1.pdf)
- An independent study (3 experiments, n = 1,551) found quizzes improved memory for misinformation debunks but did not reduce belief in the misinformation. This is a caution that "correcting" a misconception is not the same as changing the belief. — [NSF PAR](https://par.nsf.gov/biblio/10527663)

**LLM-generated question quality (open evaluation problems)**

- D-GEN (arXiv 2504.13439) proposes ways to evaluate distractors: whether they keep the discriminating power of human-written distractors, and comparisons of model-confidence distributions. — [arXiv 2504.13439](https://arxiv.org/html/2504.13439v2)
- Biancini et al. (arXiv 2506.04851) had 21 experts rate LLM-generated MCQs and stress that MCQ quality depends heavily on the distractors. — [arXiv 2506.04851](https://arxiv.org/html/2506.04851v1)
- A Springer 2024 study checks LLM MCQs against item-writing guidelines and argues human evaluation is still needed for semantic correctness. — [Springer SN CS](https://link.springer.com/article/10.1007/s42979-024-02963-6)
- A 2025 study evaluates LLM-generated distractors. — [SciTePress 2025](https://www.scitepress.org/publishedPapers/2025/134603/pdf/index.html)

### Inferences

Candidate contributions, ranked by feasibility first and then novelty. Feasible means an undergraduate team can finish it in 3–9 months.

1. **Dataset/resource paper: "A Confidence-Before-Reveal Retrieval-Practice Dataset with Distractor Choices, Latencies and LLM-Generated Items (GATE-CS)".** Feasibility: high. Novelty: medium-high. No public KT or SRS dataset I found pairs confidence captured before options appear with distractor choice and FSRS schedules. srs-benchmark has no confidence field, and Eedi has distractors but no pre-reveal confidence. Run pyKT and srs-benchmark baselines on it. The contribution is a dataset, benchmark tasks and baseline results. Venue: EDM short paper or poster, or the EDM/LAK dataset-and-benchmark topic. (EDM lists "publishing useful educational datasets" under reproducibility.)
2. **Short empirical paper: "Does Pre-Reveal Confidence Improve Recall Prediction? Adding Metacognitive Signals to FSRS and DKT".** Feasibility: high. Novelty: high. Add confidence (and latency) as features or state modifiers in FSRS-6, using FSRS ratings or a stability prior, and in DKT/AKT/simpleKT. Report AUC, log loss and RMSE(bins) with and without confidence, plus ablations: confidence only, latency only, distractor only. The arXiv 2606.28881 preprint (AUC 0.878→0.649 without self-report) suggests the effect size could be large. Venue: EDM short paper, or AIED short or late-breaking results.
3. **"Sure + wrong" as a misconception detector, with a hypercorrection-aware schedule.** Feasibility: medium, because it needs a cohort study. Novelty: high. Test whether high-confidence errors (a) cluster on specific distractors, i.e. systematic misconceptions, and (b) benefit from an early re-test, about 1–7 days, compared with standard FSRS intervals. This is a randomised A/B within-subject design. Venue: AIED full paper or IJAIED. A CHI late-breaking work fits the interface angle.
4. **Prerequisite-aware concept mastery from item-level memory: "Bridging Item Memory (FSRS) and Concept Mastery (KT) on a Shared GATE-CS Concept Graph".** Feasibility: medium. Novelty: medium. Graph + forgetting KT already exists (DGMN, DCKT, concept-forgetting KT). The novelty would be the two-level model: FSRS retrievability per item, aggregated into concept mastery that respects prerequisites, plus a calibration analysis. Venue: EDM full paper or JEDM.
5. **LLM-generated questions from student notes: quality, distractor diagnosticity and fit to KT.** Feasibility: high. Novelty: medium, since the area is crowded. Retently can add _behavioural_ validation: which LLM distractors actually get chosen, with what confidence, and by students at what mastery level. That goes beyond expert ratings (Biancini; Springer 2024). Venue: AIED short paper, an AIED/EDM workshop, or L@S work-in-progress.
6. **Teaching engine (next-concept recommendation) evaluation.** Feasibility: low for a rigorous version, because it needs randomised learning-gain studies. Novelty: medium. Defer to months 12–18. Venue: AIED full paper, ITS or IEEE TLT.

**Note on the claimed novelty:** "nothing close exists" is based on about 15 searches. The team should run a systematic search before claiming novelty in a paper. Suggested sources: Google Scholar, the ACL Anthology, EDM/AIED proceedings 2019–2026, and the terms "certainty-based marking", "confidence-based assessment", "metacognitive knowledge tracing" and "judgments of learning + spacing".

### Gaps

- I could not open the full future-work sections of Shen et al. (TLT 2024) or Abdelrahman et al. (CSUR 2023), so their exact open-problem lists are not quoted here.
- I did not verify, this session, the classic works the team will need to cite: pyKT (Liu et al., NeurIPS 2022 Datasets & Benchmarks), DAS3H (Choffin et al., EDM 2019, KT + spacing), half-life regression (Settles & Meeder, ACL 2016), the FSRS/SSP-MMC paper (Ye/Su et al., KDD 2022), Butler/Metcalfe hypercorrection meta-analyses, and the certainty-based marking literature (Gardner-Medwin). They are leads from background knowledge, not verified citations.
- I did not find a public educational knowledge graph for the GATE CS syllabus. I also did not find surveys specifically on educational KGs and prerequisite learning for 2022–2026; this needs a separate search.
- I found no peer-reviewed independent evaluation of Amplifire.

---

## Q2. Which venue fits each contribution, and what's a realistic sequence of publications over 12–18 months?

### Takeaway

As of December 2026, the reachable 2027 cycle is: ITS 2027 (deadline about 15 Jan 2027), AIED 2027 (abstract about 22 Jan, paper about 1 Feb 2027), EDM 2027 (abstract about 8 Feb, paper about 15 Feb 2027; JEDM-track cut-offs 15 Dec 2026 and 15 Jan 2027), then late-breaking/poster tracks in spring, LAK28 about late Sept 2027 and T4E 2027 about July 2027. A realistic plan for undergraduates: arXiv preprint plus a dataset/short paper or poster in 2027, then an empirical full paper in the 2028 cycle (EDM/AIED/LAK) after a cohort study. A journal (JEDM, IJAIED, IEEE TLT, C&E) comes last.

### Cited Findings

**EDM (International Educational Data Mining Society)**

- EDM 2026 tracks: full papers of 10 pages ("original, substantive, mature"); short papers of 6 pages (including early-stage work); industry papers of 6 pages; doctoral consortium of 2–4 pages; posters/demos of 2–4 pages (demos for EDM tools and systems); and a JEDM journal track. References and acknowledgements do not count. Review is double-blind via EasyChair. Borderline full papers are **not** moved down to short. Papers that are not accessible (for example, no alt text) may be desk-rejected. Code links are encouraged through Anonymous GitHub. Proceedings are CC-BY 4.0 with Zenodo DOIs, indexed in DBLP and Scopus. "Reproducibility" is a listed topic that includes "publishing useful educational datasets". — [EDM 2026 CFP](https://educationaldatamining.org/edm2026/call-for-papers/)
- EDM 2026 full/short/industry deadline was 9 Feb 2026. — [beri.net EDM 2027 listing](https://www.beri.net/events/edm-2027) (aggregator)
- **EDM 2027** (20th edition): 18–23 July 2027, Adelaide, Australia. JEDM-track cut-offs are 15 Nov 2026 (passed), 15 Dec 2026 and 15 Jan 2027. Abstracts are due 8 Feb 2027 and full/short/industry papers 15 Feb 2027. _Aggregator data; re-check at educationaldatamining.org._ — [beri.net](https://www.beri.net/events/edm-2027)
- JEDM announced three cut-off dates for its journal track at EDM 2026. Papers accepted through it are published in JEDM and presented at the conference. — [JEDM announcement](https://jedm.educationaldatamining.org/index.php/JEDM/announcement/view/14)
- The CSEDM workshop at EDM 2026 (computer-science education data mining) is a good fit for GATE-CS work. — [CSEDM 2026 CFP](https://sites.google.com/view/csedm-workshop-edm26/call-for-papers)

**AIED (International AI in Education Society)**

- AIED 2026 had a paper deadline of 2 Feb 2026 and notification on 16 Mar 2026. — [AIED 2026 CFP](https://aied.aied-conference.cloud.edu.au/2026/call-for-paper)
- **AIED 2027**: abstracts about 22 Jan 2027, papers about 1 Feb 2027, notification about 31 Mar 2027, camera-ready about 21 Apr 2027. Listed in Adelaide, 18–23 July 2027, and CORE-ranked A. _Aggregator; the official CFP was not found._ — [beri.net AIED 2027](https://www.beri.net/events/aied-2027)
- AIED 2025 had a main track and a WideAIED track. — [AIED 2025 general call](https://aied2025.itd.cnr.it/index.php/maintrack/); [WideAIED call](https://aied2025.itd.cnr.it/?p=431)

**LAK (SoLAR)**

- **LAK27**: 8–12 March 2027, Recife, Brazil. The research-track deadline was 28 Sep 2026 (abstract about 21 Sep), with "no extensions", so it has passed. For 2027, all full and short research papers are published in special issues of the _Journal of Learning Analytics (JLA)_. The XAI-Ed@LAK27 workshop deadline was 4 Dec 2026. — [beri.net LAK 2027](https://www.beri.net/events/lak-2027); [SoLAR LAK27 news](https://www.solaresearch.org/events/lak/lak27/news/); [XAI-Ed 2027](https://easychair.org/cfp/xai-ed-2027) (the SoLAR general-call page returned 403 to my fetch)

**L@S (ACM Learning at Scale)**

- L@S 2026 invited full papers, work-in-progress papers (up to 4 pages) and demos, with double-blind review. I found no 2027 call. — [L@S 2026 CFP](https://learningatscale.hosting.acm.org/las2026/call-for-papers/)

**ITS**

- **ITS 2027** (23rd): 14–18 June 2027, Universitas Mercatorum, Rome. The submission deadline is 15 Jan 2027. Full papers are up to 12 pages plus references, with shorter formats for short papers and posters. The theme is "From ITS to Intelligent Learning Companions". Workshop/tutorial proposals are due 31 Dec 2026 and the industry track 15 Feb 2027. — [EasyChair ITS 2027 CFP](https://easychair.org/cfp/ITS-2027)

**Indian venues**

- **T4E 2026** (International Conference on Technology for Education) is organised by the EdTech Society, India, and hosted by IIT Jodhpur, 7–9 Dec 2026. The 2026 deadlines (abstract July 2026, camera-ready 5 Oct 2026) have passed. It has research full/short papers plus workshop, teaching-demo and tool/product-demo tracks. Since 2024, research papers have been published in Springer _Lecture Notes in Educational Technology_. I found no IEEE sponsorship for 2026, so call it "T4E", not "IEEE T4E", unless that is confirmed. — [T4E 2026 CFP](https://sites.google.com/view/t4e2026/call-for-papers); [T4E 2026 home](https://sites.google.com/view/t4e2026/home)
- **CODS-COMAD Young Researchers' Symposium** (ACM India/IKDD) takes 4-page extended abstracts from current PhD, Master's **or Bachelor's** students, with a student as first author. In 2025 it used single-blind review, a 10 Sep 2025 deadline and notification on 16 Oct 2025. I found no 2027 call; the deadline is likely around September 2027 (an inference). — [CODS 2026 YRS](https://ikdd.acm.org/cods-2026/call-for-young-researchers-symposium-papers.php); [CODS 2025 YRS](https://ikdd.acm.org/cods-2025/call-for-young-researchers-symposium-papers.php)

**Other AI-education venues found**

- EAAI-27 (AAAI symposium on educational advances in AI), 21–23 Feb 2027. — [EAAI-27](https://easychair.org/cfp/EAAI-27)
- ACM IUI 2027 has a CFP, relevant to the HCI angle of confidence-capture UI. — [IUI 2027](https://iui.acm.org/2027/?p=244208)

### Inferences

- **Venue fit:**
  - Dataset paper (C1): EDM short paper, poster, or CSEDM workshop; LAK research track (now published in JLA).
  - Confidence-in-FSRS/KT (C2): EDM short or full paper; AIED short paper.
  - Hypercorrection RCT (C3): AIED full paper, then IJAIED; the interface/HCI version goes to CHI LBW or IUI.
  - Two-level graph model (C4): EDM full paper, then JEDM or IEEE TLT.
  - LLM-question validation (C5): AIED short paper, L@S work-in-progress, an AIED/EDM workshop, or T4E.
  - Teaching engine (C6): AIED/ITS full paper, then C&E or IJAIED.
  - Student-only first steps: CODS-COMAD YRS (Bachelor's students eligible) and the T4E tool-demo track.
- **Realistic sequence (Dec 2026 → mid-2028):**
  - **Jan 2027:** ITS 2027 (15 Jan) is very tight. Skip it unless C2 results already exist on public data.
  - **Feb 2027:** submit C2 on public data, plus a small Retently pilot if available, as an EDM 2027 short paper (15 Feb) or AIED 2027 short/LBR. In parallel, post an arXiv preprint.
  - **Spring 2027:** submit an EDM/AIED poster or demo of the Retently system (late-breaking deadlines are usually in March–April; to be verified).
  - **Jul 2027:** T4E 2027 abstract (by pattern; to be verified) with an India-focused GATE-CS pilot or system paper.
  - **Sep 2027:** CODS-COMAD YRS 4-page abstract; LAK28 (about late Sep 2027) with the dataset paper (C1) plus benchmark.
  - **Jan–Feb 2028:** EDM/AIED 2028 full paper on C3 or C4, using the cohort study run in Aug–Dec 2027.
  - **Mid-2028:** extended journal version (JEDM via the cut-off track, IJAIED, or IEEE TLT).
- AIED 2027 and EDM 2027 appear to be co-located in Adelaide in the same week, which mirrors the 2026 "Festival of Learning" coordination. One trip could cover both if accepted. Verify this.

### Gaps

- I found no official EDM 2027 or AIED 2027 CFP pages. The dates are from an aggregator.
- I did not retrieve page limits, deadlines or acceptance rates for IEEE TLT, Computers & Education, IJAIED or JEDM, nor the CHI/CSCW 2027 deadlines (CHI is typically mid-September; CSCW now runs through PACM HCI cycles). I did not confirm these this session.
- AIED late-breaking-results, workshop and doctoral-consortium formats for 2027 are unverified.
- L@S 2027 dates are unknown.
- I did not research arXiv norms specifically. From general knowledge, the cs.CY / cs.LG categories are common, first-time submitters need an endorsement, and EDM/AIED allow preprints under double-blind review as long as the submission is anonymised. Verify each venue's anonymity policy.

---

## Q3. What do reviewers at EDM/AIED expect from an empirical student-modelling paper? (Plus a step-by-step roadmap)

### Takeaway

EDM's official reviewer checklist asks for methods justified against the literature, rigour "in the tradition followed", claims backed by evidence, alternative explanations for null results, reproduction resources and compute disclosure, acknowledged limitations, demographic reporting, and ethics, fairness and equity discussion. Code links through Anonymous GitHub are encouraged. For KT and SRS papers in practice, that means: standard public datasets plus your own data, strong baselines (pyKT suite, FSRS-6 and the srs-benchmark models), the standard metrics (AUC plus log loss/RMSE for calibration), multiple seeds or folds with significance tests, ablations for each new signal, and released code and data.

### Cited Findings

- From the EDM reviewer checklist: methods "suitable, well-described and justified with reference to the literature"; "accepted evidence of rigour in the tradition followed" (statistical, computational, qualitative or design-based); "claims made have appropriate empirical support"; for negative results, "have different explanations for the lack of findings been considered"; "resources that would allow for reproduction of the results"; "the computational power and rough amount of compute"; an external reproducibility checklist; limitations of "data, analysis or framing"; replication "across population(s)"; "possible ethical concerns"; demographic information about the populations studied; "potential issues of fairness and equity"; positive _and_ negative educational impacts. The page does not separate short-paper from full-paper criteria. — [EDM 2026 Reviewing Guidelines](https://educationaldatamining.org/edm2026/reviewing-guidelines/)
- EDM is double-blind and encourages anonymised code through anonymous.4open.science. Formatting, length or accessibility failures can lead to desk rejection. — [EDM 2026 CFP](https://educationaldatamining.org/edm2026/call-for-papers/)
- Standard SRS evaluation reports log loss, RMSE(bins) for calibration and AUC for discrimination, and warns that RMSE(bins) can be gamed: "RMSE-BINS-EXPLOIT" achieves the best RMSE with a log loss of about 4.6. Report all three. — [srs-benchmark](https://github.com/open-spaced-repetition/srs-benchmark)
- A strong specialist KT baseline (DKT) beat fine-tuned LLMs, so any LLM-based KT claim needs DKT-family baselines. — [arXiv 2512.23036](https://arxiv.org/pdf/2512.23036)

### Inferences

**Reviewer expectations, in practice (synthesised; general knowledge, verify against recent best papers)**

- Baselines: BKT/PFA (or DAS3H for spacing), DKT, SAKT/AKT/simpleKT via pyKT for KT. For recall prediction: FSRS-6, HLR and GRU/LSTM via srs-benchmark.
- Data: at least one public dataset (ASSISTments 2009/2017, Algebra 2005, EdNet, Eedi, Anki-10k) plus your own. A Retently-only result will be judged as limited in generalisability.
- Splits: student-level k-fold or time-based splits, with no leakage across a student's history.
- Statistics: mean ± SD over 5 folds or seeds, paired tests (Wilcoxon / paired t) or bootstrap CIs, and Holm/Bonferroni corrections when comparing many models. For user studies: pre-registration, power analysis, mixed-effects models (student and item random effects) and effect sizes.
- Ablations: each signal (confidence, latency, distractor, graph) added and removed separately, plus calibration plots.
- Ethics: IRB/IEC approval number, informed consent, only users aged 18+ (or guardian consent), anonymisation, and a data-release licence.

**Step-by-step roadmap (start Dec 2026)**

1. **Fundamentals (weeks 1–6):** read the KT surveys (Shen et al. TLT 2024; Abdelrahman et al. CSUR 2023), the LLM-KT reviews (Cho et al. 2024; the ITS 2025 taxonomy), hypercorrection work and the srs-benchmark README. Keep a shared annotated bibliography.
2. **Replicate baselines (weeks 4–10):** run pyKT on ASSISTments2009 and Eedi, and run srs-benchmark (FSRS-6, HLR, GRU) on the tiny Anki subset and then a larger slice. Reproduce published numbers within tolerance (FSRS-6 AUC about 0.70 without same-day reviews). Write it up as an internal technical report.
3. **Build and instrument the engine (in parallel):** freeze a logging schema (user, item, concept IDs, confidence before reveal, chosen option, latency, FSRS state, timestamps). Version the GATE-CS concept graph. Run an LLM-item QA pipeline with expert spot checks.
4. **Ethics (start in month 1, because approval takes time):** institutional ethics committee approval, consent forms, an 18+ gate, a privacy notice for data release, and a de-identification plan.
5. **Pilot data collection (months 2–6):** recruit about 50–150 consenting GATE aspirants. Aim for over 20k interactions before running KT models.
6. **Offline evaluation (months 4–7):** test C2 (does confidence improve FSRS/KT prediction?) with full ablations and significance tests. Post an arXiv preprint and submit an EDM short paper or AIED short/LBR.
7. **Dataset release (months 6–9):** a de-identified dataset with a datasheet, licence and baseline scripts, for LAK28, an EDM poster or CSEDM.
8. **Cohort RCT (months 8–14):** within-subject randomisation of the scheduling policy for "Sure + wrong" items (standard FSRS vs an early re-test). Pre-register on OSF. Measure delayed retention and misconception persistence.
9. **Full paper (months 13–16):** EDM/AIED 2028 full paper, followed by a journal extension in months 16–18+.

### Gaps

- I did not retrieve AIED-specific reviewer guidelines or criteria for IJAIED, JEDM or IEEE TLT.
- No source gives the minimum sample sizes that EDM/AIED reviewers accept for cohort studies. The numbers above are rough planning targets, not sourced figures.
- Indian ethics requirements (for example, ICMR guidelines for non-medical research with students, and college IEC procedures) were not researched.
