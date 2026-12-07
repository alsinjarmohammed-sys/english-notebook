# دفتر الإنجليزية

An English-learning app with an Arabic interface, covering A1 to C2. It runs as an installable web app (PWA) and works offline.

## What works in this version
- Learning path: 18 units, each with words, grammar, a story, listening, speaking and writing steps, and a unit test.
- Flashcards with spaced repetition, quizzes, word spelling and sentence dictation.
- 18 grammar lessons and 12 graded stories with tap-to-translate for key words.
- Pronunciation practice with the microphone (Chrome or Edge, including Chrome on Android).
- Progress is saved on the device.

## AI features
These features need the small server in `worker/`, which holds your Anthropic API key:
- the conversation partner and the spoken level test
- writing correction
- generated listening dialogues
- translating words that are not in a story's glossary

They stay off until `AI_URL` in `index.html` points at the deployed server.

### Set up the AI server (Cloudflare Workers, free plan)
You need a Cloudflare account and an Anthropic API key from https://console.anthropic.com (Settings, then API keys). In the Anthropic Console, also set a monthly spend limit, so a mistake or misuse can't cost more than you choose.

Run these in PowerShell from the `worker` folder:
1. `npm install`
2. `npx wrangler login` (opens the browser to sign in to Cloudflare)
3. `npx wrangler secret put ANTHROPIC_API_KEY` (paste the key when asked; it is stored by Cloudflare, never in this repository)
4. `npx wrangler deploy` (prints the address, like `https://english-notebook-ai.<your-subdomain>.workers.dev`)

Then put that address in `index.html`, at the line `const AI_URL='';`, raise `VERSION` in `sw.js`, and push.

### What the server does
- Accepts requests only from the addresses in `ALLOWED_ORIGINS` in `worker/wrangler.toml`.
- Allows at most 20 requests a minute from one IP address.
- Fixes the model (`MODEL`, default `claude-opus-5-5`) and the response size, so the page cannot change them.
- Uses lower effort for chat turns so replies come faster.

Anyone can still call the server from a script that fakes the allowed origin, so the spend limit in the Anthropic Console is your real cost cap.

## Lesson reminders
The bell button in the header ("مواعيد الدرس") lets the learner pick days and up to 3 times. The app saves a push subscription on the server, and a cron trigger in the Worker runs every 5 minutes and sends a notification at each chosen time, in the learner's own time zone. It works with the app closed.

- On Android, use Chrome. On iPhone, install the app on the Home Screen first (iOS 16.4 or later).
- The subscriptions live in the Workers KV namespace `SUBS` (see `worker/wrangler.toml`). Each record holds only the push address, days, times and time zone.
- Push messages are signed with a VAPID key pair. The public key is in `wrangler.toml` and in `index.html`. The private key is the Worker secret `VAPID_PRIVATE_JWK` (a P-256 JWK, as JSON or base64 JSON). Set it with `npx wrangler secret put VAPID_PRIVATE_JWK`. If you replace the key pair, update the public key in both files; existing subscriptions then stop working and learners must save their times again.

## Not in this version yet
Progress does not sync between devices yet.

## Android app (APK)
`app-android/` builds a stand-alone Android app with Capacitor. All the app's files are inside the APK, so lessons, cards, stories and grammar work with no internet. The AI features still need the internet and the server in `worker/`.

Inside the app, Android's web view has no speech or microphone support and no web push, so `app-android/native.js` replaces them with native plugins:
- word and story audio: `@capacitor-community/text-to-speech` (the phone's own English voice)
- pronunciation and spoken chat: `@capacitor-community/speech-recognition` (the phone's speech recognition)
- lesson reminders: `@capacitor/local-notifications`, scheduled weekly on the phone itself, with no server

The app's origin is `https://localhost`, which is listed in `ALLOWED_ORIGINS` in `worker/wrangler.toml`.

### Build the APK
You need JDK 21 and the Android SDK (platform 37). Then, from `app-android`:
1. `npm install`
2. `npm run sync` (copies `index.html`, the manifest and icons into `www/`, adds `native.js`, and updates the Android project)
3. In `android`, run `gradlew assembleRelease` with the environment variable `EN_KEYSTORE_PROPS` pointing at your `keystore.properties` (keys `storeFile`, `storePassword`, `keyAlias`, `keyPassword`).

The APK is written to `android/app/build/outputs/apk/release/`. Before each new release, raise `versionCode` and `versionName` in `android/app/build.gradle`.

Keep the signing key (`.jks`) and its passwords safe and out of this repository. Android only installs an update over the old app if it is signed with the same key. If the key is lost, users must uninstall the app first, which deletes their progress.

## Install the web version on Android
1. Open the site in Chrome.
2. Tap the ⋮ menu, then "Add to Home screen" or "Install app".

## Publish with GitHub Pages
1. Push this folder to a GitHub repository.
2. In the repository, go to Settings, then Pages.
3. Under "Build and deployment", choose "Deploy from a branch", pick `main` and `/ (root)`, then Save.
4. The site appears at `https://<your-username>.github.io/<repository-name>/` after a minute or two.

## Updating
When you change `index.html`, raise `VERSION` in `sw.js` (for example `v1` to `v2`) so installed copies download the new version.
