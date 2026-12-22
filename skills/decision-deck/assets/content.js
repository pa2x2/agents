// The deck content: DECK (title, storage key, badge kinds) and SLIDES, one per decision in the order to
// decide them, each with at least one question. shot() and hl() come from index.html, and the helpers in visuals.js are available too.
// independent names the earlier answers that change nothing on a slide, and why; a slide follows all the others.
// The markup a body uses for answers is described in SKILL.md.
const DECK = {
  title: "Project — decisions",
  // Answers persist in localStorage under this key. Use a new key per deck.
  storageKey: "project-decisions-example",
  // Hue (0-360) per kind, used for the badge colour.
  kinds: { fix: { label: "Fix", hue: 3 }, change: { label: "Change", hue: 215 } },
};

// The details chosen on the "row" slide. Every slide that draws the row uses this, so each follows that answer.
const rowDetails = (draw = (html) => html) => [["status", "In progress"], ["owner", "Ada"], ["updated", "2 hours ago"]]
  .map(([value, text]) => `<div class="v-row" data-when="row.cols=${value}">${draw(text)}</div>`).join("");

const SLIDES = [
{
  id: "save", kind: "fix", title: "Example: the save button says what it does",
  body: `<div class="dk-split">
    <div class="dk-text">
      <h3>Problem</h3><ul><li>The button reads <b>Submit</b> on a screen that only saves a draft.</li></ul>
      <h3>Proposal</h3><ul><li>Rename it to <b>Save draft</b>.</li><li>Confirm the save the way chosen below.</li></ul>
      <div class="dk-refs">src/screens/Editor.tsx</div>
      <div class="dk-q">How should a save be confirmed?</div>
      <label class="dk-option"><input type="radio" data-answer="confirm" data-label="How should a save be confirmed?" data-option="Inline Saved label" value="inline" checked><span>Inline “Saved” label<i>Quiet, next to the button.</i></span></label>
      <label class="dk-option"><input type="radio" data-answer="confirm" data-option="Toast" value="toast"><span>Toast<i>More visible, covers content briefly.</i></span></label>
    </div>
    <div class="dk-stage"><div class="dk-shots">
      ${shot("now", "Current editor", `<div class="v-card"><div class="v-row">Title</div><div class="v-row"><span class="v-muted">Body…</span></div><div style="padding:16px"><span class="v-btn">Submit</span></div></div>`)}
      ${shot("new", "Inline confirmation", `<div class="v-card"><div class="v-row">Title</div><div class="v-row"><span class="v-muted">Body…</span></div><div style="padding:16px;display:flex;align-items:center;gap:12px">${hl("renamed", `<span class="v-btn">Save draft</span>`, "", "border-radius:6px")}${hl("new", `<span class="v-muted">Saved</span>`, "inline", "border-radius:4px")}</div></div>`, { confirm: "inline" })}
      ${shot("new", "Toast confirmation", `<div class="v-card"><div class="v-row">Title</div><div class="v-row"><span class="v-muted">Body…</span></div><div style="padding:16px 16px 72px">${hl("renamed", `<span class="v-btn">Save draft</span>`, "inline", "border-radius:6px")}</div>${hl("new", `<div class="v-toast">Draft saved</div>`, "abs", "left:16px;right:16px;bottom:14px;border-radius:8px")}</div>`, { confirm: "toast" })}
    </div></div>
  </div>`,
},
{
  id: "retry", kind: "change", title: "Example: retries move out of the request handler",
  independent: { save: "The request path is the same however the editor confirms a save." },
  body: `<div class="dk-split">
    <div class="dk-text">
      <h3>Problem</h3><ul><li>While the upstream API is slow, the handler retries it and keeps the client's request open.</li></ul>
      <h3>Proposal</h3><ul><li>Queue the call and retry it in a background worker.</li><li>The handler answers 202 right away.</li></ul>
      <div class="dk-refs">src/api/handler.ts · src/jobs/</div>
      <div class="dk-q">Move the retries to a worker?</div>
      <label class="dk-option"><input type="radio" data-answer="do" data-label="Move the retries to a worker?" value="yes" checked><span>Yes</span></label>
      <label class="dk-option"><input type="radio" data-answer="do" value="no"><span>No, leave as is</span></label>
    </div>
    <div class="dk-stage"><div class="dk-shots">
      ${shot("now", "Request path", `<div class="v-flow"><div class="v-box">Client</div>→<div class="v-box">Handler<br><span class="v-muted">retries ×3</span></div>→<div class="v-box">Upstream API</div></div>`)}
      ${shot("new", "Request path", `<div class="v-flow"><div class="v-box">Client</div>→<div class="v-box">Handler</div>→${hl("new", `<div class="v-box">Queue</div>`, "", "border-radius:10px")}→${hl("new", `<div class="v-box">Worker<br><span class="v-muted">retries ×3</span></div>`, "", "border-radius:10px")}→<div class="v-box">Upstream API</div></div>`)}
    </div></div>
  </div>`,
},
{
  id: "row", kind: "change", title: "Example: the row shows the details you keep",
  independent: { "*": "The list has no save button and makes no upstream calls." },
  body: `<div class="dk-split">
    <div class="dk-text">
      <div class="dk-q">Which details should the row show?</div>
      <label class="dk-option"><input type="checkbox" data-answer="cols" data-label="Which details should the row show?" data-option="Status" value="status" checked><span>Status<i>What people scan for.</i></span></label>
      <label class="dk-option"><input type="checkbox" data-answer="cols" data-option="Owner" value="owner" checked><span>Owner<i>Often empty on old rows.</i></span></label>
      <label class="dk-option"><input type="checkbox" data-answer="cols" data-option="Updated" value="updated"><span>Updated<i>Noisier, useful when the list is long.</i></span></label>
      <div class="dk-q">Row action label</div>
      <input type="text" data-answer="action" data-label="Row action label" value="Open">
      <div class="dk-hint">A verb, short enough to sit on the row.</div>
      <div class="dk-q">Row density</div>
      <div><button type="button" class="dk-pick" data-v="compact">Compact<b class="dk-rec">Recommended</b></button> <button type="button" class="dk-pick" data-v="comfortable">Comfortable</button></div>
      <input type="hidden" data-answer="density" data-label="Row density" value="compact">
      <script>
        (() => {
          const root = document.currentScript.closest(".dk-slide");
          const input = root.querySelector('input[data-answer="density"]');
          const buttons = root.querySelectorAll("[data-v]");
          const show = () => buttons.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === input.value)));
          buttons.forEach((b) => b.addEventListener("click", () => {
            input.value = b.dataset.v;
            input.dispatchEvent(new Event("input", { bubbles: true }));
            show();
          }));
          show();
        })();
      </script>
    </div>
    <div class="dk-stage"><div class="dk-shots">
      ${shot("now", "Current row", `<div class="v-card"><div class="v-row">Title</div></div>`)}
      ${shot("new", "Details you keep, on the row", `<div class="v-card"><div class="v-row">Title</div>
        ${rowDetails((text) => hl("new", text, "inline", "border-radius:4px"))}
        <div style="padding:16px"><span class="v-btn">Open</span></div></div>`)}
    </div></div>
  </div>`,
},
{
  id: "phone", kind: "change", title: "Example: the row's action on a phone",
  independent: { save: "The list has no save button.", retry: "The list makes no upstream calls." },
  body: `<div class="dk-split">
    <div class="dk-text">
      <div class="dk-q">Where does the action go on a phone?</div>
      <label class="dk-option"><input type="radio" data-answer="action" data-label="Where does the action go on a phone?" value="tap" checked><span>Pressing the row opens it<i>No button, so the row is shorter.</i></span></label>
      <label class="dk-option"><input type="radio" data-answer="action" value="button"><span>A button on the row</span></label>
    </div>
    <div class="dk-stage"><div class="dk-shots">
      ${shot("new", "Phone", `<div class="v-card" style="width:260px"><div class="v-row">Title</div>${rowDetails()}<div style="padding:16px" data-when="action=button">${hl("new", `<span class="v-btn">Open</span>`, "inline", "border-radius:6px")}</div></div>`)}
    </div></div>
  </div>`,
},
{
  id: "small", title: "Small fixes",
  independent: { "*": "Neither fix touches the screens above." },
  body: `<div class="dk-q">Which fixes should I make?</div>
    <label class="dk-option"><input type="checkbox" data-answer="fixes" data-label="Which fixes should I make?" data-option="Fix the typo in the empty state" value="typo" checked><span>Fix the typo in the empty state<i>“Nothign” → “Nothing” (src/screens/List.tsx)</i></span></label>
    <label class="dk-option"><input type="checkbox" data-answer="fixes" data-option="Show the unsaved-changes warning on close" value="close-warning" checked><span>Show the unsaved-changes warning on close<i>It's only shown on back navigation today. (src/screens/Editor.tsx)</i></span></label>`,
},
];
