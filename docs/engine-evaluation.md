# Smart Mentor Engine: evaluation

Run on 28 November 2026 with `python -m app.evaluate` (backend/ai-service). Numbers only, no names.

## The test

For every graduate or intern whose **current** job or internship belongs to one of the 13 target roles
(Data Scientist / AI Engineer, Cybersecurity Specialist, …), we **hide that job and their headline** and ask the
engine for mentors as if they were a student with the rest of their profile (skills, earlier jobs, projects,
major). A suggested person is **relevant** if they have worked in the same role. This checks whether the engine
finds people from the field a student is heading for, without being told the field.

- Profiles: **330**; possible mentors (graduates and interns): **144**
- Test people: **48**
- Random order would give precision@10 = **0.125** (the share of relevant mentors)

## Results

| Method | Precision@10 | 95% interval | Hit@10 | MRR | ms per person |
|---|---:|---|---:|---:|---:|
| Rules only | **0.290** | 0.233 – 0.348 | 0.92 | 0.564 | 4 |
| TF-IDF only | **0.219** | 0.162 – 0.273 | 0.75 | 0.554 | 72 |
| Embeddings only | **0.319** | 0.263 – 0.373 | 0.88 | 0.551 | 65 |
| Rules + TF-IDF (before) | **0.315** | 0.254 – 0.373 | 0.92 | 0.592 | 90 |
| Rules + embeddings | **0.362** | 0.304 – 0.419 | 0.94 | 0.660 | 6 |
| Rules + TF-IDF + embeddings (now) | **0.356** | 0.298 – 0.415 | 0.94 | 0.637 | 79 |

![Precision@10 by method](engine-evaluation.svg)

Adding embeddings changed precision@10 from **0.315** to **0.356** (+13%), hit@10 from 0.92 to 0.94 and MRR from 0.592 to 0.637. All methods are far above random order (0.125).

### Before and after, person by person

The intervals above overlap, so we also compare the two methods on the **same** test people (a paired test):

- Average change in precision@10: **+0.042** (95% interval +0.021 to +0.065)
- Better for 18 test people, the same for 26, worse for 4

The interval is above zero, so the improvement is unlikely to be chance.

## How much weight should embeddings get?

The text part of the score (up to 4 points) mixes TF-IDF and embeddings. Weight 0 = TF-IDF only,
weight 1 = embeddings only; the rules are always on. The engine uses **0.75**: almost as good as
the best weight, while TF-IDF can still name the shared words as the reason ("Similar background: computer vision").

| Embedding weight | Precision@10 | Hit@10 | MRR |
|---:|---:|---:|---:|
| 0.0 | 0.315 | 0.92 | 0.592 |
| 0.25 | 0.352 | 0.94 | 0.609 |
| 0.5 | 0.354 | 0.94 | 0.640 |
| 0.75 | 0.356 | 0.94 | 0.637 |
| 1.0 | 0.362 | 0.94 | 0.660 |

## By role (precision@10)

| Role | Test people | Before | With embeddings |
|---|---:|---:|---:|
| Cybersecurity Specialist | 12 | 0.550 | 0.533 |
| Network / IT / Cloud Engineer | 12 | 0.408 | 0.450 |
| Founder / Entrepreneur | 8 | 0.150 | 0.150 |
| Data Scientist / AI Engineer | 6 | 0.417 | 0.483 |
| Business / Marketing / Sales | 6 | 0.350 | 0.400 |
| Software Engineer / Developer | 5 | 0.160 | 0.280 |
| Project / Product Manager | 2 | 0.150 | 0.200 |
| Teaching / Research | 2 | 0.000 | 0.050 |
| Data Analyst / BI | 1 | 0.400 | 0.400 |
| Energy / Renewable Engineer | 1 | 0.200 | 0.300 |
| UI/UX / Designer | 1 | 0.100 | 0.200 |
| Industrial / Mechanical Engineer | 1 | 0.200 | 0.200 |

## Limits

- The "right answer" is the job field, so a suggestion from a related field (an AI engineer for a data
  analyst) counts as wrong even when it would be a good mentor. Real usefulness also needs feedback from users.
- Small sample: a few hundred profiles from public LinkedIn pages and members; small roles have only a few test
  people, so their numbers move a lot. The intervals show this uncertainty.
- The rule "works in the role you are aiming for" cannot help here, because test people have no target role;
  in real use it adds 3 points, so real results should be better than this test.
- Ties (same score) are ordered by name, which is unrelated to the field.
