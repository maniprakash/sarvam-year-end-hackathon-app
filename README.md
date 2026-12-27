# CartVoice

**CartVoice** (Open Initiative track) simulates multilingual recovery calls to
help stores reconnect with customers who leave items in their carts.

**Live demo:** https://sarvam-year-end-hackathon-app.vercel.app/

**2-minute demo video:** To be added on December 29.

**Sarvam stack:** Sarvam 105B, Bulbul, Saaras, Mayura, and Sarvam Prism for
intent classification. The eight requested language preferences are `en-IN`,
`ta-IN`, `hi-IN`, `kn-IN`, `te-IN`, `ml-IN`, `as-IN`, and `od-IN`.
Assamese carts start in English because Assamese is not currently available in
the configured voice switcher.

### Manual Judge QA Checklist

1. Sign in using the demo access section below.
2. Filter carts by status and select a regional-language cart.
3. Start a call and check the Mayura-translated item names; the demo does not
   make or translate discount offers.
4. Respond using the microphone or typed input, and switch language if desired.
5. End the call and check its intent badge, summary, and refreshed KPI cards.

## Demo access

- Demo: [CartVoice on Vercel](https://sarvam-year-end-hackathon-app.vercel.app/)
- Sign-in email: `judge@cartvoice.demo`
- Sign-in password: `Demo123$`

## Features

- **Simulated recovery calls:** Select a cart and respond as the customer by
  typing or recording audio. The panel shows the transcript, generated speech,
  cart details, and translated item names.
- **Multilingual conversations:** Switch the call language in the panel for
  the next turn. Speech recognition, replies, translation, and speech
  synthesis use that selection.
- **Live recovery analytics:** Dashboard cards show total cart value, completed
  calls, recovered cart count and value, and recovery rate. They refresh after
  call updates and completion.
- **Call intent and summaries:** Completed calls receive an intent tag and a
  concise English manager summary when available. Intent appears as a colored
  badge on the cart and in the completed call panel.
- **Call history and filters:** Select a cart to review up to its 50 most
  recent completed calls and saved transcripts; filter the cart list by status.
- **Judge-friendly access:** The login page points judges to the demo access
  information above. Access is still restricted to authorized Supabase users.

This is a simulation: it does not place telephone calls, send payment links,
schedule callbacks, or verify purchases against an order system. A recovered
status means the customer reported completing the purchase.

## Architecture & Sarvam AI Stack

The Next.js App Router dashboard uses TypeScript and Tailwind CSS, with server
routes connecting to Sarvam AI and Supabase. Supabase stores carts, transcripts,
and analytics and enforces authentication and row-level security (RLS).

| Product | Model | Role |
| --- | --- | --- |
| Saaras | `saaras:v3` | Transcribes recorded customer speech. |
| Sarvam Chat | `sarvam-105b-conversations` | Generates concise call replies and outcomes. |
| Bulbul | `bulbul:v4-flash` | Converts replies to speech. |
| Mayura | `mayura:v1` | Translates cart item names. |
| Sarvam Prism / Decisions API | `sarvam-prism` | Classifies completed-call intent. |

Sarvam Chat also uses `sarvam-105b` to generate the English manager summary.
Sarvam currently marks Saaras v3 as legacy. Customer and cart data and recorded
audio are sent to Sarvam when needed for these features.

## Languages

The call switcher supports English (`en-IN`), Tamil (`ta-IN`), Hindi (`hi-IN`),
Kannada (`kn-IN`), Telugu (`te-IN`), Malayalam (`ml-IN`), Odia (`od-IN`),
Bengali (`bn-IN`), Gujarati (`gu-IN`), Marathi (`mr-IN`), and Punjabi
(`pa-IN`). Language configuration is maintained in `src/lib/languages.ts`.

Assamese (`as-IN`) is supported as a cart preference, but is not offered in the
voice switcher because Bulbul v4 and Mayura v1 do not currently support it.
Assamese carts start in English. If translation fails, the original item name is
used.

The original eight requested language codes are `en-IN`, `ta-IN`, `hi-IN`,
`kn-IN`, `te-IN`, `ml-IN`, `as-IN`, and `od-IN`; Assamese is subject to the
voice limitation above.

## Judge Demo Flow

1. Sign in using the access information above and review the live INR recovery
   analytics at the top of the dashboard.
2. Start a call for a Hindi or Tamil cart, or choose another supported regional
   language in the call panel. Type or record a customer response.
3. Ask for a callback or say the purchase is complete, then select **End call**
   to see the summary, intent badge, and updated dashboard.
4. Select the cart row to review its saved transcript, then try the status
   filters above the cart list.

## Analytics and call completion

| Card | Calculation |
| --- | --- |
| Total Abandoned Cart Value | Sum of all cart values, in INR. |
| Total Calls Completed | Calls with a completion timestamp. |
| Carts Recovered | Count and total value of carts marked recovered. |
| Recovery Rate | Recovered carts divided by all carts, as a percentage. |

Select **End call** to finish a call and view its summary. The panel's close
control also ends an active call. Calls allow up to eight model turns, including
the opening greeting; the next request returns a text-only wrap-up and completes
the call. Failed reserved turns count toward the limit. The conversation model
uses a maximum of 250 output tokens per turn.

Intent tags are **High Intent**, **Price Sensitive**, **Callback Later**, and
**Not Interested**. If the customer's intent is unclear, there is no customer
response, or classification is unavailable, the tag is left unset. A summary
is generated separately and can also be unavailable. Earlier calls without a
completion timestamp are not counted as completed.
Saved transcripts display the text recorded during the call, including any
translated offer text actually present. The current demo does not make
discount offers or translate offer text.

## Local setup

1. Install Node.js 22 and run `npm install`.
2. Create a Supabase project and run `supabase/schema.sql` in the Supabase SQL
   Editor. It creates the tables, functions, access policies, and eight
   fictional sample carts.
3. In Supabase Authentication, disable public sign-ups and anonymous sign-ins.
   Create an email/password user for each person who needs access, then copy
   each UUID from **Authentication > Users**. Run the following for each user,
   replacing the example UUID:

   ```sql
   insert into public.authorized_users (user_id)
   values ('00000000-0000-4000-8000-000000000000')
   on conflict do nothing;
   ```

4. Copy `.env.example` to `.env.local` and set `SARVAM_API_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. Find the
   Supabase values in the project's API settings. Never commit `.env.local` or
   share your keys.
5. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).
   Sign in, select a cart, and start a simulated call.

Microphone recording requires browser permission and HTTPS or localhost.
Recordings stop after 25 seconds, and recordings larger than 3 MiB are rejected.
Browser autoplay policies may require pressing play on the audio controls.

## Updating an existing database

Before deploying the analytics and intent features, run
[`supabase/analytics_migration.sql`](supabase/analytics_migration.sql) in the
Supabase SQL Editor. It adds `intent_tag` and `completed_at`, the required
column grants, and an analytics function that respects existing row-level
security. It does not mark historical calls as completed.

The standalone column change requested for `intent_tag` is:

```sql
alter table public.recovery_calls
  add column if not exists intent_tag text;
```

**That statement alone is not sufficient** for the updated app; run the full
analytics migration. If the database has not yet received the turn-limit
migration and functions, rerun `supabase/schema.sql` as well. The schema seed
uses `on conflict do nothing`, so it does not overwrite existing sample cart
rows. To insert only the five additional carts, use
[`supabase/seed_day3.sql`](supabase/seed_day3.sql); it does not apply either
migration.

## Deploy to Vercel

1. Push the project to GitHub and import it in Vercel. Vercel recognizes
   Next.js and uses the `npm run build` script and Node.js 22.
2. Apply the required database changes before deploying. Set
   `SARVAM_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` for each Vercel environment, using the
   appropriate Supabase project. Never expose the Sarvam key in a
   `NEXT_PUBLIC_` variable. Redeploy after changing environment variables.
3. Ensure Fluid compute is enabled so the call route's 240-second maximum
   duration is supported. Open the deployment and sign in.

## Security and demo limitations

Only users listed in `authorized_users` can access the workspace. Remove a
user's row from that table to revoke workspace access; also disable or remove
their Supabase Auth account when appropriate.

Each allowlisted account can access and modify all demo carts and calls,
including directly through the Supabase API. Use fictional data only. Call
requests are limited to 10 per account per minute. Before handling real
customers, add tenant-scoped permissions, stronger abuse controls, consent,
and appropriate data-retention controls. Restrict Vercel preview access and
use separate Supabase projects when preview and production data should not be
shared.

## Development commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the local development server. |
| `npm run lint` | Run ESLint. |
| `npm test` | Run the helper tests. |
| `npm run build` | Create the production build. |
| `npm run test:integration` | Run isolated, mocked API integration tests against the production build. |

## Original Python example

`python3 sarvam_example.py` remains available as a standalone chat API example.
It reads `SARVAM_API_KEY` from the environment or `.env`.
