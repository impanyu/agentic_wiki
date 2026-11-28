# Playbook — from a request to a live data product, and the lessons learned

## Steps
1. **Scope** (manager → collectors): every class of entity the request implies; per class the admission rule, expected count,
   and 2+ independent member lists (3 for classes over 10,000), ordered by authority. Never one source by default.
2. **Template** (collectors): decided before looking at data — everything an expert reference would show (≥50 fields
   with inherited, 80–150 for rich classes), no padding, no duplicates of inherited fields. National subclasses
   where a country's statistics system adds rich fields (US states, Chinese provinces…).
3. **Sources** (collectors): per field the best 2–3 sources with exact field and access; fields without a source stay
   declared ("source needed").
4. **Presentation** (manager → editors): one main ranking per class; narrowing down by one attribute per level; more than
   12 countries → a continent level first; composite indices with formulas; readers' ranking criteria first.
5. **Collect, refine, audit, publish**: a ranking is public only when its gates pass.

## Lessons (each became a rule or a check)
| Problem seen | Rule / check now |
|---|---|
| Templates came out thin because available sources decided the fields | Template first, sources second (collectors) |
| One source per class → wrong values went unnoticed (company revenue, city population) | 2–3 sources per class and field; publication gate |
| Revenue in billions, rupees and USD under one measure | Auditor: one measure's sources 100× apart (`class-source-scales`) |
| "Totals" row first in the Olympic medal table; countries listed twice | Auditor: top-of-ranking check daily (`ranking-top-sanity`) |
| Same thing created twice because ids were spelled differently (FIPS 01 / 1 / 0400000US01, Open Library links) | Identity: one code in any spelling is one id |
| A percentage column filled with counts (65+ share = 6.9 million %) | Data: a `_pct` value over 10,000 is never written (changes such as inflation exempt) |
| City ranking mixed city proper, metro areas and Chinese prefecture totals | One definition per measure; other definitions are other measures or other classes |
| "Population" and "population_pct" twins, `revenue` vs `revenue_usd` | One measure, one key: a unit-suffixed twin takes the existing key |
| Narrow-down with 100+ countries in one list | Presentation: a continent level when over 12 countries |
| Deploys restarted agents mid-task; a day of collection lost | Orchestrator: workers drain and run from their own release copy |
| Unmet gate at budget end marked the task failed and escalated to a costlier model | Orchestrator: partial result kept, continuation queued |
| National subclass took territories, islands and city rows | Admission rule per class checked on move (e.g. 50 states + DC) |
| Wikidata areas read raw: hectares and m² stored as km² (Big Trout Lake 645 million km²); a weekly outlier check measured against a class already full of wrong values | Auditor: every loading task ends in an acceptance audit (`data_audit`): program checks that do not trust the class's own distribution (sources 3× apart, physical bounds, declared field ranges, 1,000× the median, twins) + an independent check of the ranking's top and random members; failed data goes back to the collectors with the findings, up to 3 rounds, then the manager. Data: physically impossible values refused at write. Sources: Wikidata quantity reads warn and the unit job re-reads values with their unit |
| A snapshot measure (lake area) opened on one source's year (2012), hiding the Caspian Sea | Presentation: a measure most members have for one period only opens on each member's latest value |
| Same lake from HydroLAKES ("Victoria") and Wikidata ("Lake Victoria") | Refinery: one class, same core name, one Wikidata-linked side, a measure within 15 % → merged (hourly) |
| Countries' continent stored as a Wikidata id → "Lakes in Q48" pages; World Bank aggregates ("World", "Euro area") typed as countries | Data: continents by name only; aggregates are `country_group`, never members of `country` |
| A metric's methodology written for one class (national parks) shown on every class's ranking (lakes) | Presentation: a ranking shows the method from its class's field template (`field.methodology`); a shared measure's own method only when one class declares it |
| Non-members in classes: a lagoon and a prehistoric lake among lakes, natural lakes among reservoirs, World Bank aggregates among countries | Data/Auditor: membership audit — members must be instances of the class's Wikidata anchors or their subclasses, must still exist, and in a class almost fully linked to Wikidata an unlinked member is suspect |

## The acceptance loop (Auditor)
collect (collector task) → `data_audit` (reviewer pool, the Auditor) → pass: `page_review` of the class's page → readers.
fail: the same kind of task again with `auditIssues` (fix at the cause, run `audit_class` until clean) → audited again;
the third failure goes to the manager (`arbitrate`). The program's blockers overrule an agent's approval. Models are
cheap compared with wrong data reaching readers: rework is the default, not the exception.

## Running without people (the look-ahead rule)
Early on the owner and the gatekeeper intervene; the platform must end up keeping quality on its own. So every
intervention is converted, not just done:
- **Escapes are framework work, not agent work.** A defect found outside the checks (a reader report, the owner, the
  gatekeeper) has its instance fixed by its owner agent, and its gap closed by the operators *in the framework*: a
  program check, a data standard, a generator fix. The agents work inside the framework with its tools; a gap the
  framework did not foresee cannot be closed from inside it. Reader reports raise an `escape` issue for the operators.
- **Presentation checks run as a reader** (hourly link check): every link opens; every Rank by choice opens its own
  view (no fallback to the default); no internal ids (Q48) where names belong.
- A manual data fix is never the end: the cause (the rule, recipe or generator) is fixed, and the check that would have
  found it is added.
