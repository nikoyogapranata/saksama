# Live model test results

Command: `npm run test:live`. Code: `tests/live/budi.live.ts`. All data is synthetic.

## Budi, 1 January 2027

**Model used:** `gemini-3.6-flash` (the value of `AI_MODEL` in `.env.local`), Gemini API free tier.

**Status: not finished, left open on purpose.** The first pass is complete. None of the three final rounds is complete.

| Image | First pass | Round 1 | Round 2 | Round 3 |
|---|---|---|---|---|
| `01-surat-sanksi.png` | Correct | Correct | Not run | Not run |
| `02-riwayat-pesanan.png` | Correct | Correct | Not run | Not run |
| `03-riwayat-lokasi.png` | Correct | Correct | Not run | Not run |
| `04-log-panggilan.png` | Correct | Correct | Not run | Not run |
| `05-foto-satpam.jpg` | Correct | Correct | Not run | Not run |
| `06-chat.png` | Correct | No answer (429) | Not run | Not run |
| `07-foto-gedung.jpg` | Correct | Not run | Not run | Not run |

"Correct" means the reading matched `evidence/budi/case.json` in `tests/live/compare.ts`. Every reading that came back was correct.

| Run (WIB) | What happened |
|---|---|
| 18.08 | First pass: images 01 to 05 passed and were saved. Image 06 timed out twice (60 seconds each). |
| 18.12 | First pass continued at image 06 and finished. Round 1 stopped at image 06 with HTTP 429. |

The 429 is the free tier's daily limit: 20 requests per day for this model. The three rounds need at least 21 requests, so they cannot finish in one day on this tier.

Since then, the separate first pass was removed: a full test is now the three rounds. Each round saves its own answers in `.live/` and continues on another day. Wrong answers are saved and count too. The five round 1 answers above were made before that change and were not saved, so round 1 starts again at image 01.

An earlier run the same way read the notice correctly, then stopped with HTTP 503. Its output was not kept, so it is not counted above.

## Other sample cases

Not tested yet. They are built in phase 4.
