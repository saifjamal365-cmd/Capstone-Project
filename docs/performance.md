# Performance results

Measured on **13 December 2026** on the live system (https://htu-nextstep.vercel.app), from a home internet connection
in Jordan. Website on Vercel, database on Supabase Cloud, AI service on Render's free plan, all in Frankfurt.
The measuring scripts call the real services; any test data they create is deleted straight after.

## 1. Page quality: Lighthouse

Google Lighthouse 12, run 3 times per page; the table shows the middle (median) run. "Phone" is Lighthouse's
standard slow-phone simulation (throttled CPU and 4G network); "Computer" is its desktop preset.

| Page | Device | Performance | Accessibility | Best practices | SEO | First paint | Largest paint | Blocking time | Layout shift |
|---|---|---|---|---|---|---|---|---|---|
| Welcome (`/`) | Phone | **96** | 96 | 100 | 92 | 0.97 s | 2.01 s | 204 ms | 0 |
| Welcome (`/`) | Computer | **100** | 96 | 100 | 92 | 0.39 s | 0.50 s | 0 ms | 0 |
| Sign in (`/login`) | Phone | **98** | 96 | 100 | 92 | 0.98 s | 2.03 s | 143 ms | 0 |
| Sign in (`/login`) | Computer | **100** | 96 | 100 | 92 | 0.39 s | 0.47 s | 11 ms | 0 |

All three phone runs scored 91–99 (welcome) and 95–99 (sign in); all computer runs scored 100.
Google's "good" thresholds are: largest paint under 2.5 s, layout shift under 0.1. Both pages meet them on the phone test.

What Lighthouse flagged, and how it was fixed:
- **Colour contrast (accessibility 96):** white text on the HTU red buttons, and red text on white, had a contrast
  ratio of 3.4–4.0; WCAG AA asks for 4.5 for normal-size text.
  - **Fix:** the red is now a little deeper, the same HTU hue (`#e8343f` became `#d41823`, 5.3:1 on white).
  - In the dark theme red text and red backgrounds now use two colours (`brand` `#f15b65` for text, `brand-fill`
    `#d41823` behind white text), because no single red passes on both.
  - The scroll fade on the welcome page also finishes sooner, so text is never left half-transparent.
- **robots.txt (SEO 92):** the site had no `robots.txt`; that address was sent to the sign-in page.
  **Fix:** `app/robots.ts` now serves one (public pages allowed, members' pages not).

After the fixes, Lighthouse on the local build gives **accessibility 100 and SEO 100** on the welcome, sign-in and
join pages, on phone and computer, in both light and dark mode.

## 2. Member pages on the live site

A real Chrome browser (Playwright), signed in as Demo Student and Demo Admin, loads each page from scratch.
Each page was loaded once to warm up and then 5 times; the table shows the median.

| Page | Server first byte | First paint | Largest paint | Fully loaded |
|---|---|---|---|---|
| Home feed `/` | 76 ms | 372 ms | 1.01 s | 0.81 s |
| People `/people` | 75 ms | 360 ms | 0.72 s | 0.64 s |
| People, search by meaning | 73 ms | 412 ms | 1.04 s | 0.98 s |
| Mentors `/mentors` (AI suggestions) | 73 ms | 372 ms | 1.41 s | 1.37 s |
| Q&A `/questions` | 74 ms | 360 ms | 1.01 s | 0.76 s |
| Messages `/messages` | 73 ms | 384 ms | 0.38 s | 0.63 s |
| Interview Coach `/coach` | 74 ms | 372 ms | 1.02 s | 0.71 s |
| Career insights `/insights` | 74 ms | 396 ms | 0.40 s | 0.77 s |
| Profile `/profile/…` | 79 ms | 392 ms | 0.70 s | 0.65 s |
| Admin dashboard `/admin` | 77 ms | 376 ms | 0.38 s | 0.70 s |
| Admin members `/admin/users` | 76 ms | 368 ms | 0.37 s | 0.67 s |
| Admin career insights | 77 ms | 400 ms | 1.03 s | 0.79 s |

The first byte is fast because the website sends the page frame at once and streams the data parts in as they
are ready (React Suspense). The slowest page is Mentors, because it waits for the AI service to rank people.

## 3. AI service response times

Called directly from the same connection, 20 calls each, after the service was awake.
"95th percentile" means 19 of the 20 calls were at least this fast.

| Call | Median | 95th percentile | Fastest | Notes |
|---|---|---|---|---|
| Health check | 79 ms | 145 ms | 74 ms | about the network round trip to Frankfurt |
| Search by meaning (`/search`) | 360 ms | 1.49 s | 205 ms | 270 ms of work on the server (median) |
| Mentor suggestions (`/suggestions`) | 484 ms | 987 ms | 400 ms | hybrid TF-IDF and embeddings ranking, 10 results |
| Similar questions (`/questions/similar`) | 101 ms | 1.00 s | 94 ms | |

**Cold start (free plan):** after 15 minutes without visitors, Render puts the service to sleep. The first request
then takes **53 s** to wake it, and the first search after waking takes **13 s** while the language model loads.
While the service is waking, the website keeps working with its normal search and suggestions.
Render's paid Starter plan (7 USD a month) never sleeps, which removes this delay.

## 4. AI agents

| Agent | Measure | Result |
|---|---|---|
| Interview Coach | Coach starts answering (text), median of 4 answers | **1.87 s** |
| Interview Coach | Coach starts speaking (first audio), median of 4 answers | **2.07 s** |
| Interview Coach | Greeting at the start (text / audio) | 4.27 s / 4.44 s |
| Interview Coach | Report ready after "end" | 0.55 s |
| Admin Assistant | Answer to a question (one tool call each), median of 4 questions | **1.60 s** (range 1.27–1.85 s) |

The Coach was tested with typed answers. With a spoken answer, speech recognition (Whisper large-v3-turbo on Groq)
adds about 0.3–0.5 s before the reply starts. The reply streams sentence by sentence, so the coach starts speaking
before the whole answer is written.

## 5. Automatic tests (for comparison)

The 19 website tests (`frontend/e2e`) take about 1.5 minutes locally and run on every pull request on GitHub Actions,
together with the 81 AI service tests and the database security tests (`.github/workflows/ci.yml`).

## How to repeat

- Lighthouse: `npx lighthouse https://htu-nextstep.vercel.app --only-categories=performance,accessibility,best-practices,seo`
  (add `--preset=desktop` for the computer test).
- Page times and AI timings were taken with small Playwright and Python scripts against the live site, signed in
  with one-time sign-in links for the demo accounts, never real member accounts.
