# CartVoice

A simulated multilingual abandoned-cart voice recovery dashboard built with
Next.js, Supabase, and Sarvam AI for the Sarvam AI Year-End Hackathon.

## Setup

1. Install Node.js 22 or later and run `npm install`.
2. Create a Supabase project and run `supabase/schema.sql` in its SQL editor.
   The script creates the tables and three fictional sample carts; rerunning it
   does not overwrite existing sample rows.
3. Copy `.env.example` to `.env.local` and fill in `SARVAM_API_KEY`,
   `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`. The
   Supabase values are available in your project's API settings. Never commit
   `.env.local` or share your keys.
4. Run `npm run dev` and open [http://localhost:3000](http://localhost:3000).
   Start a voice call, then type or record the customer's response. Microphone
   access requires permission and HTTPS or localhost. Recordings automatically
   stop after 25 seconds.

This is a simulation: no telephone call is placed, no payment link is sent, and
no callback is scheduled. "Recovered" means the customer reported completing
the purchase; it is not verified against an order system. Browser autoplay
policies may require pressing play on the audio controls.

The app uses Sarvam's `sarvam-105b-conversations`, `bulbul:v4-flash`, and
`saaras:v3` models. Sarvam currently marks Saaras v3 as legacy. Customer/cart
data and audio are sent to Sarvam to generate and transcribe responses.

**Demo security:** `supabase/schema.sql` deliberately allows anonymous reads
and writes needed by this prototype. Anyone with the public Supabase URL and
anon key can access and modify demo data, and the app's API routes are
unauthenticated. Use fictional data only; before deploying with real customers,
add authentication, tenant-scoped row-level security, rate limiting, consent,
and appropriate data-retention controls. Do not expose this demo publicly.

## Original Python example

`python3 sarvam_example.py` remains available as a standalone chat API example.
It reads `SARVAM_API_KEY` from the environment or `.env`.
