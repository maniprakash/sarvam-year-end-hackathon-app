# CartVoice

A simulated multilingual abandoned-cart voice recovery dashboard built with
Next.js, Supabase, and Sarvam AI for the Sarvam AI Year-End Hackathon.

## Demo access

- Demo: [CartVoice on Vercel](https://sarvam-year-end-hackathon-app.vercel.app/)
- Sign-in email: `judge@cartvoice.demo`
- Sign-in password: `Demo123$`

## Setup

1. Install Node.js 22 and run `npm install`.
2. Create a Supabase project and run `supabase/schema.sql` in its SQL editor.
   The script creates the tables and eight fictional sample carts; rerunning it
   does not overwrite existing sample rows. **Existing deployments must rerun
   this script** before deploying the updated app to add the turn-limit
   migration and functions. To add only the five new carts, run
   `supabase/seed_day3.sql` separately; this does not apply the migration.
3. In Supabase Authentication, disable public sign-ups and anonymous sign-ins,
   then create an email/password user for each person who needs access. Copy
   each user's UUID from Authentication > Users. In the SQL editor, run the
   following for each user, replacing the example UUID:

   ```sql
   insert into public.authorized_users (user_id)
   values ('00000000-0000-4000-8000-000000000000')
   on conflict do nothing;
   ```

   Only explicitly authorized users can access the shared workspace. To revoke
   access, delete their row from `authorized_users` using the SQL editor.
4. Copy `.env.example` to `.env.local` and fill in `SARVAM_API_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The
   Supabase values are available in your project's API settings. Never commit
   `.env.local` or share your keys.
5. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).
   Sign in with an authorized account, start a voice call, then type or record
   the customer's response. Microphone access requires permission and HTTPS or
   localhost. Recordings automatically stop after 25 seconds; recordings larger
   than 3 MiB are rejected.

## Deploy to Vercel

1. Commit and push the project to GitHub, then import it in Vercel. Vercel
   recognizes Next.js and uses the `npm run build` script and Node.js 22.
2. Set `SARVAM_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, and
   `NEXT_PUBLIC_SUPABASE_ANON_KEY` in Vercel's environment settings for each
   deployment environment. Use the same Supabase project where you applied the
   schema and authorized your user. Never expose the Sarvam key in a
   `NEXT_PUBLIC_` variable. Redeploy after changing environment variables.
3. Ensure Fluid compute is enabled so the call route's 240-second maximum
   duration is supported. Open the deployment and sign in.

This is a simulation: no telephone call is placed, no payment link is sent, and
no callback is scheduled. "Recovered" means the customer reported completing
the purchase; it is not verified against an order system. Browser autoplay
policies may require pressing play on the audio controls.

The app uses Sarvam's `sarvam-105b-conversations`, `bulbul:v4-flash`, and
`saaras:v3` models, plus `mayura:v1` for item-name translation. Sarvam
currently marks Saaras v3 as legacy. Customer/cart data and audio are sent to
Sarvam to generate and transcribe responses.

The call panel can switch supported voice languages for the next turn. Sarvam
does not currently support Assamese in Bulbul v4 or Mayura v1; Assamese carts
start in English and the switcher only lists supported voices. Failed
translations fall back to the original item names. Calls allow eight model
turns, including the opening greeting; the next request returns a text-only
wrap-up. Failed reserved turns also count toward the limit.

**Demo security:** Each allowlisted account can access and modify all demo
carts and calls, including directly through the Supabase API. Use fictional
data only. Call turns are limited to 10 requests per account per minute. Before
handling real customers, add tenant-scoped permissions, stronger abuse controls,
consent, and appropriate data-retention controls. Restrict Vercel
preview access and use separate Supabase projects for preview and production
if their data should not be shared.

## Original Python example

`python3 sarvam_example.py` remains available as a standalone chat API example.
It reads `SARVAM_API_KEY` from the environment or `.env`.
