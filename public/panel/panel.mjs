import { CONFIG } from "./config.mjs";
import { readiness, runRehearsal, sanitizedResult } from "./runner.mjs";
const $ = (id) => document.getElementById(id),
  labels = {
    https_and_configuration: "HTTPS・固定接続先",
    manifest_identity: "固定SHA・停止専用manifest",
    explicit_options: "明示OPTIONSとCORS",
    post_stays_closed: "POSTの収集停止応答",
  };
const blocked = {
  target_not_approved: "接続先未承認のため停止中です。通信はしません。",
  invalid_https_target: "HTTPS接続先の設定が不正なため停止しました。",
  page_origin_not_approved:
    "承認されたGitHub Pages Originで開いてください。同一OriginのAPI操作ではCORSを実証できません。",
};
const status = readiness(CONFIG.target, location.href, {
    allowedPageOrigin: CONFIG.pageOrigin,
  }),
  start = $("start"),
  copy = $("copy");
if (CONFIG.mode === "local-synthetic")
  $("scope").textContent =
    "ローカル合成検証専用の画面です。公開Internet・実Pages・実機Safariの実証ではありません。";
else if (status === "ready")
  $("scope").textContent =
    "固定された停止専用APIを確認します。ゲーム・攻略記録・原本・個人情報は送りません。";
$("panel-sha").textContent = CONFIG.panelSourceSha;
$("api-sha").textContent = /^[a-f0-9]{40}$/.test(
  CONFIG.target.apiSourceSha || "",
)
  ? CONFIG.target.apiSourceSha
  : "未設定";
$("api-hash").textContent = /^[a-f0-9]{64}$/.test(
  CONFIG.target.codeSha256 || "",
)
  ? CONFIG.target.codeSha256
  : "未設定";
$("api-target").textContent =
  status === "ready"
    ? CONFIG.target.apiOrigin
    : "未承認・未設定、または実行Origin不一致";
$("readiness").textContent =
  blocked[status] ||
  "停止専用APIの検証を実行できます。ボタンを押すまで通信しません。";
start.disabled = status !== "ready";
let busy = false,
  lastRun = -Infinity;
start.addEventListener("click", async () => {
  if (busy || status !== "ready" || performance.now() - lastRun < 60000) return;
  busy = true;
  lastRun = performance.now();
  start.disabled = true;
  copy.disabled = true;
  $("results").replaceChildren();
  $("readiness").textContent = "検証中です。manifestから順に照合しています。";
  try {
    const result = sanitizedResult(
      await runRehearsal({
        target: CONFIG.target,
        panelSourceSha: CONFIG.panelSourceSha,
        allowedPageOrigin: CONFIG.pageOrigin,
      }),
    );
    for (const row of result.rows) {
      const li = document.createElement("li");
      li.textContent = `${row.pass ? "PASS" : "FAIL"}：${labels[row.id]}${row.http ? ` / HTTP ${row.http}` : ""}`;
      $("results").append(li);
    }
    $("export").value = JSON.stringify(result, null, 2);
    copy.disabled = false;
    $("readiness").textContent = result.passed
      ? "全4項目PASS。HTTP 503は、収集が停止している期待どおりの結果です。"
      : "検証は停止しました。結果をコピーしてANNへ渡してください。保護解除は不要です。";
  } catch {
    $("readiness").textContent =
      "検証を停止しました。接続先や保護を変更せずANNへ連絡してください。";
  } finally {
    busy = false;
    setTimeout(
      () => {
        start.disabled = false;
      },
      Math.max(0, 60000 - (performance.now() - lastRun)),
    );
  }
});
copy.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("export").value);
    $("readiness").textContent = "検証結果をコピーしました。";
  } catch {
    $("export").focus();
    $("export").select();
    $("readiness").textContent =
      "下のコピー用欄を選択しました。端末のコピー操作を使ってください。";
  }
});
