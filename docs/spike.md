# Classifier spike

Run 2026-12-16 on 20 real TikTok videos found with two app keywords (US, top search), prompt p1+8d7a9ad7, through OpenRouter with `data_collection: deny` and `zdr: true`. Aggregates only: no video IDs, handles or hooks.

| Model | Tier | Valid output | Avg input tokens | Avg output tokens | Input tokens vs estimate | Avg cost | Total | Avg latency |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| google/gemini-3.1-flash-lite | text | 20/20 | 2895 | 245 | 98% | US$0.00109 | US$0.0218 | 1.7 s |
| google/gemini-3.1-flash-lite | video | 20/20 | 6553 | 291 | 45% | US$0.00233 | US$0.0465 | 6.7 s |
| google/gemini-3.5-flash-lite | text | 20/20 | 2895 | 251 | 98% | US$0.00150 | US$0.0299 | 1.8 s |
| google/gemini-3.5-flash-lite | video | 20/20 | 6553 | 297 | 45% | US$0.00271 | US$0.0542 | 5.9 s |

Video tier, agreement between the two models on the same videos: format 13 of 20, hook type 10 of 20, app detected or not 16 of 20. Agreement is not accuracy; accuracy comes from the labeled eval.

Errors: none.

Total spent on OpenRouter: US$0.1524.

After this run `VIDEO_TOKENS_PER_SECOND` went from 290 (Gemini default resolution) to 100, measured here: about 3,650 extra input tokens for an average video of 40 s. The text tier estimate was already within 2%.
