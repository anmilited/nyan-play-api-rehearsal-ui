import { REHEARSAL_KIND, PAGES_ORIGIN, PROBE } from "../contract.mjs";
export function readiness(
  target,
  pageUrl,
  { allowedPageOrigin = PAGES_ORIGIN } = {},
) {
  if (
    !target?.apiOrigin ||
    !/^[a-f0-9]{40}$/.test(target.apiSourceSha || "") ||
    !/^[a-f0-9]{64}$/.test(target.codeSha256 || "")
  )
    return "target_not_approved";
  try {
    const api = new URL(target.apiOrigin),
      page = new URL(pageUrl);
    if (
      api.protocol !== "https:" ||
      api.origin !== target.apiOrigin ||
      api.username ||
      api.password ||
      api.pathname !== "/" ||
      api.search ||
      api.hash
    )
      return "invalid_https_target";
    if (
      page.protocol !== "https:" ||
      page.origin !== allowedPageOrigin ||
      page.origin === api.origin
    )
      return "page_origin_not_approved";
  } catch {
    return "invalid_https_target";
  }
  return "ready";
}
async function smallJson(response) {
  if (Number(response.headers.get("content-length")) > 4096) throw Error();
  const reader = response.body?.getReader();
  if (!reader) throw Error();
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > 4096) throw Error();
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => {});
    throw Error();
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes));
}
const validIdentity = (res, target) =>
  res.headers.get("x-nyan-rehearsal") === REHEARSAL_KIND &&
  res.headers.get("x-nyan-rehearsal-sha") === target.apiSourceSha &&
  res.headers.get("x-nyan-rehearsal-hash") === target.codeSha256;
export async function runRehearsal({
  target,
  panelSourceSha,
  pageUrl = globalThis.location?.href,
  fetchImpl = globalThis.fetch,
  allowedPageOrigin = PAGES_ORIGIN,
} = {}) {
  const rows = [],
    startedAt = new Date().toISOString();
  const result = () => ({
    schema: "nyan-play-closed-api-qa-v1",
    panelSourceSha,
    apiSourceSha: target?.apiSourceSha || null,
    codeSha256: target?.codeSha256 || null,
    startedAt,
    execution:
      allowedPageOrigin === PAGES_ORIGIN
        ? "configured-public-target-unattested"
        : "local-synthetic",
    rows,
    passed: rows.length === 4 && rows.every((r) => r.pass),
  });
  const ready = readiness(target, pageUrl, { allowedPageOrigin });
  rows.push({
    id: "https_and_configuration",
    pass: ready === "ready",
    http: null,
    code: ready,
  });
  if (ready !== "ready") return result();
  const request = async (path, method, decode) => {
    const controller = new AbortController(),
      timer = setTimeout(() => controller.abort(), 10000);
    try {
      const url = target.apiOrigin + path,
        res = await fetchImpl(url, {
          method,
          headers:
            method === "GET" ? {} : { "Content-Type": "application/json" },
          ...(method === "POST" ? { body: JSON.stringify(PROBE) } : {}),
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          cache: "no-store",
          signal: controller.signal,
        });
      if (res.url !== url) throw Error();
      return { res, json: decode ? await smallJson(res) : null };
    } finally {
      clearTimeout(timer);
    }
  };
  let http = null;
  try {
    const { res, json } = await request("/source.json", "GET", true);
    http = res.status;
    if (
      http !== 200 ||
      !json ||
      Object.keys(json).sort().join(",") !==
        "codeSha256,collection,dependencies,readsRequestBody,schema,sourceSha" ||
      json.schema !== REHEARSAL_KIND ||
      json.sourceSha !== target.apiSourceSha ||
      json.codeSha256 !== target.codeSha256 ||
      json.collection !== "permanently-disabled" ||
      json.dependencies !== 0 ||
      json.readsRequestBody !== false
    )
      throw Error();
    rows.push({ id: "manifest_identity", pass: true, http, code: "matched" });
  } catch {
    rows.push({
      id: "manifest_identity",
      pass: false,
      http,
      code: "manifest_or_network_failed",
    });
    return result();
  }
  http = null;
  try {
    const { res } = await request("/api/research-report", "OPTIONS", false);
    http = res.status;
    if (
      http !== 204 ||
      !validIdentity(res, target) ||
      res.headers.get("access-control-allow-origin") !==
        new URL(pageUrl).origin ||
      res.headers.get("access-control-allow-credentials") !== null ||
      res.headers.get("access-control-allow-methods") !== "POST, OPTIONS" ||
      res.headers.get("access-control-allow-headers") !== "Content-Type"
    )
      throw Error();
    rows.push({
      id: "explicit_options",
      pass: true,
      http,
      code: "cors_matched",
    });
  } catch {
    rows.push({
      id: "explicit_options",
      pass: false,
      http,
      code: "options_or_network_failed",
    });
    return result();
  }
  http = null;
  try {
    const { res, json } = await request("/api/research-report", "POST", true);
    http = res.status;
    if (
      http !== 503 ||
      !validIdentity(res, target) ||
      res.headers.get("access-control-allow-origin") !==
        new URL(pageUrl).origin ||
      res.headers.get("access-control-allow-credentials") !== null ||
      !json ||
      Object.keys(json).sort().join(",") !== "error,ok,rehearsal" ||
      json.ok !== false ||
      json.error !== "collection_not_enabled" ||
      json.rehearsal !== REHEARSAL_KIND
    )
      throw Error();
    rows.push({
      id: "post_stays_closed",
      pass: true,
      http,
      code: "collection_disabled",
    });
  } catch {
    rows.push({
      id: "post_stays_closed",
      pass: false,
      http,
      code: "post_or_network_failed",
    });
  }
  return result();
}
// Allowlist projection only. Never copies raw responses, URLs, errors or headers.
export function sanitizedResult(value) {
  const hex = (x, n) =>
    typeof x === "string" && new RegExp(`^[a-f0-9]{${n}}$`).test(x) ? x : null;
  const ids = [
    "https_and_configuration",
    "manifest_identity",
    "explicit_options",
    "post_stays_closed",
  ];
  const codes = [
    "ready",
    "target_not_approved",
    "invalid_https_target",
    "page_origin_not_approved",
    "matched",
    "manifest_or_network_failed",
    "cors_matched",
    "options_or_network_failed",
    "collection_disabled",
    "post_or_network_failed",
  ];
  const rows = (Array.isArray(value.rows) ? value.rows : [])
    .filter((r) => ids.includes(r.id))
    .slice(0, 4)
    .map((r) => ({
      id: r.id,
      pass: r.pass === true,
      http:
        Number.isInteger(r.http) && r.http >= 100 && r.http <= 599
          ? r.http
          : null,
      code: codes.includes(r.code) ? r.code : "post_or_network_failed",
    }));
  return {
    schema: "nyan-play-closed-api-qa-v1",
    panelSourceSha: hex(value.panelSourceSha, 40),
    apiSourceSha: hex(value.apiSourceSha, 40),
    codeSha256: hex(value.codeSha256, 64),
    startedAt:
      typeof value.startedAt === "string" &&
      value.startedAt.length === 24 &&
      Number.isFinite(Date.parse(value.startedAt)) &&
      new Date(value.startedAt).toISOString() === value.startedAt
        ? value.startedAt
        : null,
    execution: [
      "local-synthetic",
      "configured-public-target-unattested",
    ].includes(value.execution)
      ? value.execution
      : "unattested",
    passed:
      rows.length === 4 &&
      ids.every((id) => rows.filter((r) => r.id === id && r.pass).length === 1),
    rows,
  };
}
