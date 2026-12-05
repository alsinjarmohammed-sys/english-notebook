# دفتر الإنجليزية

An English-learning app with an Arabic interface, covering A1 to C2. It runs as an installable web app (PWA) and works offline.

## What works in this version
- Learning path: 18 units, each with words, grammar, a story, listening, speaking and writing steps, and a unit test.
- Flashcards with spaced repetition, quizzes, word spelling and sentence dictation.
- 18 grammar lessons and 12 graded stories with tap-to-translate for key words.
- Pronunciation practice with the microphone (Chrome or Edge, including Chrome on Android).
- Progress is saved on the device.

## Not in this version yet
The AI features need a small server that holds an Anthropic API key:
- the conversation partner and the spoken level test
- writing correction
- generated listening dialogues
- translating words that are not in a story's glossary

Progress also does not sync between devices yet.

## Install on Android
1. Open the site in Chrome.
2. Tap the ⋮ menu, then "Add to Home screen" or "Install app".

## Publish with GitHub Pages
1. Push this folder to a GitHub repository.
2. In the repository, go to Settings, then Pages.
3. Under "Build and deployment", choose "Deploy from a branch", pick `main` and `/ (root)`, then Save.
4. The site appears at `https://<your-username>.github.io/<repository-name>/` after a minute or two.

## Updating
When you change `index.html`, raise `VERSION` in `sw.js` (for example `v1` to `v2`) so installed copies download the new version.
