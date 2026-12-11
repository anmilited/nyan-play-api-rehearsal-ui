# NEXUS_REPORT — PUBLIC API REHEARSAL 最終実行結果

2026-12-12 JST / PR #11。**判定：PASS（停止専用APIの公開経路、CEO Safari基本確認、試験環境撤収）**。VoiceOver等の残存検証と最初のSafari 404の根因は未完了として区別する。正式版統合・収集開始の承認を意味しない。

## 固定成果物

| 対象 | 固定値 |
| --- | --- |
| アプリ / Draft PR #11 HEAD | `1ee8d1907215ab3861ed85cb6c537081f50d9666` |
| 独立再計算した停止専用code SHA-256 | `063b0d3b78d6fc2e0f7547cfef5320536b976fa90eca23b2457314a2e26e4a5c` |
| 7配備ファイルのSHA-256一覧のcanonical JSON hash | `52a7734683231c57a710e6c6216019055a12adc9481f06c43754be3782707c0d` |
| 実際に配備したUI repoコミット | `4b4e4f8fa232c329e84a1a5e919c65f0d40a8dd6` |
| UI配信ファイル一覧のcanonical JSON hash | `f23efa15b7c70d3bf3938b35d1d60d8adfda62fad7b0134b60eea0c261470174` |

元ソース2ファイルをgit showの固定SHAとbyte照合し、entry templateと固定Originを含むcode hashを独立再計算。app repoのソース・branch・正式版を変更していない。PR #11はOPEN / Draft / 未mergeでHEADも不変。[配備物照合](evidence/2026-12-12/api-artifact-proof.json)。UIのpanelSourceShaは元パネルのアプリSHAであり、上記UI repoの配備コミットと区別する。

## 実公開経路とCEO実機結果

[公開HTTPS試験 run 48826314291](https://github.com/anmilited/nyan-play-api-rehearsal-ui/actions/runs/48826314291)はsuccess、**9/9 PASS**。ローカル模擬試験ではなく、GitHub hosted runnerから固定合成probeだけを実送信した。

| 確認対象 | 実測 |
| --- | --- |
| 匿名manifest・固定SHA/hash・恒久停止/依存0/本文読取なし | 200、一致 |
| 正規Origin CORS / OPTIONS | 204、Origin完全一致、Allow-Credentialsなし |
| 固定probe POST | 503 / collection_not_enabled |
| 不正Origin | 403、Allow-Originなし |
| 無効な合成Cookie付き要求 | 403 / credentials_not_allowed |
| 無効な合成Authorization付き要求 | 403 / credentials_not_allowed |
| 実Pagesの検証画面 | HTTPS 200 |
| 実Pagesを開いたheadless Chromiumでのcross-Origin操作 | 画面4/4 PASS、200/204/503 |
| edge rate-limit | 最大32要求の小規模burstでedge由来429を9件、handler由来429は0件 |

[実測証跡](evidence/2026-12-12/public-probe-proof.json)。Cookie/Authorizationは実資格情報ではなく固定の無効な合成文字列だけ。実プレイヤー・攻略記録・研究原本は送信していない。

**CEO iPhone Safari：4/4 PASS**。01:46:49 JST開始の[受領JSON原文](evidence/2026-12-12/CEO_SAFARI_QA.json)でpanel/apiSourceShaとcode hashを照合し、200/204/503を確認。結果JSONの共有まで成功。2-space JSON+末尾LFとして保存したファイルのSHA-256は `24726ec4e264537ee5f7a3385c464c8fd02b36e901d3dae96bc16ffa15044caf`。`execution=configured-public-target-unattested` は改変せず、署名付き計測ではなくCEOの実機申告として記録した。機種/iOS/Safari版は未申告で推測補完しない。

通常の `/panel/` では、最初にiPhoneで404の申告があった。Pages public / Source=workflowを再読し、[外部匿名Linux/Windowsの各4経路](https://github.com/anmilited/nyan-play-api-rehearsal-ui/actions/runs/48828090512)を確認。通常URL・明示index・query付きindex・configは両環境とも200。HTML hash `60ac8969c5cb1a53fd09738da8890cad67e2876088ed3a6f86101d81ab130cd9` は配備物と一致。明示index+queryの同一HTMLでCEOが表示成功と4/4 PASSを報告した。CDNのmax-age=600は観測したが、最初の404の根因をキャッシュと断定しない。切り分け中の再配備、SSO変更、端末設定変更、試験延長は行っていない。

## 配備・無料枠・認証・防御

- 新規独立project `nyan-play-tokenless-qa-20261212` / `prj_ObQofRYuXGpgiuNDR4ITGRUZ8Mf6` のみ使用。
- 初回Production扱い `dpl_92tm61FSYF47c6H4uKynPQBr3wZ6` はSSO=allでREADYを確認し、**匿名公開前に削除**。初回例外以外のProduction配備・promoteなし。
- 試験対象Preview `dpl_HxJfZHDhhQxqfv6Z6rVjB9XoXD7T` は同じ固定成果物。公開直前のdeployments一覧がこのPreview1件だけであることを照合してから、新規projectのSSOだけを一時解除。例外domainやtokenによるbypassは追加していない。
- CLI認証/OWNER/Hobbyを確認。終了後もCDN 2,756/1,000,000、Functions 154/1,000,000。照会した全6指標は使用率1%未満、overage=blocked。有料変更・有料option・課金操作なし。標準GitHub hosted runnersはpublic repoで使用。[無料枠・撤収再読](evidence/2026-12-12/vercel-final-preservation.json)。
- 新規projectだけに無料のcustom rate-limit1件：path=/api/research-report、30 requests/60秒/IP、fixed_window、超過429。live / draftなしを再読し、公開環境でedge 429を実証。rate-limitはregion単位であり、全体費用上限や全分散要求の絶対上限とは扱わない。
- 登録環境変数0、Git連携なし、GitHub書込token配備0。外部npm依存・保存/収集/外向き通信経路0。閉鎖handlerは本文を読まず、200受理や収集ONの分岐がない。公開UI7ファイルのcredential形式および保存領域/secret読取パターンも0件。静的パターン検査だけを万能な秘密検出とは扱わず、固定ソースと環境設定の確認と合わせて評価した。

## 時刻と確実な公開停止

全て2026-12-12 JST（UTCは前日）。

| 工程 | 時刻 |
| --- | --- |
| 独立watchdog ARMED | 01:31:47.965 |
| 匿名公開開始の保守的な起点 | 01:33:31.394 |
| CEO Safari結果JSONの開始時刻 | 01:46:49.385 |
| 期限前の予防的SSO復旧・設定再読完了 | **01:52:53.200** |
| 予定した独立watchdog実行期限 | 01:53:21.000 |
| watchdogのSSO=all再読・匿名302拒否確認 | 01:53:21.698 / 01:53:22.349 |
| 独立UIを終了用Pages配備に置換、通常URL404確認 | **01:53:29.621** |
| 削除後の全5検証URLで外部匿名404確認 | 01:55:55 |

API公開は最大約19分22秒。UI撤去まで約19分58秒。**30分以内、延長0**。

自動project有効期限の403に依存せず、Cloudと別のGitHub hosted runnerで[watchdog run 48825953374](https://github.com/anmilited/nyan-play-api-rehearsal-ui/actions/runs/48825953374)を公開前に起動し、ARMEDと待機stepを確認した。長期tokenは移送せず、GitHub OIDCを当該repo/main/watchdog workflow・新規project IDだけに限定。実効scopeはread-write:project / read:team。project DELETEはOIDCで未対応、Pages設定DELETEもGITHUB_TOKENでは403だったため、対応済みのSSO復旧と終了用404 Pages配備を独立停止手段として事前実証した。

CEO基本試験後、認証済みCLIで期限前に予防閉鎖。watchdogはキャンセルせず予定時刻に自然実行し、保護復旧・匿名拒否・UI 404を再確認して**success**で終了した。[終了ログ](evidence/2026-12-12/watchdog-final-proof.json)。Cloudの待機processだけに依存していない。

## 撤収と公開URLの利用不可確認

- 認証済み公式CLIで新規projectを削除し、一覧から新規ID/名前が消えたことを再読。初回Production扱い配備は先に削除済みで、Previewと新規projectの防御設定も除去。
- 一時OIDC policy `pol_4ef607e8-2a15-433c-8dd8-fdb6c3361849` を削除し、inspectのnot_foundを確認。既存CLIログイン・既存の認証設定は保持。
- 独立UIは終了用404配備に置換。Pages設定自体のDELETEは管理APIで403だったため、repoとSource=workflow設定を保持し、検証UIを配信するartifactは撤去。現在配信されるのは終了用404だけ。追加のCEO設定操作なし。
- [終了後の外部匿名実測 run 48830502921](https://github.com/anmilited/nyan-play-api-rehearsal-ui/actions/runs/48830502921)で、初回Production URL、Preview URL、通常panel、明示index、iPhoneで使ったquery付きindexの**5経路全て404**。通常URL：`https://anmilited.github.io/nyan-play-api-rehearsal-ui/panel/` は終了済み。新しい利用可能な検証URLは残していない。
- 既に開いた端末の表示やローカルcache自体の消去は行っていない。APIを保護・削除して実行経路を閉じ、外部通信で上記404を確認した。[URLと既存公開HTMLの事後証跡](evidence/2026-12-12/sites-and-urls-after.json)。

## 既存環境・研究原本の事後照合

| 対象 | 試験前後 |
| --- | --- |
| 研究repo main HEAD | `0afa8db73ef7c7bb9b12c83b806bd2d315cb2161` 一致 |
| 原本Blob SHA | `97c51be5a1a21311872c7ed5a4136a168aecfa2d` 一致 |
| 研究レポート保存件数 | **1件 → 1件** |
| 既存研究Preview | SSO=all、事前選定した設定フィールド完全一致 |
| ゲームdefault HEAD | `a43da19007d985bfb1381910ca05491931d10823` 一致 |
| ポータルmain HEAD | `ce70b476cacffbf04835af29c92693e0bc2cbbe2` 一致 |
| ポータルPages設定 | public URL・legacy/main/root・CNAME・HTTPS設定が一致 |
| 公開ゲームHTML | HTTP 200、SHA-256 `468e454332d2f3fcbebf8a669449a38fee6b7a93e1c4618000285e4c1335e627` 一致 |
| 公開ポータルHTML | HTTP 200、SHA-256 `dc1154a4386766828ff7a06adae1a4b3b3add0155b5396e539150fe86b7f4855` 一致 |

研究repoにはGET ref/tree metadataだけを使用し、本文/原本コメントを公開・変更していない。既存ゲーム/ポータルのソース・配備・設定、既存研究projectに変更なし。ゲームPages設定APIの読取は403のため設定全体の直接照合は未検証であり、HEAD/公開HTML一致と書込0の確認で区別する。[事後照合](evidence/2026-12-12/github-final-preservation.json)。今回ゲームコード変更0のため過去のローカル/Emulator/既存ゲーム回帰試験を今回再実行したとは扱わない。

## 残存事項・次工程

1. VoiceOver（見出し/説明/ボタン/状態通知/結果/コピー欄）、文字拡大・横回転・二重操作・offline復帰の追加実機結果、および端末/iOS/Safari版は未受領。確認手順は元パネルに掲載し、Console操作は要求していない。
2. 最初のiPhone通常URLの404の根因は未特定。明示index+queryで成功し、外部2環境では通常URLも同一HTMLを200で取得した事実までを証跡化。次の許可された枠では事前に複数経路/regionと端末到達性を確認し、必要なら恒久的な非収集の案内ページと期限付き検証URLの分離を設計する。
3. PagesのSource設定は403制約で残るが検証UIは撤去済み。game Pages設定APIも読取不可だった。これらを完全な設定削除/直接照合済みとはしない。
4. 今回の試験枠は終了。再公開、正式版merge、NYAN PLAY Production配備、実プレイヤー収集は行わない。ANN独立レビュー後、次の実証・正式統合・収集開始はそれぞれ別途CEO承認を待つ。
