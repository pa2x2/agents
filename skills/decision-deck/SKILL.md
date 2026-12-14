---
name: decision-deck
description: Work out the decisions the user has to make (proposed changes, review findings, a choice between designs, approaches or trade-offs, or open questions) and present them as an interactive slide deck, with visuals where they help. Use when the user wants options shown visually (a presentation, mockups, diagrams, a deck) to decide on before anything is implemented.
---

## 1. Work out the decisions

Start from what the user gave you: proposals already discussed, or only a goal or question such as "find UX issues in the app" or "which storage should we use?". For a goal or question, investigate: read the code, find the problems or the possible answers, and decide what you recommend. Present them in the deck, not in chat first.

In the project's `.agents-workspaces/`, read only `deck-kit/` and this deck's workspace. Ask before opening other workspaces.

- One slide per decision: a change to make, a finding to act on, or a question. Small fixes can share a slide as rows, each with its own decision.
- Title a slide with the outcome the user gets, or with the question when it offers alternatives. Word proposals as changes to make, so Keep means "do it" and Drop means "don't".
- Show what is wrong or why a decision is needed (checked against the code), what you recommend, and controls to decide it: radios when one answer applies, checkboxes when options combine, a field for a name or number, a select or slider for a long range. Put the recommended answer first and make it the proposed one.
- Offer only options that can be built: check that the libraries, APIs and platform each one needs support it. The recommended answers must work together and with the app as it is. New UI goes on screens that exist, or the slide shows how the user reaches the new one.
- Order slides so each decision comes before the ones that depend on it. Leave out what you checked and would keep as it is, and leave implementation details to the plan. If one deck would be tiring, build one per area.

## 2. Build the deck

1. Create a workspace with the `create-agent-workspace` skill and put the deck in its `deck/` directory. Without that skill, or for a throwaway deck, use `mktemp -d /tmp/<slug>-deck-XXXX`. Never write the deck into the project tree.
2. Copy [assets/deck.html](assets/deck.html) there as `index.html` and don't edit it: it is the deck's engine. Copy [assets/visuals.css](assets/visuals.css), [assets/visuals.js](assets/visuals.js) and [assets/content.js](assets/content.js) next to it and replace their examples.
3. If `.agents-workspaces/deck-kit/` exists, start from its `visuals.css`, `visuals.js` and assets, and read its `KIT.md`. If the project files it names changed since its commit for screens this deck draws (`git log <commit>..HEAD -- <files>`), update the kit from them first.

### content.js

- `DECK`: `title`, a new `storageKey` per deck, and optionally `kinds`, a badge `label` and `hue` (0–360) per slide `kind`.
- `SLIDES`: `{ id, title, kind?, body, decision? }` in order. `body` is HTML: layout, visuals, controls and scripts. `decision: false` removes the Keep / Change / Drop bar, for an open question or a slide of rows. An `id` starts with a letter, uses letters, digits, `-` and `_`, is unique in the deck and isn't `summary`.

### Answers

- Put `data-answer="key"` on each control of a question and `data-label="the question"` on the first. A key is unique within its slide. Radios with one key are a single choice, checkboxes a set, and `select` (also `multiple`), `input` and `textarea` are values. Mark the proposed answer in the markup with `checked`, `selected` or `value`.
- `data-option="Label"` sets an option's text in the export. Without it, the export uses the label's text (without a `dk-option` hint) or the option's text.
- A custom widget, such as drag-to-rank, sets an `<input type="hidden" data-answer="key" data-label="...">` and dispatches a bubbling `input` event. Body scripts run after the saved answers are back; `document.currentScript.closest(".dk-slide")` finds the slide.
- `data-decision="id" data-label="..."` gives any element its own bar and note, for rows. Answers inside it belong to it. Its id is unique in the deck.
- `data-when="key=value&key2=value2"` shows an element only while the answers match (for a set: while that box is checked). `slideId.key` reads another slide's answer, for a slide that depends on an earlier one. Hidden answers are left out of the export. `shot()`'s last argument does the same for a whole visual.

### Layout and helpers

- `<div class="dk-split"><div class="dk-text">…</div><div class="dk-stage"><div class="dk-shots">…</div></div></div>` puts text on the left and visuals on the right, scaled to fit up to 140%. It's the default for a proposal, not a requirement. Don't cap a visual with `overflow: hidden`: the fit can't see what it hides.
- Classes for body markup: `dk-q` (question), `dk-option` (an option row: `<span>` text, `<i>` hint), `dk-hint`, `dk-pick` (a pill; `aria-pressed="true"` marks it on) and `dk-item` (a card). The `dk-` prefix is the deck's, so visuals don't use it.
- `shot(kind, caption, html, when)`: `"now"` for the current state (skip it when there is none), `"new"` for the proposal. `when` is an answer object such as `{ layout: "grid" }`.
- `hl(tag, html, cls, style)`: a dashed outline and a short tag, such as "new", around a changed part. `inline` is for a label in a row or a cell. `abs` is for an overlay: its position goes in `style`, and the inner element gets `position: static`. The tag sits above the outline's top-right corner, so leave room or an ancestor with `overflow: hidden` clips it.

### Visuals

- A mockup of the app looks like the app: its colours, fonts and components, its real labels, and its own assets (icon fonts, with code points from the font's glyph map; SVGs; images) copied next to `index.html`. Use realistic content. Draw the default theme, and another only where the change looks different in it.
- "Now" shots can be real screenshots at the mockups' scale: CSS width is pixel width ÷ screen density (on Android, `adb shell wm density` ÷ 160). Capture only states you can reach without changing the user's data.
- The browser may lack the app's platform font and fall back silently. Copy the font file next to `index.html` (from the project, its dependencies, or a device: `adb pull /system/fonts/Roboto-Regular.ttf`), load it with `@font-face`, and end every font stack with a generic family.
- Diagrams, code and tables are HTML and CSS; wrap long code lines. Keep to about three visuals side by side: show several states as a grid in one visual, or split the slide.
- `visuals.css` holds the app's look and `visuals.js` helpers for repeated parts, such as a phone frame or a list row. The deck is dark, so give each mockup its own background and text colour. Diagrams may use `--page-card`, `--page-text` and `--page-muted`.

## 3. Check it renders

1. Pick a free port (`ss -ltn`) and run `python3 -m http.server <port> --bind 127.0.0.1` in the background from the deck directory.
2. Run `node <this skill's directory>/scripts/render.mjs <deck URL> <out dir>`. It needs Node 22+ and a Chromium-family browser (`DECK_BROWSER` if it isn't found). It screenshots every slide as proposed, then each option of every radio group, select and checkbox set, and prints each shot's scale, visuals that clip with `overflow: hidden`, and script or loading errors. Read the screenshots and fix misaligned, cramped, truncated or clipped visuals; below about 70% scale is too crowded. Run it again after each round of fixes. To test specific answers, pass steps as a third argument, as described at the top of the script.
3. Use the script even with a browser preview, which is too blurry for small text. Only if the script can't run, step through the slides in the preview with `location.hash = "#N"`, change each answer once, and wait for `document.fonts.ready`.
4. Open the deck in the user's preview, if you have one, without resizing it. Click through once: arrows move slides, a decision colours its dot, the summary lists the answers. Then run `localStorage.removeItem(DECK.storageKey)` and load the page again, but not with `location.reload()` in a scripted evaluate.

If you couldn't render the deck, say so when you hand it over.

## 4. Hand it over

Give the URL and open it in the user's preview if you can. Keep the message to about five lines and don't list or summarise the slides. Say:

- How many slides there are.
- Anything to know before reviewing that the slides don't show, such as drawn mockups, made-up data, or a bug you reproduced. Skip it if there's nothing.
- In one line: ← and → move slides, Keep / Change / Drop decides a slide, its controls and notes answer it, and the last slide exports the answers to paste back.
- Where the deck lives, that nothing in the project has changed, and that the server is still running.

Keep the server running until the user is done. While they review, fill in the workspace documents: the request, what you found, and where the deck is. If the deck drew the app, save its look to `.agents-workspaces/deck-kit/` for the next deck: `visuals.css`, `visuals.js` and the assets they use, only what draws the app. Its `KIT.md` says what each helper draws, the project files and commit the look came from, where fonts and icons came from, and how you took screenshots.

## 5. Act on the decisions

The export has one block per slide: `N. Title: KEEP | CHANGE | DROP | UNDECIDED` (the title alone for a slide without a bar), its answers as `label: value`, a `Note:`, and each row as `- label: DECISION` with its own answers and note. An answer that differs from the proposal ends with `(proposed: …)`. Keep, Change and slides without a bar list every answer, Undecided only the changed ones, and Drop none. A final `Anything else:` block is the user's feedback on the deck as a whole.

- **KEEP**: accepted as shown, with the answers given.
- **CHANGE**: accepted with the changes in the note. Ask if the note is missing or unclear.
- **DROP**: rejected. Don't implement it or propose it again. A note may say what to do instead; that is the decision.
- **UNDECIDED**: still open. Ask about it.

When notes or `Anything else` ask for another look or other options, answer with a deck, not with options in chat. Add to the same deck, keeping existing ids so earlier answers stay, or build a follow-up next to it: copy `index.html` to `round2.html`, point it at `round2.js` with only the reopened and new slides and a new `storageKey`, and reuse `visuals.css`, `visuals.js` and the assets. Check it renders and hand it over as above.
