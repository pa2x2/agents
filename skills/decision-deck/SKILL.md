---
name: decision-deck
description: Work out the decisions the user has to make (proposed changes, review findings, a choice between designs, approaches or trade-offs, or open questions) and present them as an interactive slide deck, with visuals where they help. Use when the user wants options shown visually (a presentation, mockups, diagrams, a deck) to decide on before anything is implemented.
---

## 1. Work out the decisions

Start from what the user gave you: proposals already discussed, or only a goal or question such as "find UX issues in the app" or "which storage should we use?". For a goal or question, investigate: read the code, find the problems or the possible answers, and decide what you recommend. Present them in the deck, not in chat first.

In the project's `.agents-workspaces/`, read only `deck-kit/` and this deck's workspace. Ask before opening other workspaces.

- One slide per decision: a change to make, a finding to act on, or a question. Small fixes can share a slide as one checkbox set, "Which fixes should I make?", with a box per fix.
- Title a slide with the outcome the user gets, or with the question when it offers alternatives.
- Show what is wrong or why a decision is needed (checked against the code), what you recommend, and questions that decide it. The answers are the decision, so every slide has at least one question, and not doing it is one of the options. A proposal without alternatives asks "Do this?" with *Yes* and *No, leave as is*.
- Use radios only when the options exclude each other, and checkboxes when any of them could be combined. Use a field for a name or number, and a select or slider for a long range. Put the recommended answer first and mark it in the markup.
- Offer only options that can be built: check that the libraries, APIs and platform each one needs support it. The recommended answers must work together and with the app as it is. New UI goes on screens that exist, or the slide shows how the user reaches the new one.
- Order slides so each decision comes before the ones that depend on it. Every slide shows the result of all the answers before it, in its text, visuals and options, and hides questions that no longer apply. If none of its questions apply, it says why. Never draw a slide for the recommendation alone, or say, on it or at handover, that it assumes an earlier pick.
- When an option would mean drawing most of the later slides again from scratch, such as a different page structure, ask that question in a short first deck. Build the rest as a follow-up (see step 5) once it's answered.
- Leave out what you checked and would keep as it is, and leave implementation details to the plan. If one deck would be tiring, build one per area.

## 2. Build the deck

1. Create a workspace with the `create-agent-workspace` skill and put the deck in its `deck/` directory. Without that skill, or for a throwaway deck, use `mktemp -d /tmp/<slug>-deck-XXXX`. Never write the deck into the project tree.
2. Copy [assets/deck.html](assets/deck.html) there as `index.html` and don't edit it: it is the deck's engine. Copy [assets/visuals.css](assets/visuals.css), [assets/visuals.js](assets/visuals.js) and [assets/content.js](assets/content.js) next to it and replace their examples.
3. If `.agents-workspaces/deck-kit/` exists, start from its `visuals.css`, `visuals.js` and assets, and read its `KIT.md`. If the project files it names changed since its commit for screens this deck draws (`git log <commit>..HEAD -- <files>`), update the kit from them first.

### content.js

- `DECK`: `title`, a new `storageKey` per deck, and optionally `kinds`, a badge `label` and `hue` (0–360) per slide `kind`.
- `SLIDES`: `{ id, title, kind?, independent?, body }` in order. `body` is HTML: layout, visuals, controls and scripts. Every slide gets a note box. An `id` starts with a letter, uses letters, digits, `-` and `_`, is unique in the deck and isn't `summary`.
- `independent`: the earlier answers that change nothing on this slide, each with the reason: `{ "page.shape": "The API is the same for every layout." }`. A key is `slideId`, `slideId.key`, `slideId.key=option`, or `*` for every earlier slide. Use it only when the slide would be right whatever the answer is, not to skip drawing it.

### Answers

- Put `data-answer="key"` on each control of a question and `data-label="the question"` on the first. A key is unique within its slide. Radios with one key are a single choice, checkboxes a set, and `select` (also `multiple`), `input` and `textarea` are values. Mark the recommended answer in the markup with `checked`, `selected` or `value`.
- The deck starts every question unanswered: it tags the recommended options, shows a field's recommended value as its placeholder, and adds an *Other* row with a text field to each radio group and checkbox set, and a *+ Comment* link after each question's last control and the `dk-hint`s right after it. A set with several recommended boxes, or a field with a recommended value, also gets a *Use recommended* link there. Until the user answers, `data-when` and the visuals follow the recommendation. Clicking the chosen radio again clears the answer. Don't add your own Other option, and don't give options the value `dk-other`.
- `data-option="Label"` sets an option's text in the export. Without it, the export uses the label's text (without a `dk-option` hint) or the option's text.
- A custom widget, such as drag-to-rank, sets an `<input type="hidden" data-answer="key" data-label="..." value="recommended">` placed after the widget, where its comment goes, and dispatches a bubbling `input` event. The deck empties the input until the user answers, so the widget shows no choice until then and tags its recommended choice itself with `<b class="dk-rec">Recommended</b>`. Body scripts run after the saved answers are back; `document.currentScript.closest(".dk-slide")` finds the slide.
- `data-when="key=value&key2=value2"` shows an element only while the answers match (for a set: while that box is checked). `slideId.key` reads another slide's answer, which is how a slide follows the earlier ones. Draw each screen with one helper whose parts carry these conditions, and use it on every slide that shows the screen. Hidden answers are left out of the export. `shot()`'s last argument does the same for a whole visual.
- Nothing can draw an *Other* answer. When a slide's `data-when` follows a single choice answered with *Other*, the deck hides the slide's content and asks the user to send their answers first; for a set, it says the visuals leave that answer out. A script that draws from answers itself has to say this too.

### Layout and helpers

- `<div class="dk-split"><div class="dk-text">…</div><div class="dk-stage"><div class="dk-shots">…</div></div></div>` puts the title, text and note in a column on the left and the visuals on the right, at the window's full height and scaled to fit up to 140%. It has to be the only element in the body. It's the default for a proposal, not a requirement: any other body is one column up to 1100px wide. Don't cap a visual with `overflow: hidden`: the fit can't see what it hides.
- Classes for body markup: `dk-q` (question), `dk-option` (an option row: `<span>` text, `<i>` hint), `dk-hint`, `dk-pick` (a pill; `aria-pressed="true"` marks it on), `dk-rec` (the Recommended tag) and `dk-item` (a card). The `dk-` prefix is the deck's, so visuals don't use it.
- `shot(kind, caption, html, when)`: `"now"` for the current state (skip it when there is none), `"new"` for the proposal. The caption keeps its size when the visual is scaled, and wraps to its width. `when` is an answer object such as `{ layout: "grid" }`.
- `hl(tag, html, cls, style)`: a dashed outline and a short tag, such as "new", around a changed part. `inline` is for a label in a row or a cell. `abs` is for an overlay: its position goes in `style`, and the inner element gets `position: static`. The tag sits above the outline's top-right corner, so leave room or an ancestor with `overflow: hidden` clips it.

### Visuals

- A mockup of the app looks like the app: its colours, fonts and components, its real labels, and its own assets (icon fonts, with code points from the font's glyph map; SVGs; images) copied next to `index.html`. Use realistic content. Draw the default theme, and another only where the change looks different in it.
- "Now" shots can be real screenshots at the mockups' scale: CSS width is pixel width ÷ screen density (on Android, `adb shell wm density` ÷ 160). Capture only states you can reach without changing the user's data.
- The browser may lack the app's platform font and fall back silently. Copy the font file next to `index.html` (from the project, its dependencies, or a device: `adb pull /system/fonts/Roboto-Regular.ttf`), load it with `@font-face`, and end every font stack with a generic family.
- Diagrams, code and tables are HTML and CSS; wrap long code lines. Keep to about three visuals side by side: show several states as a grid in one visual, or split the slide.
- `visuals.css` holds the app's look and `visuals.js` helpers for repeated parts, such as a phone frame or a list row. The deck is dark, so give each mockup its own background and text colour. Diagrams may use `--page-card`, `--page-text` and `--page-muted`.

## 3. Check it renders

1. Pick a free port (`ss -ltn`) and run `python3 <this skill's directory>/scripts/serve.py <deck dir> <port>` in the background. Don't serve a deck with `python3 -m http.server`: a browser that opened it before can keep showing the old version after an update.
2. Run `node <this skill's directory>/scripts/render.mjs <deck URL> <out dir>`. It needs Node 22+ and a Chromium-family browser (`DECK_BROWSER` if it isn't found). It screenshots every slide unanswered, which shows the recommendation, then each option of every radio group, select and checkbox set, then later slides after each earlier answer that changes them, and prints each shot's scale, visuals that clip with `overflow: hidden`, and script or loading errors. Read the screenshots and fix misaligned, cramped, truncated or clipped visuals; below about 70% scale is too crowded. Run it again after each round of fixes, and once with `DECK_SIZE=390x844` for phones: there a slide scrolls as one column and the visuals stack under the text, shrunk only to fit its width, so a lower scale is expected.
   It fails with `LATER SLIDES THAT IGNORE AN ANSWER` when a slide looks the same whatever an earlier answer is. Make the slide follow the answer, or add it to `independent` if it really changes nothing there. The check only sees that a slide changed, so look at the `-after-` screenshots to see that it changed correctly, and at slides it lists as changing only their text. It tries one answer at a time: test the combinations that affect the same visual yourself. To test specific answers, pass steps as a third argument, as described at the top of the script.
3. Use the script even with a browser preview, which is too blurry for small text. Only if the script can't run, step through the slides in the preview with `location.hash = "#N"`, change each answer once, and wait for `document.fonts.ready`.
4. Open the deck in the user's preview, if you have one, without resizing it. Click through once: arrows move slides, answering a slide's questions lights its number in the bar, the summary lists the answers. Opening the summary also copies the answers, which replaces what the user has on the clipboard, so open it there only if the user knows, and otherwise check it with the script. Then run `localStorage.removeItem(DECK.storageKey)` and load the page again, but not with `location.reload()` in a scripted evaluate.

If you couldn't render the deck, say so when you hand it over.

## 4. Hand it over

Give the URL and open it in the user's preview if you can. Keep the message to about five lines and don't list or summarise the slides. Say:

- How many slides there are.
- Anything to know before reviewing that the slides don't show, such as drawn mockups, made-up data, or a bug you reproduced. Skip it if there's nothing.
- In one line: ← and → (or a swipe on a phone) move slides, picking an option answers a question (Recommended marks my pick, Use recommended takes all my picks for a question, Other takes your own, clicking a chosen radio again clears it), + Comment adds to one question and notes to the slide, and opening the last slide copies the answers to paste back.
- Where the deck lives, that nothing in the project has changed, and that the server is still running.

Keep the server running until the user is done. While they review, fill in the workspace documents: the request, what you found, and where the deck is. If the deck drew the app, save its look to `.agents-workspaces/deck-kit/` for the next deck: `visuals.css`, `visuals.js` and the assets they use, only what draws the app. Its `KIT.md` says what each helper draws, the project files and commit the look came from, where fonts and icons came from, and how you took screenshots.

## 5. Act on the decisions

The export has one block per slide: `N. Title`, its questions as `label: answer`, each followed by its `Comment:`, and a `Note:`. An answer that differs from the recommendation ends with `(recommended: …)`. A final `Anything else:` block is the user's feedback on the deck as a whole.

- **An answer** is the decision: build what it says. An answer that rejects the change, such as *No, leave as is*, means don't implement it or propose it again.
- **`Other: …`** is the user's own answer. Ask if it's unclear or can't be built.
- **`UNDECIDED`**: still open. Ask about it.
- **`NOT DRAWN YET`**: the slide follows an *Other* answer, so the user couldn't answer it. Once that answer is clear, redraw the slide for it in a follow-up deck.
- **A comment** adds to or overrides the answer to its question, and **a note** the answers on its slide. Ask if it's unclear.

When comments, notes or `Anything else` ask for another look or other options, answer with a deck, not with options in chat. Add to the same deck, keeping existing ids so earlier answers stay, or build a follow-up next to it: copy `index.html` to `round2.html`, point it at `round2.js` with only the reopened and new slides and a new `storageKey`, and reuse `visuals.css`, `visuals.js` and the assets. Check it renders and hand it over as above.
