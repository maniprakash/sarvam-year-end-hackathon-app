# CartVoice — 2-Minute Judge Demo

**Target duration: exactly 2:00.** Keep the deployed app open and signed in
before recording. Use the seeded **Karthik Raman** cart (`ta-IN`, Tamil;
Stainless steel filter coffee maker and filter coffee powder 500 g; ₹1,549).

> **Accuracy note:** CartVoice translates cart item names with Mayura; it does
> not generate or translate discount offers. The `discount_offered` field stays
> empty. Demo the translated cart items instead.

| Time | On-screen actions | Talking points |
| --- | --- | --- |
| **0:00–0:20** | Show the dashboard top. Point to the four KPI cards and click **Callback Later**, then click **All** to restore the list. | “CartVoice helps stores reconnect with customers who abandon carts through simulated, multilingual AI conversations. This live dashboard summarizes abandoned value, completed calls, recovered carts, and recovery rate. I can filter carts by status.” |
| **0:20–1:10** | Find **Karthik Raman**. Click **Start Voice Call**. Show the Tamil call panel and Mayura-translated item names. Keep Tamil selected. Click the microphone button, allow browser access if prompted, and say clearly in Tamil: **“தயவுசெய்து பிறகு அழைக்கவும்”** (“Please call me later”). Wait for the recognized text, the assistant’s reply, and audio controls; play audio if autoplay is blocked. | “I’m calling Karthik about his filter coffee cart in Tamil. Mayura translates the cart item names; it does not create a discount offer. I’ll answer by voice: ‘Please call me later.’ Saaras transcribes that audio, Sarvam 105B generates a concise Tamil reply, and Bulbul speaks it.” |
| **1:10–1:45** | Click **End call** and wait for completion. Point to **CALL COMPLETE**, the intent badge and manager summary. Close the completed panel. Point to the refreshed completed-call KPI and the cart’s status/intent badge. Click the **Karthik Raman** row or name to open saved call history; show the completed call’s transcript. | “Ending the call saves its transcript and outcome, then classifies intent with Sarvam Prism and creates an English manager summary. The KPI cards refresh from Supabase. Here the completed-call history shows the saved conversation, intent tag, and summary.” |
| **1:45–2:00** | Point briefly to the architecture diagram in the README, then show its Sarvam product list and language section. | “The stack combines Sarvam 105B, Saaras, Bulbul, Mayura, and Prism with Supabase auth, RLS, and analytics. The voice switcher includes English, Tamil, Hindi, Kannada, Telugu, Malayalam, Odia, Bengali, Gujarati, Marathi, and Punjabi; Assamese carts start in English. Calls cap at eight turns, with 250 maximum chat tokens. Judge access is documented in the README.” |

## Recording notes

- The call panel requires microphone permission for the Saaras segment. If
  permission is denied, use the typed-reply field, but note that this skips
  speech recognition.
- Autoplay may be blocked by the browser; use the audio controls to play the
  Bulbul response.
- Intent classification can vary. The Tamil callback request is phrased
  explicitly to make **Callback Later** more likely, but do not promise a
  particular model output.
- The eight-turn maximum includes the opening assistant greeting. This short
  demo ends explicitly rather than using all eight turns.
- Keep the final recording to the time ranges above: 20 + 50 + 35 + 15 seconds.
