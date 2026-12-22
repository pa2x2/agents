// Screenshots a deck at full resolution in a headless Chromium-family browser.
//
//   node render.mjs <deck URL> <out dir> [steps JSON]
//
// Without steps it shoots every slide unanswered (the visuals show the recommendation), then each option of
// every radio group, each value of every select and each box of every checkbox group on its own, with the
// slide's other questions unanswered, so each shot shows one change. Text, number and range fields are only
// shown unanswered. Then it checks that later slides follow earlier answers: for each option that isn't
// recommended (for a set, each box switched from its recommended state), every later slide has to look
// different, or name that question in its `independent`. It lists the slides that don't, exits with 1, and
// shoots each different look of the ones that do. It changes one answer at a time and can't check text, number,
// range and hidden fields, so test those and combinations with steps. With steps, the check is skipped.
// A step is { name, hash?, eval? }: go to slide number <hash>, optionally run JS (its
// result is printed), and save <out dir>/<name>.png. For each shot it prints the scale the deck fitted the
// visuals to and any visual that clips its content with overflow hidden; then it prints any page errors and
// exits with 1 if there were some.
//
// Controls, for steps that test them (<key> is an answer's key, <value> an option's value):
//   answer:        __dkPick(<slide index from 0>, "<key>", "<value>")   (clicks a radio or box, sets a select)
//   reset:         __dkReset()                                        (every question back to unanswered)
//   combination:   __dkAnswer([[<slide index from 0>, "<key>", <value, or a list for a set>], ...])
//                  (resets, then gives these answers)
//   slide's dot:   document.querySelector('.dk-dots [data-go="N"]').className  (dk-done, dk-partial)
//   export text:   document.getElementById("exportText").value                 (filled on the last slide)
// e.g. '[{"name":"toast","hash":1,"eval":"__dkPick(0, \"confirm\", \"toast\")"}]'
//
// Needs Node 22+ (global fetch and WebSocket). Looks for chromium, chrome, brave or edge; set
// DECK_BROWSER to the browser's executable if it isn't found. DECK_SIZE sets the viewport
// (default 1600x1000), DECK_SCALE the pixel ratio (default 1; 2 for sharp crops).
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, outDir, stepsJson] = process.argv.slice(2);
if (!url || !outDir) {
  console.error("usage: node render.mjs <deck URL> <out dir> [steps JSON]");
  process.exit(2);
}
// Output piped into head or similar may close early; keep going so the browser still gets cleaned up.
process.stdout.on("error", () => {});
const [width, height] = (process.env.DECK_SIZE ?? "1600x1000").split("x").map(Number);
const scale = Number(process.env.DECK_SCALE ?? 1);

const onPath = (name) => {
  try { execFileSync("which", [name], { stdio: "ignore" }); return true; } catch { return false; }
};
const browserBin = [
  process.env.DECK_BROWSER, "chromium", "chromium-browser", "google-chrome", "google-chrome-stable", "brave", "brave-browser",
  "microsoft-edge", "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
].filter(Boolean).find((b) => (b.includes("/") ? existsSync(b) : onPath(b)));
if (!browserBin) {
  console.error("No Chromium-family browser found. Set DECK_BROWSER to its executable.");
  process.exit(2);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const profile = mkdtempSync(join(tmpdir(), "deck-render-"));
// Port 0 lets the browser pick a free port; it writes the port to DevToolsActivePort in the profile.
// Detached, so the browser gets its own process group: some launchers are wrapper scripts whose
// browser process outlives them, and the whole group has to stop before the profile can go.
const browser = spawn(browserBin, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
  "--no-default-browser-check", "--hide-scrollbars", "about:blank"], { stdio: "ignore", detached: true });
const groupAlive = () => { try { process.kill(-browser.pid, 0); return true; } catch { return false; } };
const cleanup = async () => {
  try { process.kill(-browser.pid, "SIGTERM"); } catch {}
  for (let i = 0; i < 50 && groupAlive(); i++) await sleep(100);
  if (groupAlive()) try { process.kill(-browser.pid, "SIGKILL"); } catch {}
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
};

let target;
for (let i = 0; i < 75 && !target; i++) {
  await sleep(200);
  const portFile = join(profile, "DevToolsActivePort");
  if (!existsSync(portFile)) continue;
  const port = readFileSync(portFile, "utf8").split("\n")[0];
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page"); } catch {}
}
if (!target) {
  await cleanup();
  console.error(`${browserBin} didn't start a debugging session within 15s. Set DECK_BROWSER to another browser.`);
  process.exit(2);
}

const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((resolve) => (ws.onopen = resolve));
let id = 0;
const pending = new Map();
const errors = [];
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id) pending.get(msg.id)?.(msg);
  else if (msg.method === "Runtime.exceptionThrown") {
    const d = msg.params.exceptionDetails;
    errors.push(`${d.exception?.description ?? d.text} (line ${d.lineNumber + 1})`);
  } else if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
    errors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
  } else if (msg.method === "Log.entryAdded" && msg.params.entry.level === "error") {
    errors.push(`${msg.params.entry.text}${msg.params.entry.url ? ` ${msg.params.entry.url}` : ""}`);
  }
};
const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({ id, method, params })); });
const evaluate = async (expression) => {
  const res = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  return res.result?.exceptionDetails ? `error: ${res.result.exceptionDetails.exception?.description}` : res.result?.result?.value;
};

await send("Runtime.enable");
await send("Log.enable");
await send("Page.enable");
await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
await send("Page.navigate", { url });
for (let i = 0; i < 50 && (await evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
await evaluate("document.fonts.ready.then(() => true)");

// Installs __dkReset, __dkPick and __dkAnswer for steps, and describes each slide's choices for the default steps.
// __dkReset uses the deck's own clearAnswer, the same path as clicking a chosen radio again.
const described = await evaluate(`(() => {
  const roots = () => [...document.querySelectorAll(".dk-slide[data-key]")].filter((root) => root.dataset.key !== "summary");
  const groupOf = (root, key) => [...root.querySelectorAll("[data-answer]")].filter((el) => el.dataset.answer === key);
  const keysOf = (root) => [...new Set([...root.querySelectorAll("[data-answer]")].map((el) => el.dataset.answer))];
  window.__dkReset = () => { for (const root of roots()) for (const key of keysOf(root)) clearAnswer(root, key); };
  window.__dkAnswer = (answers) => {
    __dkReset();
    for (const [i, key, value] of answers) {
      const group = groupOf(roots()[i], key);
      applyValue(group, value);
      group[0].dispatchEvent(new Event("change", { bubbles: true }));
    }
  };
  window.__dkPick = (i, key, value) => {
    const group = groupOf(roots()[i], key);
    if (group[0].tagName === "SELECT") {
      const select = group[0];
      if (select.multiple) [...select.options].forEach((o) => (o.selected = o.value === value));
      else select.value = value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    } else group.find((el) => el.value === value).click();
  };
  return roots().map((root, i) => {
    const groups = keysOf(root).map((key) => {
      const group = groupOf(root, key);
      if (group[0].tagName === "SELECT") return { key, values: [...group[0].options].filter((o) => !o.hasAttribute("data-dk-blank")).map((o) => o.value) };
      if (group[0].type === "radio" || group[0].type === "checkbox") return { key, values: group.map((el) => el.value).filter((v) => v !== "dk-other") };
      return { key, values: [] };
    }).filter((g) => g.values.length);
    return { i, slide: root.dataset.key, groups };
  });
})()`);
if (!Array.isArray(described)) {
  await cleanup();
  console.error(`The deck didn't render: ${described}`);
  process.exit(2);
}

const steps = stepsJson ? JSON.parse(stepsJson) : described.flatMap(({ i, slide, groups }) => {
  const base = String(i + 1).padStart(2, "0") + "-" + slide;
  const hash = i + 1;
  return [
    { name: base, hash, eval: "__dkReset()" },
    ...groups.flatMap((g) => g.values.map((value) => ({
      name: `${base}-${g.key}-${value}`, hash,
      eval: `__dkReset(); __dkPick(${i}, ${JSON.stringify(g.key)}, ${JSON.stringify(value)})`,
    }))),
  ];
});

// Tries every option that isn't recommended and compares what each later slide shows, using the deck's own
// functions and constants. A question that only some answer brings up is tried on top of that answer.
const FOLLOW = `(() => {
  const roots = SLIDES.map((s) => slideEl(s.id));
  const questions = roots.flatMap((root, i) => keysOf(root).map((key) => {
    const group = groupOf(root, key);
    const rec = recommended[SLIDES[i].id][key];
    const options = (optionsOf(group) ?? []).filter((v) => v !== OTHER);
    const tries = isMulti(group) ? options.map((v) => ({ option: v, value: rec.includes(v) ? rec.filter((x) => x !== v) : [...rec, v] }))
      : options.filter((v) => v !== rec).map((v) => ({ option: v, value: v }));
    return { i, key, group, tries };
  }));
  // What a slide shows, without the attributes that only record how it got there.
  const lookOf = (root) => {
    const copy = root.cloneNode(true);
    copy.querySelectorAll(".dk-off, .dk-foot, script").forEach((el) => el.remove());
    copy.querySelectorAll(".dk-shots").forEach((el) => ["zoom", "--dk-caption"].forEach((name) => el.style.removeProperty(name)));
    for (const el of copy.querySelectorAll("*")) {
      el.removeAttribute("data-when");
      for (const name of ["class", "style"]) if (!el.getAttribute(name)) el.removeAttribute(name);
    }
    // Without spaces: two parts drawn the same sit between different ones.
    const html = (el) => el.innerHTML.replace(/\\s+/g, "");
    return { all: html(copy), visuals: [...copy.querySelectorAll(".dk-stage")].map(html).join("") };
  };
  const seen = new Set();
  const shot = new Set();
  const results = [];
  const queue = [[]];
  while (queue.length) {
    const base = queue.shift();
    __dkAnswer(base);
    const before = roots.map(lookOf);
    const open = questions.filter((q) => !seen.has(q) && !hidden(q.group));
    open.forEach((q) => seen.add(q));
    for (const q of open) for (const { option, value } of q.tries) {
      const answers = [...base, [q.i, q.key, value]];
      __dkAnswer(answers);
      if (questions.some((other) => !seen.has(other) && !hidden(other.group))) queue.push(answers);
      const id = SLIDES[q.i].id;
      for (let j = q.i + 1; j < roots.length; j++) {
        const now = lookOf(roots[j]);
        const same = now.all === before[j].all;
        const marks = SLIDES[j].independent ?? {};
        const look = j + now.all;
        results.push({ slide: j + 1, id: SLIDES[j].id, question: id + "." + q.key, option, answers, same,
          textOnly: !same && now.visuals !== "" && now.visuals === before[j].visuals,
          independent: ["*", id, id + "." + q.key, id + "." + q.key + "=" + option].some((name) => marks[name]?.trim()),
          shoot: !same && !shot.has(look) });
        if (!same) shot.add(look);
      }
    }
  }
  __dkReset();
  return results;
})()`;
let ignoring = [];
if (!stepsJson) {
  const follow = await evaluate(FOLLOW);
  if (!Array.isArray(follow)) {
    await cleanup();
    console.error(`Couldn't check whether later slides follow earlier answers: ${follow}`);
    process.exit(2);
  }
  const byQuestion = (results) => {
    const options = new Map();
    for (const r of results) {
      const name = `slide ${r.slide} (${r.id}), ${r.question}`;
      options.set(name, [...(options.get(name) ?? []), r.option]);
    }
    return [...options].map(([name, list]) => `  ${name}: ${list.join(", ")}`);
  };
  ignoring = byQuestion(follow.filter((r) => r.same && !r.independent));
  const textOnly = byQuestion(follow.filter((r) => r.textOnly));
  if (textOnly.length) console.log(`Only the text changes with these answers, the visuals stay the same:\n${textOnly.join("\n")}\n`);
  steps.push(...follow.filter((r) => r.shoot).map((r) => ({
    name: `${String(r.slide).padStart(2, "0")}-${r.id}-after-${r.question}-${r.option}`.replace(/[^\w.-]+/g, "_"),
    hash: r.slide, eval: `__dkAnswer(${JSON.stringify(r.answers)})`,
  })));
}

// Visible elements in the slide's visuals that hide part of their content: overflow hidden or clip
// with more content than fits. A clipped code line or label looks finished in a screenshot, so it's
// easy to miss by eye. Ellipsis and line-clamp are left out, since they show that they cut.
const CLIPPED = `(() => {
  const shots = document.querySelector(".dk-slide.dk-on .dk-shots");
  if (!shots) return [];
  const out = [];
  for (const el of shots.querySelectorAll("*")) {
    if (!el.getClientRects().length) continue;
    const cs = getComputedStyle(el);
    if (cs.textOverflow === "ellipsis" || cs.webkitLineClamp !== "none") continue;
    const clips = (o) => o === "hidden" || o === "clip";
    const x = clips(cs.overflowX) ? el.scrollWidth - el.clientWidth : 0;
    const y = clips(cs.overflowY) ? el.scrollHeight - el.clientHeight : 0;
    if (x <= 1 && y <= 1) continue;
    const name = el.tagName.toLowerCase() + [...el.classList].map((c) => "." + c).join("");
    const text = el.textContent.replace(/\\s+/g, " ").trim().slice(0, 50);
    out.push(name + " hides " + [x > 1 && x + "px across", y > 1 && y + "px down"].filter(Boolean).join(" and ") + (text ? ': "' + text + '"' : ""));
  }
  return out;
})()`;

mkdirSync(outDir, { recursive: true });
for (const step of steps) {
  if (step.hash !== undefined) await evaluate(`location.hash = "#${step.hash}"`);
  await sleep(150);
  const result = step.eval ? await evaluate(step.eval) : undefined;
  await sleep(250);
  const zoom = await evaluate(`(() => { const s = document.querySelector(".dk-slide.dk-on .dk-shots"); return s ? Math.round(parseFloat(s.style.zoom || 1) * 100) : null; })()`);
  const clipped = await evaluate(CLIPPED);
  const shot = await send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${step.name}.png`), Buffer.from(shot.result.data, "base64"));
  console.log(`${step.name}.png${zoom !== null ? `  visuals at ${zoom}%` : ""}${result !== undefined ? `  → ${JSON.stringify(result)}` : ""}`);
  for (const c of clipped ?? []) console.log(`  clipped: ${c}`);
}

ws.close();
await cleanup();
if (errors.length) {
  console.log(`\nPAGE ERRORS:\n${[...new Set(errors)].join("\n")}`);
}
if (ignoring.length) {
  console.log(`\nLATER SLIDES THAT IGNORE AN ANSWER (they look the same with these options as with the recommended one):\n${ignoring.join("\n")}`);
}
if (errors.length || ignoring.length) process.exit(1);
