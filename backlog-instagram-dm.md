# Backlog: Save by Instagram DM (paused)

**Status:** Built, deployed and tested end to end. Switched off in the app (no button) until we're ready to launch it.

## Why it exists
iOS can't share Instagram **ads** through the share sheet (Android can). The workaround: people DM any post, reel or ad to the Instagram page **@intentmaxxing**. Meta's webhook sends the DM to our API, which saves it to that person's Intent inbox.

## What works today
- A person links their Instagram account once by DMing a code like `INTENT-XXXXXX`.
- After that, any post, reel or ad they DM to the page becomes an inbox save (caption, image, expiry, category and short title filled in later).
- Duplicate deliveries are ignored. Unlinked senders are ignored.
- Tested: link code, 3 shares including an ad.

## What it can't do (Meta limits)
- **No link to the original for posts and ads.** Meta sends only a CDN image URL, not the post address. Only reels include an `instagram.com` link. We tried the message `shares` field with a token on both Meta hosts and Meta rejected it. Saves from DMs have no "Open original".
- **Real users can't use it yet.** The Meta app is in Development mode, so only people with a role on the app (testers) can DM it. Public use needs Advanced Access: App Review for the messaging permission, probably Business Verification, Live mode, a privacy policy URL and a data-deletion URL.

## How to turn it back on (about 10 minutes)
1. In `apps/mobile/App.tsx`: add back `import { InstagramLinkSheet } from "./src/components/InstagramLinkSheet";`, the state `const [dmOpen, setDmOpen] = useState(false);`, a "Save by DM" button in the header that calls `setDmOpen(true)`, and `<InstagramLinkSheet visible={dmOpen} onClose={() => setDmOpen(false)} />`.
2. Rebuild the iOS app.
3. Nothing to change on the server. It is still live.

## Before real users
- [ ] Meta App Review + Business Verification + Live mode (Advanced Access)
- [ ] Remove the raw payload log in `apps/api/src/routes/instagramWebhook.ts` (the `[ig-webhook] verified …` line)
- [ ] Delete `INSTAGRAM_ACCESS_TOKEN` from Vercel (unused leftover from the link test)
- [ ] Add migrations 012 and 013 to the root `db:migrate` script (013 was applied by hand)
- [ ] Decide how to show saves with no original link (hide "Open original" already works; optional "came from a DM" note)
- [ ] Tell testers: reels keep their link; posts and ads keep caption and image only

## Where the code lives
- Migration: `db/migrations/013_instagram_dm.sql`
- Server: `apps/api/src/services/instagramInbound.ts`, `routes/instagramLink.ts`, `routes/instagramWebhook.ts`
- App: `apps/mobile/src/components/InstagramLinkSheet.tsx` (unused for now)
- Env vars in Vercel: `META_VERIFY_TOKEN`, `META_APP_SECRET`
