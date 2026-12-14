// Screenshots a deck at full resolution in a headless Chromium-family browser.
//
//   node render.mjs <deck URL> <out dir> [steps JSON]
//
// Without steps it shoots every slide in its proposed state, then each option of every radio group, each
// value of every select and each box of every checkbox group on its own, with the slide's other answers
// reset to their proposed state first, so each shot shows one change. Text, number and range fields are
// only shown as proposed. A step is { name, hash?, eval? }: go to slide number <hash>, optionally run JS (its
// result is printed), and save <out dir>/<name>.png. For each shot it prints the scale the deck fitted the
// visuals to and any visual that clips its content with overflow hidden; then it prints any page errors and
// exits with 1 if there were some.
//
// Controls, for steps that test them (<id> is a slide's or data-decision's id, <key> an answer's key):
//   decide:        document.querySelector('label[for="<id>-keep"]').click()   (or -change, -drop)
//   answer:        __dkPick(<slide index from 0>, "<key>", <option index>)     (clicks a radio or box, sets a select)
//   reset:         __dkReset(<slide index from 0>)                             (back to the proposed answers)
//   slide's dot:   document.querySelector('.dk-dots [data-go="N"]').className  (dk-keep, dk-change, ...)
//   export text:   document.getElementById("exportText").value                 (filled on the last slide)
// e.g. '[{"name":"keep","hash":1,"eval":"document.querySelector(\"label[for=save-keep]\").click()"}]'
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

// Installs __dkReset and __dkPick for steps, and describes each slide's answers for the default steps. The
// proposed state is recorded here, before any step changes an answer.
const described = await evaluate(`(() => {
  const roots = () => [...document.querySelectorAll(".dk-slide[data-key]")];
  const groupOf = (root, key) => [...root.querySelectorAll("[data-answer]")].filter((el) => el.dataset.answer === key);
  const stateOf = (el) => el.tagName === "SELECT" ? [...el.options].map((o) => o.selected)
    : el.type === "radio" || el.type === "checkbox" ? el.checked : el.value;
  const proposed = new Map([...document.querySelectorAll("[data-answer]")].map((el) => [el, stateOf(el)]));
  window.__dkReset = (i) => {
    for (const el of roots()[i].querySelectorAll("[data-answer]")) {
      const p = proposed.get(el);
      if (el.type === "radio") { if (p && !el.checked) el.click(); }
      else if (el.type === "checkbox") { if (el.checked !== p) el.click(); }
      else if (el.tagName === "SELECT") {
        if (JSON.stringify(stateOf(el)) === JSON.stringify(p)) continue;
        [...el.options].forEach((o, j) => (o.selected = p[j]));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
      else if (el.value !== p) {
        el.value = p;
        el.dispatchEvent(new Event("input", { bubbles: true }));
        el.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }
  };
  window.__dkPick = (i, key, j) => {
    const group = groupOf(roots()[i], key);
    if (group[0].tagName === "SELECT") {
      group[0].selectedIndex = j;
      group[0].dispatchEvent(new Event("change", { bubbles: true }));
    } else group[j].click();
  };
  return roots().map((root, i) => {
    const keys = [...new Set([...root.querySelectorAll("[data-answer]")].map((el) => el.dataset.answer))];
    const groups = keys.map((key) => {
      const group = groupOf(root, key);
      if (group[0].tagName === "SELECT") return { key, values: [...group[0].options].map((o) => o.value) };
      if (group[0].type === "radio" || group[0].type === "checkbox") return { key, values: group.map((el) => el.value) };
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
    { name: base, hash, eval: `__dkReset(${i})` },
    ...groups.flatMap((g) => g.values.map((value, j) => ({
      name: `${base}-${g.key}-${value}`, hash,
      eval: `__dkReset(${i}); __dkPick(${i}, ${JSON.stringify(g.key)}, ${j})`,
    }))),
  ];
});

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
  process.exit(1);
}
