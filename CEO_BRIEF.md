# CEO_BRIEF — 公開API実証・撤収完了

2026-12-12 JST。**今回の公開経路実証と撤収：PASS**。

- 実公開HTTPS：9/9 PASS。正規Originの200/204/503、不正Origin・合成Cookie/Authの403、edge 429を実証。
- CEO iPhone Safari：4/4 PASS。固定SHA/hash一致の結果JSONを受領。
- APIは01:52:53に期限前閉鎖。独立watchdogも01:53:21に自然実行し、匿名拒否とUI 404を再確認。UI撤去は01:53:29。公開枠は約20分、延長0。
- 新規Vercel project・初回Production扱い配備・Preview・一時OIDC policyを削除。5つの検証URLは外部匿名通信で全て404。
- 既存SSO・ゲーム/ポータルHEADと公開HTML hash・研究原本HEAD/Blob/保存1件は維持。既存環境のソース・配備・設定の変更0、実プレイヤー収集0、有料変更0。

固定アプリSHA：`1ee8d1907215ab3861ed85cb6c537081f50d9666`
code SHA-256：`063b0d3b78d6fc2e0f7547cfef5320536b976fa90eca23b2457314a2e26e4a5c`
UI配備コミット：`4b4e4f8fa232c329e84a1a5e919c65f0d40a8dd6`

最初のiPhone通常URLは404。外部Linux/Windowsは全経路200・HTML hash一致。明示index+queryでCEOの表示と4/4試験が成功した。キャッシュ設定は観測したが根因は未確定。
VoiceOver等の追加実機項目・機種/iOS/Safari版は未確認。ゲームPages設定APIは読取403。独立UIのPages設定解除も403のためSource=workflowは残すが、配信内容を終了用404に置換して検証UIは撤去済み。追加のCEO設定作業は不要。

現在利用できる検証URLは残していません。試験枠は終了です。正式版統合・収集開始・次の公開枠はANNレビューとCEOの別途承認を待ちます。
詳細：[NEXUS_REPORT.md](NEXUS_REPORT.md)
NEXUS実行記録：https://github.com/anmilited/nyan-play/pull/11#issuecomment-7627403663
