# Workout summary brief (template)

`workout-summary.py` (v144) requires the owner's rules in `private/summary-brief.md`; without it the run stops
with `config-error`. The app adds its own generic rules (no diagnosis, stay within the program's rx for rehab
work, no RIR/RPE terms, an incomplete food day is never called a shortfall, JSON only). Copy this into
`private/summary-brief.md` and replace every line with your own:

```markdown
# My rules for the post-workout summary

Training
- How I train my working sets (rep range, when the weight goes up).
- Which phase the program is in and whether that is on purpose.
- My goal (bodyweight, body fat, a performance target).

Food
- My daily protein target, and whether I want to be pushed past it.
- Allergies and foods to never suggest.
- How I take my shakes and drinks.

Tone
- How I want to be talked to.
```

Keep medical details out of it beyond what a coach needs; the summary never diagnoses.
