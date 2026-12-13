# Security review

Done on **13 December 2026**, on the full system: the website (Next.js), the database rules (Supabase Postgres
row-level security), the AI service (FastAPI) and the hosting set-up.

## Method

1. **Leaked secrets:** searched every file and the whole git history for keys, tokens and passwords.
2. **Known weak packages:** `npm audit` for the website, `pip-audit` for the AI service.
3. **Attacks on the database rules:** a script signs in as a member (Demo Student) and as a signed-out visitor,
   and tries 45 things a dishonest user might try by calling the database API directly with their own sign-in.
   That skips the website's pages, which anyone can do with the public site key and a normal account.
   It ran on the local copy with made-up demo data, inside a transaction that is rolled back.
4. **Code reading:** every server action, the two API routes, the sign-in flow, every AI service endpoint, the
   Interview Coach connection and the Admin Assistant.
5. **Fixes, then the same attacks again,** plus new automatic tests (below).

## What was already good

- **Secrets:** none in the code or the git history. Only `.env.example` files with empty values are tracked.
- **Packages:** 0 known problems in the website packages that are shipped, and 0 in the AI service packages.
  (Development tools had some; `npm audit fix` cleared them.)
- **Database rules were on every table**, and most attacks failed. Examples:
  - posting as someone else;
  - editing or deleting other people's posts and messages;
  - making yourself an admin or verified;
  - reading other people's chats, joining a chat, or writing into one;
  - finding out who asked an anonymous question;
  - reading other members' Interview Coach sessions, the Admin Assistant log, reports or embeddings;
  - calling admin functions;
  - sending fake notifications.
- **Admin pages and actions** all check for an admin on the server, not only by hiding buttons.
- **AI service:**
  - Every call needs the service key, compared in constant time.
  - The Admin Assistant re-checks in the database that the caller is an active admin.
  - The Admin Assistant's own SQL queries (its query_data tool) run as a separate database role,
    `assistant_reader`, with its own password (`ASSISTANT_DATABASE_URL`). That role can only read the privacy-safe
    views in the `assistant` schema; its transactions are read-only and each statement stops after 3 seconds.
    The views leave out emails, location, message text and who talks to whom, who practised with the Interview
    Coach (and their results), the private note of referrals, and who asked anonymous questions. Tested in
    `rls_test.sql` and `test_assistant_data.py` (escape attempts such as switching role, reading other schemas,
    writing and slow queries are all refused).
  - Interview Coach tickets are signed, single-use and expire after 10 minutes. The live connection only
    accepts the website's own address (origin check), and there is a daily limit per member.
  - Search by meaning and mentor suggestions already used only the basics of restricted profiles.
- **Sign-in:**
  - Email confirmation is on, and passwords have at least 8 characters.
  - The sign-in link only accepts known pages to go on to, so there is no open redirect.
  - Supabase only sends links back to the site's allowed addresses.
- **Uploads:** Storage itself checks file types and sizes, and members upload only into their own folder.
- **HTTPS only:** Vercel sends HSTS.

## What was found and fixed

| # | Severity | Problem | Fix |
|---|---|---|---|
| 1 | **High** | Any signed-in member could read another member's **personal email** and HTU email straight from the database. | Members can read only the public columns of `profiles`. Emails come from the new function `profile_private()`, only for the owner and admins. Members can no longer change their university email after sign-up. |
| 2 | **High** | **Suspension was enforced only by the website.** A suspended member's sign-in still let them post, ask, message and read everything through the database. | Suspended accounts are now locked out by the database itself: a "restrictive" rule on every table, plus the helper functions (`my_profile_id()`, `is_admin()`). They can still read their own profile, so the website can show the "suspended" page. The Q&A view checks this too. |
| 3 | **Medium** | **"Restricted profile" was enforced only on the profile page.** Others could still read the about text, LinkedIn link, experience, skills, projects and timeline: through the database, and partly through people cards and search by skill or company. | The database rules on experience, projects, timeline and skills now follow `can_see_full_profile()`. The detail columns come only from `profile_private()`, which follows the same rule. |
| 4 | **Medium** | Update rules said *who* may update a row, not *which columns*. A member could rewrite a connection request so that someone else appeared to have accepted them. A member could also accept their own referral request. | Triggers keep the other columns fixed:<ul><li>connections: only the status changes;</li><li>referrals: only the person asked can accept or decline;</li><li>chat membership: only the "read" time changes;</li><li>notifications: only "read" changes.</li></ul> |
| 5 | **Medium** | A **signed-out visitor** with the public site key could read every question and answer title, and look up names by id. | The signed-out ("anon") role now has no access to any table, view or function. New functions are no longer open to everyone by default. |
| 6 | Low | **Shared resource files** were in a public storage bucket, so anyone with a file's address could download it. | The bucket is private; the website gives members links that work for one hour. |
| 7 | Low | No browser protection headers apart from HTTPS-only. | Every page now sends five headers:<ul><li>`Content-Security-Policy` (no framing by other sites, forms only to this site);</li><li>`X-Frame-Options`;</li><li>`X-Content-Type-Options`;</li><li>`Referrer-Policy`;</li><li>`Permissions-Policy` (microphone only for the Interview Coach; no camera or location).</li></ul> |
| 8 | Low | The admin CSV export could carry a spreadsheet formula, because members type company and skill names. | Cells that start like a formula are written as text. |
| 9 | Low | The Interview Coach's "what people in this job know" counted restricted members' skills. | It uses only what any member may see (basics for restricted profiles), like the rest of the AI. |

The database changes are in two migrations:
- `20261213000001_security_review.sql` only adds rules and functions.
- `20261213000002_security_review_lockdown.sql` takes away direct access.

The live site can be updated with no downtime: part 1, then the new website, then part 2.

**Result:** after the fixes, all 45 attacks fail, including the new ones for suspended members, restricted
profiles and private fields. The website still works: all 18 website tests pass, and the changed pages were
opened and checked (profile, edit profile, admin review queue, resources, CSV export).

## New automatic tests

`backend/supabase/tests/rls_test.sql`, which runs on every pull request, now also checks:
- A suspended member can't read, post or start a chat, but still sees their own profile.
- Restricted details stay hidden from members who haven't talked to the person, but are visible to their chat
  partners and to the owner.
- Emails are readable only by the owner and admins. A member can't change their university email.
- Nobody can swap who sent a connection request, and only the person asked can accept a referral.
- A signed-out visitor can't read questions or look up names.

Running these tests without the fix makes them fail, so they really guard against these problems.

## Accepted risks (known, kept on purpose)

- **Mentoring topics and the mentoring flags** stay visible on restricted profiles. The member chose them so
  that mentors and mentees can find each other.
- **Claiming an imported profile:** a new member can claim an imported profile before an admin reviews the claim
  (it shows as "flagged"). Admins approve or reject claims on the review page.
- **Anyone can create an account.** Non-HTU emails wait for admin review ("pending"), but they can already use
  the site, as designed for graduates whose HTU email was closed.
- **Profile text reaches the AI models.** Members' own words (headlines, experience) are sent to the Admin
  Assistant's model, so someone could write instructions into their profile. The assistant's tools are read-only
  and its answers go only to admins, so the harm is limited to a wrong answer. Even a tricked query cannot reach
  more than the `assistant` views, because the database role, not the model, decides what can be read.
- **Import from LinkedIn sends the member's PDF text to the AI model (Groq).** Before it is sent, the service
  removes emails, phone numbers and the contact lines; the PDF is read in memory and never stored; the member
  sees a preview and saves only what they tick; each member can import 10 times a day. Location, education and
  the name in the PDF are never imported.
- **A suspended member cannot delete their own account.** An admin can do it for them.

## Recommendations

- **Rate limits:** Supabase limits sign-in and email sending, and the Coach has a daily limit. Posting and
  messaging have no limit of their own; add one if the platform grows beyond HTU.
- **When adding a table:** turn row-level security on, add the "suspended members are locked out" rule, and
  revoke access from `anon` (the default privileges already do this for functions).
- **Secrets:** keep them only in Vercel, Render and Supabase settings. Rotate the service key if it is ever
  shared by mistake.

## How to repeat

- Packages: `npm audit` in `frontend/`; `pip-audit -r requirements.txt` in `backend/ai-service/`.
- Database rules: the database-security job in `.github/workflows/ci.yml` (or run it locally against a fresh
  database: `tests/stub_supabase.sql`, then all migrations, then `tests/rls_test.sql`).
