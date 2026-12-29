# Confidence, metacognition and misconception detection in learning and assessment

Scope: research behind an engine that asks for confidence BEFORE showing options (Sure / Think so / No idea), grades correctness, and treats "Sure + wrong" as a misconception. Researched 2026-12-06.

Verification legend: items marked **[verified]** had the URL or abstract confirmed in this session (search result or fetched page). Items marked **[DOI, not fetched]** are standard citations whose DOI is given from bibliographic knowledge. The DOI should resolve, but the content was not re-read this session, so check it before quoting specifics.

---

## Q1. What does research say about the learning value and measurement of confidence-before-answer, and about correcting high-confidence errors?

### Takeaway

Certainty-based marking (CBM) and confidence-based learning are established, with 3-level confidence scales and asymmetric penalties. They are reported to raise exam reliability and to separate guesses from mastery. The hypercorrection effect (high-confidence errors are _more_ likely to be corrected after feedback) is robustly replicated, but it fades over about a week, and high-confidence errors can come back. So "Sure + wrong" items need immediate corrective feedback **and** scheduled re-tests. Almost all of this literature collects confidence _after_ the answer is chosen. Confidence-_before_-options (a prospective, item-level judgment) is much less studied. Our design would be a variant, not a replication.

### Cited Findings

**Certainty-based marking (Gardner-Medwin) / confidence-based learning (Hunt, Bruno)**

- CBM (first called "Confidence-Based Marking") began as a multi-department London project at UCL and Imperial. The open-access LAPT software supports it. Gardner-Medwin & Curtin describe its origins and its use across UK universities. — [Gardner-Medwin & Curtin, UCL/Imperial teaching workshop PDF, Physiological Society](https://static.physoc.org/app/uploads/2019/01/22204005/ucl06_teachwkshop2.pdf) [verified]
- Gardner-Medwin's exam analysis uses 3 certainty levels, with marks for correct answers and penalties for errors. It reports **higher reliability for CBM than for conventional scoring**. — [Gardner-Medwin (2006), "Analysis of exams using certainty-based marking", Physiological Society abstract](https://www.physoc.org/abstracts/analysis-of-exams-using-certainty-based-marking/) [verified]
- 2008 interview: CBM scores answers on both correctness and stated certainty, and is framed as a tool for reflective learning (cites Gardner-Medwin & Curtin, REAP 2007). — [Innovate interview PDF via CORE](https://core.ac.uk/download/51073571.pdf) [verified]
- Moodle has CBM built in. The standard LAPT scheme is C1 (low): +1 correct / 0 wrong; C2 (mid): +2 / −2; C3 (high): +3 / −6. Under this scheme, the expected score is maximised by choosing C3 only when P(correct) > 80%, C2 when it is 67–80%, and C1 otherwise. This makes the scale a "proper" incentive for honest reporting. — [Moodle docs: Using certainty-based marking](https://docs.moodle.org/503/en/Using_certainty-based_marking) [verified page; the penalty values and thresholds follow the published LAPT table, so re-check them on the page]
- Medical-student CBM: Smrkolj, Bancov & Smrkolj (2022), "The reliability and medical students' appreciation of certainty-based marking", _IJERPH_ 19(3):1706. It reports improved reliability from penalising confidence errors and rewarding accurate self-awareness (as summarised by Yan et al. 2024). — [doi:10.3390/ijerph19031706](https://doi.org/10.3390/ijerph19031706) [DOI, cited inside a verified paper]
- Linear algebra: Preheim, Dorfmeister & Snow (2023), "Assessing confidence and certainty of students in an undergraduate linear algebra course", _J. STEM Educ. Research_ 6:159–180. — [doi:10.1007/s41979-022-00082-6](https://doi.org/10.1007/s41979-022-00082-6) [DOI, cited inside a verified paper]
- CBM in online mathematics on a 3-point certainty scale. For correct answers, 30% expressed low confidence and 54% were almost or relatively sure, so many correct answers are not confident. — [ERIC EJ1350641 PDF](https://files.eric.ed.gov/fulltext/EJ1350641.pdf) [verified via search snippet]
- Medical MCQ self-monitoring tracked across 4 tests over 2 years. Students with adequate self-monitoring tended also to have adequate knowledge, with exceptions. — [Defining and tracking medical student self-monitoring using MCQ item certainty, _BMC Med Educ_ 2020](https://link.springer.com/article/10.1186/s12909-020-02250-x) [verified via search]
- "Dissecting knowledge, guessing, and blunder in multiple choice assessments" argues that self-reported confidence is a suitable proxy for knowledge in probabilistic analysis of confidence–performance pairs. — [PMC10201919](https://pmc.ncbi.nlm.nih.gov/articles/PMC10201919/) [verified via search]
- Confidence-based learning comes mainly from the research of Darwin Hunt, Dieudonne Leclercq, Emir Shuford and James Bruno. It grew out of "Information Referenced Testing". Hunt worked with the US Navy linking confidence and correctness to retention. — [Wikipedia: Confidence-based learning](https://en.wikipedia.org/wiki/Confidence-based_learning) [verified; secondary source]
- Primary Hunt paper: Hunt, D. P. (2003), "The concept of knowledge and how to measure it", _Journal of Intellectual Capital_ 4(1):100–113. — [Emerald, doi:10.1108/14691930310455414](https://www.emerald.com/insight/content/doi/10.1108/14691930310455414/full/html) [verified citation; full text paywalled]
- Cambridge Maths briefing: without confidence, teachers get a one-dimensional view that cannot tell correct answers based on guesswork or misconceptions apart from real mastery. It cites Hassmén, Hunt & Dybeck (2003) linking high confidence to greater retention. — [Cambridge Mathematics Espresso 2: Confidence assessments in mathematics learning (PDF)](https://www.cambridgemaths.org/Images/espresso_2_confidence_assessments_in_mathematics_learning.pdf) [verified]
- Confident wrong answers were more likely to lead to harmful clinical decisions, which is the safety case for flagging "Sure + wrong". — [Sure, or unsure? Measuring students' confidence and the potential impact on patient safety in MCQs (ResearchGate)](https://www.researchgate.net/publication/319067532_Sure_or_unsure_Measuring_students'_confidence_and_the_potential_impact_on_patient_safety_in_multiple-choice_questions) [verified via search snippet]

**Hypercorrection effect**

- Butterfield, B., & Metcalfe, J. (2001). "Errors committed with high confidence are hypercorrected." _JEP: Learning, Memory, and Cognition_ 27(6):1491–1494. After feedback, high-confidence errors were more likely to be corrected on a retest than low-confidence errors. — [doi:10.1037/0278-7393.27.6.1491](https://doi.org/10.1037/0278-7393.27.6.1491) [citation verified via search; no open PDF found]
- Butterfield & Metcalfe (2006), "The correction of errors committed with high confidence", _Metacognition and Learning_ 1:69–84. In a reanalysis of the 2001 data, the probability of a correct response at retest was .19 after low-confidence errors, .18 after medium and .28 after high. — [Springer PDF](https://link.springer.com/content/pdf/10.1007/s11409-006-6894-z.pdf); [open PDF via CORE](https://core.ac.uk/download/357328401.pdf) [verified]
- Metcalfe, J. (2017). "Learning from Errors." _Annual Review of Psychology_ 68:465–489. Errorful learning followed by corrective feedback helps learning, especially when people strongly believe their error is correct. The review recommends letting students make and correct errors in low-stakes settings. — [Annual Reviews, doi:10.1146/annurev-psych-010416-044022](https://annualreviews.org/doi/abs/10.1146/annurev-psych-010416-044022); [PubMed 27648988](https://pubmed.ncbi.nlm.nih.gov/27648988/); [open PDF copy (Wesleyan)](https://wesleyan.edu/ofcd/resources/OFCD%20Resource%20Docs/Learning%20from%20Errors.pdf) [verified]
- The effect persists over a week, but high-confidence errors return: correction dropped on the delayed test. — [Butler, Fazio & Marsh (2011), _Psychonomic Bulletin & Review_, PubMed 21989771](https://pubmed.ncbi.nlm.nih.gov/21989771/) [verified]
- There is a competing account: the effect may reflect prior domain knowledge ("knew it all along"), with confidence only correlated with that knowledge. It works alongside an attention-to-feedback account. A 2013 study found equal hypercorrection under immediate and delayed feedback. — [_Memory & Cognition_ 2013, doi:10.3758/s13421-013-0344-3](https://link.springer.com/article/10.3758/s13421-013-0344-3) [verified]; see also [Metcalfe & Finn (2011), PMC3079415](https://pmc.ncbi.nlm.nih.gov/articles/PMC3079415) [verified link]
- The classroom replication found significant hypercorrection, and students with more prior knowledge corrected errors more effectively. — [Hypercorrection of high-confidence errors in the classroom, _Memory_ 2018, PubMed 29781391](https://pubmed.ncbi.nlm.nih.gov/29781391/) [verified]
- NSF-hosted open manuscript on hypercorrection and learning from errors. — [par.nsf.gov 10309371](https://par.nsf.gov/servlets/purl/10309371) [verified link]

**Metacognitive monitoring and judgments of learning (JOLs)**

- Dunlosky, J., & Rawson, K. A. (2012). "Overconfidence produces underachievement: Inaccurate self evaluations undermine students' learning and retention." _Learning and Instruction_ 22(4):271–280. Overconfident students end study too early and retain less. — [doi:10.1016/j.learninstruc.2011.08.003](https://doi.org/10.1016/j.learninstruc.2011.08.003) [citation verified; full text not fetched]
- Koriat, A. (1997). "Monitoring one's own knowledge during study: A cue-utilization approach to judgments of learning." _JEP: General_ 126(4):349–370. In this cue-utilization framework, JOLs rest on intrinsic, extrinsic and mnemonic cues such as fluency, so they can be systematically biased. — [doi:10.1037/0096-3445.126.4.349](https://doi.org/10.1037/0096-3445.126.4.349) [DOI, not fetched]
- Bjork, Dunlosky & Kornell (2013), "Self-regulated learning: Beliefs, techniques, and illusions", _Annual Review of Psychology_ 64:417–444. — [open PDF, Bjork lab](https://bjorklab.psych.ucla.edu/wp-content/uploads/sites/13/2016/07/RBjork_Dunlosky_Kornell_2012.pdf) [verified link]

**Retrieval practice / testing effect**

- Roediger, H. L., & Karpicke, J. D. (2006). "Test-enhanced learning: Taking memory tests improves long-term retention." _Psychological Science_ 17(3):249–255. — [doi:10.1111/j.1467-9280.2006.01693.x](https://doi.org/10.1111/j.1467-9280.2006.01693.x) [DOI, not fetched]
- Dunlosky, J., Rawson, K. A., Marsh, E. J., Nathan, M. J., & Willingham, D. T. (2013). "Improving students' learning with effective learning techniques." _Psychological Science in the Public Interest_ 14(1):4–58. It rates practice testing and distributed practice as "high utility". — [doi:10.1177/1529100612453266](https://doi.org/10.1177/1529100612453266) [DOI, not fetched]
- Metcalfe's lab work on metacognitive control of spacing: learners chose to space the items they judged harder. — [Son (2010) PDF, Columbia Metcalfe lab](https://www.columbia.edu/cu/psychology/metcalfe/PDFs/Son2010.pdf) [verified link]

### Inferences

- A 3-level scale (Sure / Think so / No idea) matches CBM's C3/C2/C1. Adopting LAPT-style asymmetric scoring (+3/−6 for "Sure") would make the confidence buttons incentive-compatible: "Sure" is worth choosing only if P(correct) > about 80%.
- Hypercorrection means a "Sure + wrong" response is a _learning opportunity_, not only a diagnostic flag. Show the correction immediately and with emphasis. Because the errors come back within about a week (Butler et al. 2011), schedule a re-test within days, not weeks.
- Asking for confidence _before_ options turns the rating into a prospective "feeling of knowing" judgment on the stem. It is not a retrospective rating of a chosen option. This probably lowers the confound with option recognition, but it changes what is measured. Calibration norms from CBM studies may not transfer directly.

### Gaps

- No study found that directly compares confidence elicited _before_ the options with confidence elicited _after_ the answer for learning outcomes or calibration accuracy. This is a design-level research gap.
- Full texts of Dunlosky & Rawson (2012) and Butterfield & Metcalfe (2001) were not retrieved, so effect sizes are not quoted.
- Gardner-Medwin's main journal papers (for example, Gardner-Medwin 1995 _ALT-J_; Gardner-Medwin & Gahan 2003 CAA conference) were not located at verified URLs this session. tmedwin.net / the UCL LAPT site is the likely host.

---

## Q2. How should calibration be measured per student and per concept (formulas)?

### Takeaway

Separate **absolute accuracy/bias** (are confidence levels too high on average?) from **relative accuracy/resolution/discrimination** (does confidence separate right from wrong?). Use the Brier score with the Murphy decomposition for probability-mapped confidence. Use bias and a discrimination index for 3-level scales. Gamma or signal-detection measures (d′, meta-d′) give relative accuracy. Compute all of these per student, per concept and per student×concept, with Bayesian shrinkage because counts are small. Treat "Dunning–Kruger" group plots with caution: much of the pattern is regression to the mean or a statistical artifact.

### Cited Findings

- Schraw, G. (2009). "Measuring metacognitive judgments." In Hacker, Dunlosky & Graesser (Eds.), _Handbook of Metacognition in Education_ (pp. 415–429). Routledge. — citation confirmed via reference lists, e.g. [Van Loon et al. 2017 JECP PDF](https://boris.unibe.ch/101010/8/Van%20Loon%20et%20al.%2C%202017%20JECP.pdf) [verified as a citation]
- Schraw (2009, _Metacognition and Learning_ 4:33–45, "A conceptual analysis of five measures of metacognitive monitoring") names five indices: **absolute accuracy, relative accuracy, bias, scatter, discrimination**. — [Springer, doi:10.1007/s11409-008-9031-3](https://link.springer.com/doi/10.1007/s11409-008-9031-3) [verified abstract; attribution to Schraw 2009 is from bibliographic knowledge]
- Bias is the most common absolute-accuracy measure: the signed difference between mean judgment and mean performance. Absolute bias is its magnitude. — [cited via search snippet of metacognition literature, PMC6420444](https://pmc.ncbi.nlm.nih.gov/articles/PMC6420444) [verified via search]
- Gamma measures relative accuracy (item-to-item), not absolute performance. Signal-detection d_a was as good as or better than gamma in a Monte Carlo study. Gamma and d′ can both be contaminated by response bias and are biased in short or easy conditions. — [Masson & Rotello-type critique, _Memory & Cognition_ 38(4):441, PDF](https://link.springer.com/content/pdf/10.3758/MC.38.4.441.pdf); [UNLV dissertation on gamma/d′/C bias](https://digitalscholarship.unlv.edu/thesesdissertations/1585) [verified via search]
- Fleming & Lau (2014), "How to measure metacognition", _Frontiers in Human Neuroscience_ 8:443. It separates metacognitive sensitivity, bias and efficiency (meta-d′/d′, from Maniscalco & Lau 2012). Efficient metacognition shows as a large confidence gap between correct and incorrect trials. — [doi:10.3389/fnhum.2014.00443](https://www.doi.org/10.3389/FNHUM.2014.00443) [verified]
- Brier score and the Murphy decomposition (Murphy 1973, _J. Applied Meteorology_ 12:595–600): BS = Reliability − Resolution + Uncertainty. — [doi:10.1175/1520-0450(1973)012<0595:ANVPOT>2.0.CO;2](<https://doi.org/10.1175/1520-0450(1973)012%3C0595:ANVPOT%3E2.0.CO;2>) [DOI, not fetched]
- Dunning–Kruger critiques: Gignac & Zajenkowski (2020, _Intelligence_, N=929) found the classic pattern is better explained by general overconfidence plus measurement error. Nuhfer et al. (2016, 2017, _Numeracy_) reproduced it with random data. Magnus & Peresetsky (2022, _Frontiers in Psychology_) derive it as a statistical artifact. Dunkel, Nedelec & van der Linden (2023) found that a small effect may remain after proper analyses. A rebuttal disputes Gignac & Zajenkowski's homoscedasticity argument. — [Magnus & Peresetsky 2022, Frontiers](https://www.frontiersin.org/journals/psychology/articles/10.3389/fpsyg.2022.840180/epub); [Dunkel et al. 2023, _Intelligence_ PDF](https://pure.eur.nl/ws/portalfiles/portal/146015357/1-s2.0-S0160289622000988-main.pdf); [rebuttal, PMC8992690](https://pmc.ncbi.nlm.nih.gov/articles/PMC8992690); [McGill OSS summary](https://www.mcgill.ca/oss/article/critical-thinking/dunning-kruger-effect-probably-not-real) [verified via search; sources conflict on how much of the effect is real]
- Signal-detection categories in practice: the 3C framework (AIED 2026 preprint) compares perceived "know / don't know" states with test results using d′, sensitivity and specificity. It sorts learners into Well Calibrated, Aware of Limitations, Underconfident, Overconfident and Liberal Criterion. — [Li et al. 2026, arXiv:2605.25419](https://arxiv.org/html/2605.25419) [verified]

### Formulas (standard definitions; the sources above support the constructs)

Let a student (or a student×concept cell) have N responses i with confidence level c_i ∈ {No idea, Think so, Sure} mapped to a probability p_i (for example 0.33 / 0.67 / 0.90, or an empirically fitted value) and correctness o_i ∈ {0,1}.

- **Bias (over/underconfidence):** Bias = (1/N) Σ (p_i − o_i). Positive values mean overconfidence. **Absolute accuracy:** (1/N) Σ (p_i − o_i)².
- **Brier score:** BS = (1/N) Σ (p_i − o_i)².
- **Murphy decomposition** over K confidence bins k with n_k responses, mean confidence p̄_k, hit rate ō_k and overall rate ō: BS = (1/N) Σ_k n_k (p̄_k − ō_k)² [**reliability/calibration**, lower is better] − (1/N) Σ_k n_k (ō_k − ō)² [**resolution**, higher is better] + ō(1 − ō) [**uncertainty**]. With 3 levels, K = 3, so the **calibration curve** is just three points (p̄_k, ō_k).
- **Discrimination index (Schraw-style):** mean confidence on correct items minus mean confidence on incorrect items.
- **Goodman–Kruskal gamma:** G = (C − D)/(C + D) over item pairs, where C counts pairs in which the higher-confidence item is the one answered correctly. It handles ties poorly on a 3-level scale.
- **Type-2 SDT:** treat "Sure" as a "yes, I know" response. Hit rate H = P(Sure | correct) and false-alarm rate F = P(Sure | wrong); d′ = z(H) − z(F), with log-linear correction for small counts. **The misconception rate = P(Sure ∧ wrong) / P(wrong)** is exactly this false-alarm rate.
- **CBM score (LAPT):** per item, +1/0 (C1), +2/−2 (C2), +3/−6 (C3). Its mean is a single number that already blends knowledge and calibration.

### Inferences

- Per-concept calibration cells will be sparse. Use Beta–Binomial priors per confidence level (for example, pooling the student's global hit rate at each level) before computing reliability, resolution or bias. Otherwise early estimates will swing wildly.
- Show students **bias** and **"Sure accuracy"** (P(correct | Sure)) rather than gamma, which is unstable with 3 levels and few items.
- Avoid presenting a Dunning–Kruger-style quartile chart to users. The literature says the pattern is largely artifactual.

### Gaps

- No source found that sets recommended confidence-to-probability mappings for a 3-level "Sure / Think so / No idea" scale. They should be fitted empirically from our own data.
- The Schraw (2009) chapter full text was not retrieved; the formulas above are standard definitions, not quotations.

---

## Q3. How can distractor choices be modelled to infer specific misconceptions?

### Takeaway

There are three mature families: (1) psychometric **option-level IRT**: Bock's nominal response model and its multidimensional or diagnostic extensions such as SICM and MNCM, where each distractor loads on a misconception; (2) **option tracing**: deep KT that predicts the exact option chosen (Ghosh et al. 2021, on Eedi data); and (3) **LLM retrieval-and-rerank** that maps each distractor to a misconception label (Eedi Kaggle 2024). All of them require questions whose distractors are _designed_ to encode known misconceptions, as in diagnostic questions and concept inventories.

### Cited Findings

- Bock, R. D. (1972). "Estimating item parameters and latent ability when responses are scored in two or more categories." _Psychometrika_ 37:29–51. This is the nominal response/categories model: each option has its own slope and intercept on the latent trait. — [doi:10.1007/BF02291411](https://doi.org/10.1007/BF02291411) [citation verified via search; full text not fetched]
- Multidimensional nominal categories model (MNCM) for **misconception discovery**: it extends Bock's model so that misconceptions are encoded at the level of individual response options, estimated with Bayesian IRT on concept-test data. — [Segado et al. (2025), "A multidimensional Bayesian IRT method for discovering misconceptions from concept test data", _Frontiers in Psychology_, doi:10.3389/fpsyg.2025.1506320](https://www.frontiersin.org/articles/10.3389/fpsyg.2025.1506320/full); [PMC11841472](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11841472/) [verified]
- Ranking incorrect options with a nested-logit nominal response model (2PL-NRM) on the Force and Motion Conceptual Evaluation (12,388 response sets). — [Smith et al. (2019), arXiv:1906.00521](https://arxiv.org/pdf/1906.00521) [verified]
- Bradshaw & Templin (2014), _Psychometrika_: the Scaling Individuals and Classifying Misconceptions (SICM) model combines IRT with diagnostic classification models, so latent classes are misconceptions rather than skills. — [Cambridge Core](https://www.cambridge.org/core/journals/psychometrika/article/combining-item-response-theory-and-diagnostic-classification-models-a-psychometric-model-for-scaling-ability-and-diagnosing-misconceptions/C84E77F9C56B4857BD6DE3CC047D6A7A); [Bradshaw PhD thesis PDF](https://getd.libs.uga.edu/pdfs/bradshaw_laine_p_201105_phd.pdf) [verified]
- Design principles for option-scored MCQs that improve diagnostic classification. — [_Psychometrika_, "Three psychometric-model-based option-scored multiple choice item design principles…"](https://resolve.cambridge.org/core/journals/psychometrika/article/three-psychometricmodelbased-optionscored-multiple-choice-item-design-principles-that-enhance-instruction-by-improving-quiz-diagnostic-classification-of-knowledge-attributes/D8B712ECFAEA98FEDB6C586FC908A347) [verified link]
- **Option Tracing** (Ghosh, Raspat & Lan, AIED 2021): KT that uses the exact option selected as input and output, adapting DKT, GIKT and AKT. It is evaluated on Eedi data (more than 100,000 students, 27,613 MCQs, 389 subjects). It clusters incorrect options across questions into common errors. — [arXiv:2104.09043](https://arxiv.org/abs/2104.09043); [Springer, doi:10.1007/978-3-030-78292-4_12](https://link.springer.com/10.1007/978-3-030-78292-4_12); code at github.com/arghosh/OptionTracing [verified]
- Follow-up: multi-task learning of KT and option tracing. — ["No Task Left Behind", arXiv:2204.14006](https://arxiv.org/pdf/2204.14006) [verified link]
- **NeurIPS 2020 Education Challenge** (Eedi diagnostic questions): 4-option MCQs, exactly one correct, collected Sep 2018–May 2020, mostly maths. Nearly 400 teams made about 4,000 submissions. — [Wang et al. (2020), "Diagnostic Questions: The NeurIPS 2020 Education Challenge", arXiv:2007.12061](https://arxiv.org/abs/2007.12061); [Results paper, PMLR 133:191–205 (2021)](https://proceedings.mlr.press/v133/wang21a.html); [Educational Question Mining at Scale, arXiv:2003.05980 (more than 17M answer records)](https://arxiv.org/pdf/2003.05980) [verified]
- **Kaggle "Eedi – Mining Misconceptions in Mathematics" (Aug–Dec 2024)**: predict the misconception behind each distractor from about 2,587 candidates, scored by MAP@25, with more than 1,400 teams. Many test misconceptions were unseen in training. 1st place (Team MTH 101): two-stage retrieve-and-rerank with LoRA/contrastive-tuned Qwen models plus LLM-generated rationales (Claude) for reranking. 2nd: CoT with Qwen2.5, synthetic data and listwise reranking of the top 25. 3rd: Qwen2.5-14B embeddings plus 32B reranker. Efficiency prize: Qwen2.5-0.5B, and all-MiniLM-L6-v2 with LLM-generated misconception explanations. — [Eedi blog: From Wrong Answers to Real Insights](https://www.eedi.com/news/from-wrong-answers-to-real-insights-how-we-used-a-kaggle-challenge-to-map-student-misconceptions) [verified; the dates, candidate count and team count come from the search summary, not the blog page]; [Kaggle discussion](https://kaggle.com/c/eedi-mining-misconceptions-in-mathematics/discussion/551651); [5th-place code](https://github.com/ebinan92/Eedi-5th-solution); [4th-place slides (Rist)](https://speakerdeck.com/rist/4th-place-solution-eedi-mining-misconceptions-in-mathematics)
- **Kaggle "MAP – Charting Student Math Misunderstandings" (ended Oct 2025)**: Eedi data, more than 52,000 student _free-text explanations_ over 15 questions. Models predict up to 3 Category:Misconception pairs (MAP@3). More than 1,850 teams took part, with top MAP@3 above 0.94. — [The Learning Agency case study](https://the-learning-agency.com/the-cutting-ed/article/case-study-math-misconceptions-competition); [Crossley et al., AIME-Con 2026 paper](https://aclanthology.org/2026.aimecon-main.33.pdf); [EdSurge, Dec 2025](https://www.edsurge.com/news/2025-12-11-teaching-machines-to-spot-human-errors-in-math-assignments) [verified via search]
- Concept inventories: Hestenes, Wells & Swackhamer (1992), "Force Concept Inventory", _The Physics Teacher_ 30:141–158. Its distractors are built from documented common-sense misconceptions. — [doi:10.1119/1.2343497](https://doi.org/10.1119/1.2343497) [DOI, not fetched]

### Inferences

- For our engine: tag each distractor with a misconception ID when the question is authored (or generated by an LLM, which is the Eedi Kaggle approach). "Sure + chose distractor d" then gives strong evidence for misconception m(d). "No idea + chose d" is weak evidence, since it is likely a guess. Confidence works as a likelihood weight on the distractor→misconception link.
- A simple Bayesian update per student×misconception is possible: P(m | Sure, d) uses a high "error given misconception" rate, and P(m | NoIdea, d) is close to the base guess rate 1/(k−1). This is not in the literature as such (see the Q4 gap).
- Repeatedly choosing the same misconception-tagged distractor across different questions is the cross-item clustering signal that Option Tracing exploits.

### Gaps

- None of the distractor/misconception models found (NRM, SICM, MNCM, Option Tracing, Eedi Kaggle) use confidence ratings as an input.
- Public misconception taxonomies outside UK school maths (Eedi) and physics (FCI and similar) are scarce.

---

## Q4. Is there existing work combining confidence ratings with knowledge tracing or spaced-repetition scheduling?

### Takeaway

**Very little, and none of it is validated on real data. This is a clear research gap.** The only knowledge-tracing models found that consume learner confidence are ZPD-KT (Yan, Lin & Kinshuk 2024: a heuristic lookup from correctness × confidence to mastery, evaluated only on 8,000 _simulated_ learners) and Carlon & Cross (2022: HMM/ANN with metacognitive inputs, trained on a _synthetic_ persona dataset). A 2026 AIED preprint (3C) models knowledge monitoring alongside test results, but it is static, not sequential KT, and its authors say knowledge monitoring "remains underexplored". KT with response time is more developed (LPKT, PFA+RT), but RT is a behavioural signal, not a self-report. For spaced repetition, no peer-reviewed scheduler was found that uses pre-answer confidence or hypercorrection. Commercial "confidence-based repetition" (Brainscape) and SM-2/FSRS self-grades are post-answer recall ratings.

### Cited Findings

- **ZPD-KT / Confidence-based Adaptive Practicing (CAP):** Yan, H., Lin, F., & Kinshuk (2024). "Adaptive Practicing Design to Facilitate Self-Regulated Learning." _Canadian Journal of Learning and Technology_ 50(3):1–22. A 5-point confidence rating is given _after_ choosing an answer, plus a skip option. Nine ZPD levels (from "above" to "below") are defined by correctness × confidence, each mapped to a mastery range (for example, correct + high confidence → "ceiling", [0.80–0.95]). Mastery update: new = mean(previous predicted, ZPD midpoint), then + learning rate. Evaluated by **simulation only** (8,000 simulated learners, about 20,000 trials) against standard BKT, where ZPD-KT had lower prediction deviation (t = 26.05). The authors say the mastery ranges and weights are "somewhat arbitrary" and that real-course experiments are "planned". They cite Doroudi et al. (2019): shared control using learner judgements "has not been investigated" in instructional sequencing. — [Érudit PDF](https://www.erudit.org/en/journals/cjlt/2024-v50-n3-cjlt010014/1117833ar.pdf); [doi:10.21432/cjlt28768](https://doi.org/10.21432/cjlt28768) [verified, full text read]
- **Carlon, M. K. J., & Cross, J. S. (2022).** "Knowledge tracing for adaptive learning in a metacognitive tutor." _Open Education Studies_ 4(1):206–224. HMM and ANN models with metacognitive inputs were trained on a **synthetic** dataset of learner personas and outperformed models without metacognitive inputs. — [doi:10.1515/edu-2022-0013](https://www.degruyterbrill.com/document/doi/10.1515/edu-2022-0013/pdf); [DOAJ record](https://doaj.org/article/b7bf1e5ea2cf45d5b60cb123260d08e0) [verified abstract; full text not fetched]
- **Capture-Calibrate-Coach (3C):** Li, G., Chen, L., Tang, C., Ma, B., Jiang, Y., Deguchi, D., Yamashita, T., & Shimada, A. (2026). arXiv:2605.25419, preprint for AIED 2026. It extracts "know / don't know" self-perceptions from reflections with LLMs, infers unmentioned perceptions with a heterogeneous GNN (85.21% AUC), and compares them with test results via SDT (d′). It has 5 metacognitive patterns. It is **not sequential KT**. It cites no work combining confidence with KT or spaced repetition, and states that knowledge monitoring "remains underexplored" and that "the inference of perceived states remains unexplored" in graph-based KT. — [arXiv HTML](https://arxiv.org/html/2605.25419) [verified, full text read]
- Novacek (2013), confidence-based assessment in adult learning (CELDA 2013), was the motivation ZPD-KT cites for using confidence to separate guessing from knowing. — [ERIC ED562245](https://eric.ed.gov/?id=ED562245) [cited inside a verified paper]
- **Response-time KT:** adding correct-response-time fluctuation features to PFA improves prediction (EDM 2023 short paper). Following Anderson, RT is an exponential function of memory activation. — [EDM 2023 proceedings](https://educationaldatamining.org/EDM2023/proceedings/2023.EDM-short-papers.22/index.html) [verified]. The pyKT benchmark lists LPKT among KT models that use auxiliary information such as answer/interval time. — [pyKT, arXiv:2206.11460](https://arxiv.org/pdf/2206.11460v1) [verified]. LPKT itself: Shen et al. (2021), "Learning Process-consistent Knowledge Tracing", KDD 2021. — [doi:10.1145/3447548.3467237](https://doi.org/10.1145/3447548.3467237) [DOI, not fetched]
- Response latency and hesitation in ITS: the quality of previous attempts influences latency, and low-prior-knowledge learners show both fast and slow latency patterns. — [par.nsf.gov 10074161](https://par.nsf.gov//servlets/purl/10074161) [verified via search]
- Uncertainty-aware KT, which handles the _model's_ uncertainty rather than the learner's confidence: KT-USL uses Subjective Logic. — [CEUR-WS Vol-4328 paper 5](https://ceur-ws.org/Vol-4328/paper_5.pdf) [verified via search]
- **Spaced repetition:** commercial "confidence-based repetition" re-shows low-confidence cards sooner. This is a vendor description, not peer-reviewed evidence. — [Brainscape](https://www.brainscape.com/academy/confidence-based-repetition-definition) [verified]. A practitioner blog links hypercorrection to spaced practice. — [Durrington Research School](https://researchschool.org.uk/durrington/news/the-hypercorrection-effect-spaced-practice-and-remote-learning) [verified; practitioner source]
- The hypercorrection decay evidence (Butler, Fazio & Marsh 2011) is the main empirical basis for re-testing "Sure + wrong" items within days. — [PubMed 21989771](https://pubmed.ncbi.nlm.nih.gov/21989771/) [verified]

### Inferences

- **Gap statement:** as of Dec 2026, no peer-reviewed sequential knowledge-tracing model was found that (a) is trained on _real_ learner data with item-level self-reported confidence, or (b) uses confidence elicited _before_ answer options. No spaced-repetition scheduler was found that treats high-confidence errors (hypercorrection) differently from low-confidence errors. The closest systems (ZPD-KT, Carlon & Cross) use simulated or synthetic data.
- Natural extensions that our data could support: (1) BKT with confidence-conditioned guess and slip, e.g. P(guess | No idea) high and P(slip | Sure) low, with "Sure + wrong" either raising P(misconception state) or splitting it out as a third hidden state (known / unknown / misconceived); (2) DKT/AKT/option tracing with a confidence embedding added to the interaction token; (3) a scheduler in which "Sure + wrong" gets a short first interval to exploit hypercorrection before it decays, "No idea + right" is treated as a probable guess and not counted as a full success, and "Sure + right" gets the longest interval.
- SM-2's 0–5 quality grade and FSRS's Again/Hard/Good/Easy are already a kind of post-answer metacognitive self-rating. Our pre-answer confidence plus graded correctness gives _two_ independent signals that existing schedulers fold into one.

### Gaps

- The EDM, AIED and LAK 2023–2026 proceedings were not searched exhaustively (the extended search returned no on-topic KT-with-confidence papers). A targeted pass through the EDM proceedings and the pyKT model zoo could still turn up workshop papers.
- No empirical evaluation of ZPD-KT on real learners was found as of this search.
- The Carlon & Cross (2022) full text was not retrievable (HTTP 405), so their exact model inputs are not described here.
