# Intent: the action loop (design draft)

Saving and sorting work. What's missing is the step from **kept** to **done**: a save sits in Kept, well organised, and nothing helps the user actually do it. This doc designs that loop, starting with the first batch of save types.

Status: draft for discussion, December 2026. Nothing here is built yet.

## Decisions so far

| Question | Decision |
|---|---|
| Where does the doing happen? | Inside Intent wherever possible. Hand off to YouTube, Spotify or Maps only when the app can't do it itself, and track the result. People won't juggle five apps. |
| How does Intent understand the content? | It needs the transcript (videos, reels, podcasts) or the text (articles). See "Getting the content" below. |
| Personal or social? | Personal by default. Social for types that are naturally shared: places, cooking for people, working out together. |
| Proof of done | A **memory**: a photo, a voice memo (transcribed) or one line about how it felt. It proves the thing was done and becomes something to look back on. |
| First save types | Long content (podcasts, long videos, articles, books), recipes, workouts, routines, systems and traditions, and places. The rest are in the backlog. |
| Scheduling | A personal AI memory agent that learns when the user is free, proposes slots in a calendar, asks the user to confirm, and is easy to change ("move this to Sunday morning"). |
| Memes | Kept out of the action loop on purpose. Share or let go, no tasks. |

## The loop every save goes through

**Prompt → next small step → session → memory → reward → next step**

1. **Prompt.** The agent brings the save back at a slot the user has confirmed, or when the context fits (it's the weekend, they've arrived somewhere, it's the evening they usually cook).
2. **Next small step.** Never "watch the 2-hour podcast". Always the next 20 minutes, the next ingredient run, the next workout.
3. **Session.** Done inside Intent, or handed off and tracked.
4. **Memory.** A photo, voice memo or one line: proof it happened, and a throwback later.
5. **Reward.** Visible progress (session 3 of 6), the weekly done count on Mirror, a streak that forgives a missed day.
6. **Next step**, or Done.

The reasoning, from the behaviour model used earlier in the plan: people already have the motivation (they saved it). The app's job is to make the step smaller and to prompt at the right moment.

**One rule for all gamification: reward finishing things, never time spent in the app.**

## Type 1: Long content (podcasts, long videos, articles, books)

| Stage | What Intent does |
|---|---|
| Intake | Gets the length and the transcript or text. Uses the creator's chapters if there are any. |
| Break it down | AI splits it into sessions of about 20 minutes, each with a title ("Part 2: why sleep beats caffeine"). Books split by chapter and pages a day. |
| Schedule | The agent proposes slots for each session (a commute, a gym session, before bed). The user confirms or moves them. |
| Session | Articles open in an in-app reader. Videos and podcasts hand off to YouTube or Spotify at the right timestamp, or play in-app where allowed. Books: the user reads offline and marks pages. |
| Recall | After each session: 2–3 questions written from that part of the transcript, answered by voice or text. Answers are saved to the Journal as the user's own notes. |
| Resurface | The best answers come back a day, a week and a month later. |
| Done | Every session finished plus a final takeaway. The takeaway is the memory. |

**Why recall questions:** being tested beats re-reading. A meta-analysis found an average effect of g = 0.50 for testing over restudy, and g = 0.69 when the gap before the final test was over a day ([Rowland 2014](https://pubmed.ncbi.nlm.nih.gov/25150680/)). Questions must be specific to the content, not generic.

**What exists:** Snipd already does AI chapters, transcripts and headphone-tap highlights for podcasts ([App Store](https://apps.apple.com/app/id1557206126)). I found no evidence that it schedules sessions or tests recall. That's the gap Intent fills.

## Type 2: Recipes

| Stage | What Intent does |
|---|---|
| Intake | Pulls ingredients and steps from the transcript or caption. If neither has them, asks the user to fill them in once. |
| Plan | "When do you want to cook this?" The agent suggests an evening or weekend slot. |
| Shop | A grocery checklist, shareable to WhatsApp or family. It merges with other planned recipes that week. |
| Cook | Cooking mode: one step per screen, built-in timers, large text, hands-free "next step". |
| Memory | A photo of the dish, plus "would you make it again?" |
| Reward | Favourites come back ("cook it again?"). Mirror counts it as done. |
| Social | Optional: cook it for or with someone, and share the photo. |

**What exists:** many apps already turn Instagram, TikTok and YouTube recipe videos into recipes with grocery lists, including Snagbite, Plum, Wecipe and CookBook ([Snagbite](https://play.google.com/store/apps/details?id=at.snagbite.app), [Plum](https://apps.apple.com/app/id6756504374)). So recipe extraction alone isn't a moat. Intent's difference is that the recipe sits in the same loop as every other save: scheduled, done, remembered.

## Type 3: Workouts, routines, systems and traditions

| Stage | What Intent does |
|---|---|
| Set the goal | "How often do you want to do this?" (for example 3 times a week). For traditions: which date or occasion. |
| Schedule | The agent places sessions at confirmed slots and moves them when the day changes. |
| Session | A session card made from the saved post: exercises, sets, a timer. For routines: the steps as a checklist. |
| Check-in | One tap: done, or skipped with a reason. |
| Streak | Weekly, not daily, and forgiving: one miss doesn't break it. The rule is "don't miss twice". |
| Milestones | At 7, 21 and 66 days. |
| Memory | A photo or a voice note on how it felt, shown as a timeline of the habit. |
| Social | Optional workout buddy with a shared goal. |

**Why these choices:**
- **Habits take time.** In Lally et al. (2010), building automaticity took 66 days on average, ranging from 18 to an estimated 254. Missing a single day didn't hurt habit formation; being very inconsistent did ([UCL](https://www.ucl.ac.uk/news/2009/aug/how-long-does-it-take-form-habit)). So the loop runs for about 9–10 weeks, not one.
- **Forgiving streaks.** Duolingo reports that learners who reach a 7-day streak are 2.4 times as likely to come back the next day. Letting people hold two streak freezes raised daily active learners by only 0.38% ([Duolingo](https://blog.duolingo.com/how-duolingo-streak-builds-habit)). Streaks help; forgiveness is a small extra.
- **Buddies help a little.** Pairing people raised physical activity by a small-to-moderate amount (g = 0.20). The effect was larger when both people shared the same goal, and among friends and peers ([Carr et al. 2019 review](https://eprints.whiterose.ac.uk/136759/3/Review_of_Dyadic_Physical_Activity_Interventions_final_AAM.pdf)).

## Type 4: Reflection and self-improvement (ideas, concepts, frameworks, philosophy, quotes)

Prompts must be **context-aware**, not one generic question. The agent combines what the idea says with what it knows about the user's week:
- **A decision-making framework**, when the user has a big decision coming up: "Try the 10-10-10 test on the job choice you mentioned."
- **A quote about patience**, on a stressful day: shown in the evening with "Where did this apply today?"
- **A concept**: "Explain it back in 30 seconds." A voice answer counts as recall.

Related saves group into **themes** (discipline, money, relationships), each with a short weekly reflection. Over time, the Journal becomes the user's own self-improvement book, written from what they saved.

**Proof is applying it:** a voice memo or one line on when they used it.

## Type 5: Places

Arrival resurfacing is already built. On top of it:
- **Plan a visit:** the agent suggests a weekend slot.
- **Social by default:** invite friends, with a shared plan.
- **Memory:** a photo taken at the place, which completes the save.
- **Later:** a map of places done and still to do.

## Proof of done as memories

- **Capture:** photo, voice memo (transcribed by AI) or one line, whichever the user prefers. A memory is optional, but it's the reward and it closes the save.
- **Throwbacks:** "A month ago you cooked the miso ramen." Old memories come back occasionally, and also live in a **Memories** timeline.
- **Privacy:** private by default. Shared only when the user shares it.

## The AI memory agent and the calendar

- **Learns free time** from the calendar (with permission) and from when the user usually does things in Intent.
- **Proposes, never forces:** every slot shows as a suggestion. The user confirms it, moves it ("tomorrow evening instead"), or drops it.
- **Moves itself when plans change.** Reclaim.ai does this for habits: blocks start as "free" and turn "busy" as the day fills, then shift if something overlaps ([Reclaim help](https://help.reclaim.ai/en/articles/6207587-how-reclaim-manages-your-schedule-automatically)).
- **One place to see and change everything:** a week view inside Intent, optionally synced to Google or Apple Calendar.

## Getting the content (transcripts)

Everything above depends on knowing what's in the post. The routes, from safest to riskiest:

| Route | Works for | Risk |
|---|---|---|
| Caption and description text | Instagram captions, YouTube descriptions and chapters | Low; already used |
| Podcast transcripts published in RSS feeds | Podcasts that publish them | Low |
| Article text from the public page | Articles, Substack | Low to medium; respect paywalls |
| Book metadata (title, chapters, page count) | Books | Low |
| The user shares the video file into Intent, transcribed on the phone | Reels or videos the user has downloaded | Low. On-device speech-to-text exists on Android and iOS ([MediaPipe](https://developers.google.com/edge/mediapipe/solutions/audio/audio_transcriber)), but it adds a step for the user |
| The user records a voice note: "what's this about?" | Anything | Low, but adds a step for the user |
| Official YouTube caption API | Only videos the user owns | Not usable: it requires edit rights on the video ([Google](https://developers.google.com/youtube/v3/docs/captions/download)) |
| Third-party transcription services that fetch reels and YouTube videos | Almost anything | **High.** Instagram's terms bar automated collection without permission, and Meta has sued scrapers ([Instagram](https://help.instagram.com/581066165581870), [Meta](https://about.fb.com/news/2022/07/actions-against-scraping-for-hire/0)). Services such as Supadata or Apify actors fetch and transcribe on your behalf, which doesn't remove the risk |

**Recommendation:** start with the low-risk routes plus the user's voice note, and ask a lawyer before using any third-party transcription service. This decision affects the whole loop, so it comes first.

## What's built (Dec 2026)

- **Transcripts** (`apps/api/src/services/transcripts/`): routes tried in order, first hit stored in `save_transcripts`: article text from the open web, then the third-party provider slot (empty until a tool is picked), then a long caption. The user's own routes are explicit: paste the text (`PUT /saves/:id/transcript`) or send an audio/video file (`POST /saves/:id/transcript/audio`, transcribed with timestamps).
- **Sessions** (`services/study.ts`): split into ~20-minute sittings (timed segments for media, 230 words a minute for text), 2-3 recall questions each, scheduled every N days. The save's plan and reminder follow the next sitting; the last one marks the save done.
- **Recall**: asked right after a sitting, then at +1 day, +1 week, +1 month. Got it moves on, fuzzy repeats the gap, missed restarts at +1 day. Due questions show at the top of the Journal.
- **Memories** (`services/memories.ts`): text, photo or voice (transcribed); throwbacks from a week, a month, three months and a year ago. The app captures text for now.

## Suggested build order

1. **Long content:** sessions, recall questions, Journal notes. Start with YouTube and articles, where the text is easiest to get.
2. **Proof as memories:** photo, voice memo and the Memories timeline. Every type uses it.
3. **Recipes:** ingredients, grocery list, cooking mode.
4. **Workouts and routines:** frequency goals, check-ins, forgiving streaks.
5. **The agent:** proposed slots, then calendar sync.
6. **Social:** places and workout buddies.

## Open questions

1. **Transcripts:** which routes are we willing to use (see the table above)?
2. **Recall:** voice answers, typed answers, or both?
3. **Streaks:** weekly streaks for everything, or daily only for habits?
4. **Calendar:** read the user's Google Calendar from day one, or start with Intent's own week view?
5. **Pricing:** which of these features sit in the paid plan?
