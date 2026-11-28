# Owner actions (what only the owner can do)

Keep this list current; done items move to the bottom.

1. **Meta (Instagram + Facebook)**: sign in to Facebook in Chrome and say so — I create the Meta developer app and
   request the permissions. Needed from you: an Instagram business or creator account linked to a Facebook page
   (Instagram business discovery reads other public business/creator accounts through it).
2. **X**: sign in to X in Chrome; decide on the X API Basic plan (about 200 USD/month). Without it, X followers come
   from Wikidata only (often stale).
3. **Twitch**: sign in to Twitch in Chrome (Twitch requires two-factor sign-in for its developer console); I register
   the application.
4. **Reddit**: reddit.com/prefs/apps → "create another app" → type "script" (the browser extension cannot open Reddit,
   so this one is yours; about 2 minutes).
5. **TikTok Research API**: decide whether to apply (it is for non-profit / academic research; an institutional
   affiliation helps). I can draft the application.
6. **Weibo / Douyin / Xiaohongshu**: only through Chinese developer identities or partner agreements — decide whether
   to pursue; until then Wikidata counts only, no scraping.
7. **Affiliate programs** (money): Amazon Associates and the networks (Impact, CJ, Rakuten, Awin) — sign up; I wire the
   links.
8. **Paid capacity** (optional): Jina credit; higher Exa / Tavily caps; DeepSeek key.
9. **Storing a key**: after any of the above, run on the server `sh ~/setkey.sh NAME` (e.g. `META_ACCESS_TOKEN`,
   `X_BEARER_TOKEN`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`, `REDDIT_CLIENT_ID`, `REDDIT_CLIENT_SECRET`) and paste
   the value; it is not shown and services restart. The source register (admin → Sources) then shows the platform
   connected.
