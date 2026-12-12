// Manual, fixed synthetic requests. Never echo response text or upstream headers.
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
const control = JSON.parse(await readFile("rehearsal-control.json"));
const { apiOrigin, publicStart, identity } = control;
const pages = "https://anmilited.github.io";
const base = pages + "/nyan-play-api-rehearsal-ui/";
const api = apiOrigin + "/api/synthetic-replay";
const t = Date.parse(publicStart);
const mode = process.env.MODE;
const ranges = {
  closed: [0, 2],
  panel: [2, 13],
  revoked: [13, 18],
  expired: [18, 20],
  withdrawn: [0, 60],
};
function check(ok) {
  if (!ok) throw Error("failed");
}
function gate() {
  const minutes = (Date.now() - t) / 60000;
  check(minutes >= ranges[mode][0] && minutes < ranges[mode][1]);
}
function record(step, http, pass, fields = {}) {
  console.log(
    "::notice title=Step 2B probe::" +
      JSON.stringify({
        step,
        http,
        pass,
        at: new Date().toISOString(),
        ...fields,
      }),
  );
  check(pass);
}
async function request(url, options = {}) {
  gate();
  return fetch(url, {
    redirect: "manual",
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(16000),
    cache: "no-store",
    ...options,
  });
}
function cors(r) {
  return (
    r.headers.get("access-control-allow-origin") === pages &&
    !r.headers.has("access-control-allow-credentials")
  );
}
function pinned(r) {
  return (
    r.headers.get("x-replay-sha") === identity.sourceSha &&
    r.headers.get("x-replay-hash") === identity.codeSha256
  );
}
async function post(
  step,
  expected,
  code,
  headers = {},
  kind = "synthetic-test",
) {
  const r = await request(api, {
    method: "POST",
    headers: { Origin: pages, "Content-Type": "application/json", ...headers },
    body: JSON.stringify({ kind, variant: "original" }),
  });
  let ok = r.status === expected;
  if (expected === 429) ok &&= !r.headers.has("x-replay-sha");
  else {
    ok &&=
      step === "bad_origin"
        ? !r.headers.has("access-control-allow-origin")
        : pinned(r) && cors(r);
    ok &&= isDeepStrictEqual(await r.json(), { code });
  }
  record(step, r.status, ok);
}
const paths = [
  "panel/",
  "panel/index.html",
  "panel/index.html?rehearsal=6beec410",
  "panel/config.mjs",
  "panel/panel.mjs",
  "panel/style.css",
  "source.json",
];
async function assets() {
  for (const path of paths) {
    const r = await request(base + path);
    const file = path.endsWith("/") ? path + "index.html" : path.split("?")[0];
    const data = Buffer.from(await r.arrayBuffer());
    const mime = (r.headers.get("content-type") || "").split(";")[0];
    const type = file.endsWith(".mjs")
      ? /^(text|application)\/javascript$/
      : file.endsWith(".html")
        ? /^text\/html$/
        : file.endsWith(".css")
          ? /^text\/css$/
          : /^application\/json$/;
    const digest = createHash("sha256").update(data).digest("hex");
    const age = r.headers.get("age"),
      etag = r.headers.get("etag");
    record(
      path,
      r.status,
      r.status === 200 &&
        type.test(mime) &&
        data.equals(await readFile("public/" + file)),
      {
        digest,
        age: /^\d+$/.test(age) ? Number(age) : null,
        etag: /^(W\/)?"[0-9a-f-]+"$/i.test(etag) ? etag : null,
        runner: process.platform,
      },
    );
  }
}
let browser;
try {
  check(
    control.projectId === "prj_BNcN32rE4s1xawrIGCXFJgCyjZhl" &&
      /^https:\/\/nyan-play-replay-step2b-[a-z0-9]+-anmilited-2762\.vercel\.app$/.test(
        apiOrigin,
      ) &&
      identity?.schema === "nyan-play-read-only-v1" &&
      identity.collection === false &&
      /^[a-f0-9]{40}$/.test(identity.sourceSha) &&
      /^[a-f0-9]{64}$/.test(identity.codeSha256),
  );
  gate();
  if (mode === "closed") {
    const manifest = await request(apiOrigin + "/source.json", {
      headers: { Origin: pages },
    });
    record(
      "manifest",
      manifest.status,
      manifest.status === 200 &&
        cors(manifest) &&
        isDeepStrictEqual(await manifest.json(), identity),
    );
    const opt = await request(api, {
      method: "OPTIONS",
      headers: {
        Origin: pages,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type",
      },
    });
    record(
      "options",
      opt.status,
      opt.status === 204 && cors(opt) && pinned(opt),
    );
    const offset = Date.now() % 60000;
    if (offset > 42000)
      await new Promise((resolve) => setTimeout(resolve, 61000 - offset));
    check(Date.now() < t + 100000);
    await post("before", 503, "replay_unavailable");
    await post("bad_origin", 403, "origin_denied", {
      Origin: "https://invalid.example",
    });
    await post("cookie", 403, "credentials_denied", {
      Cookie: "synthetic=invalid",
    });
    await post("auth", 403, "credentials_denied", {
      Authorization: "Bearer invalid-synthetic-probe",
    });
    await post("before_5", 503, "replay_unavailable");
    await post("before_6", 503, "replay_unavailable");
    await post("edge", 429);
  } else if (mode === "panel") {
    await assets();
    if (process.platform !== "win32") {
      const { chromium } = await import(
        pathToFileURL(
          process.env.RUNNER_TEMP +
            "/nyan-probe-deps/node_modules/playwright/index.mjs",
        )
      );
      browser = await chromium.launch({ channel: "chrome", headless: true });
      const context = await browser.newContext({ serviceWorkers: "block" });
      await context.route("**/*", (route) => {
        const url = route.request().url();
        if (Date.now() >= t + 13 * 60000) return route.abort();
        return url === api ||
          url === apiOrigin + "/source.json" ||
          paths.some((p) => url === base + p)
          ? route.continue()
          : route.abort();
      });
      const page = await context.newPage();
      await page.goto(base + "panel/", {
        waitUntil: "networkidle",
        timeout: 30000,
      });
      await page.locator("#start").click();
      await page.waitForFunction(
        () => document.getElementById("export").value.length > 0,
        null,
        { timeout: 95000 },
      );
      const result = JSON.parse(await page.locator("#export").inputValue());
      check(
        result.sourceSha === identity.sourceSha &&
          result.codeSha256 === identity.codeSha256 &&
          result.apiOrigin === apiOrigin,
      );
      for (const [i, id] of [
        "manifest",
        "original",
        "repeat",
        "changed",
        "human",
      ].entries()) {
        const row = result.rows[i];
        record(
          id,
          Number.isInteger(row?.http) ? row.http : null,
          row?.id === id &&
            row.pass === true &&
            row.http === [200, 200, 200, 409, 403][i],
        );
      }
      check(result.passed === true && result.rows.length === 5);
    }
  } else if (mode === "withdrawn") {
    for (const path of [
      api,
      apiOrigin + "/source.json",
      ...paths.map((p) => base + p),
    ]) {
      const r = await request(path);
      record(new URL(path).pathname, r.status, [404, 410].includes(r.status));
    }
  } else {
    await post(
      "kind",
      mode === "expired" ? 503 : 403,
      mode === "expired" ? "replay_unavailable" : "kind_denied",
      {},
      "human-self-report-unverified",
    );
    await post(mode, 503, "replay_unavailable");
  }
} catch {
  console.log("::error title=Step 2B probe::fixed_probe_failed");
  process.exitCode = 1;
} finally {
  await browser?.close();
}
