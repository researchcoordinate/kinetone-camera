# @kinetone/camera

カメラの選択・保存・再接続と、設定パネル。全アプリ共通です。依存はありません。

## なぜあるか

展示・デモの現場では外付けの広角USBカメラを使いますが、Mac では `getUserMedia` が
**iPhone の連携カメラや内蔵の FaceTime カメラを掴んでしまい**、目的のカメラで映像が
取れないことがあります。その場で選び直せて、次回も同じカメラで開くのが目的です。

各アプリが個別に `getUserMedia` を書いていたため、選択の優先順・保存・エラー案内が
アプリごとにバラバラでした。ここに集めています。

## 使い方

```js
import { createCameraManager, mountCameraSettings } from '@kinetone/camera'

// storageKey は既定で全アプリ共通（kinetone.camera.v1）
const manager = createCameraManager({ video: { width: 1280, height: 720, frameRate: 30 } })

// 選び直しの歯車ボタン（小さく隅に置かれる）
mountCameraSettings(manager)

// カメラが差し替わったら映像を張り替える
manager.subscribe((s) => {
  if (s.stream) void manager.attach(videoEl)
  if (s.state === 'error') showMessage(s.errorMessage)  // 日本語の案内が入っている
})

await manager.start()   // 保存した選択と優先順から決める
await manager.start(id) // 指定したカメラで開く
```

React のアプリは `useVideoSource`（chair-stand-test / block）が包んでいるので、
そちらを使ってください。

## 決めていること

**どのカメラを使うか**（`pickDevice`）はこの順で決めます。

1. 前回選んだ `deviceId` が今の一覧にあればそれ
2. 前回選んだ `label` に一致するもの（`deviceId` は権限のリセットで変わる）
3. `iPhone` / `FaceTime` / `Continuity` を名前に含まないもの
4. 一覧の先頭（映らないより内蔵で映るほうがよい）

**`getUserMedia` の制約**

- `deviceId` は `{ exact }`。指定なしだと無視されることがある
- 解像度・フレームレートは `ideal` のみ。`exact` だと非対応値で `OverconstrainedError` になり全部失敗する
- 既定は 1280x720 / 30fps。USB 2.0 バスパワーのカメラでこれ以上を要求すると開けない・落ちる

**列挙の前に必ず一度 `getUserMedia({video:true})` を呼ぶ。** 権限を取る前の
`enumerateDevices()` は `label` が空文字になり、どれを選べばよいか分かりません。

**切り替えでは古い `track` を必ず `stop()` してから次を取る。** 開放漏れがあると
次回の取得が失敗します。

**`devicechange` を監視し、使用中のカメラが抜かれたら選び直して再接続します。**

**選択UIは歯車の中に隠します。** 展示会では来場者が画面に触るため、常時表示だと
誤操作でカメラが切り替わってしまいます。

**選択は全アプリで共通**（`CAMERA_STORAGE_KEY = 'kinetone.camera.v1'`）。施設や展示で
使うカメラは 1 台なので、アプリごとに選ばせる意味がありません。統合サイトは全アプリが
同じ origin なので localStorage を共有でき、**ホーム画面で 1 回選べばどのゲームでも
そのカメラで開きます**。ホームのように映像の使い手がいない画面では
`mountCameraSettings(manager, { stopOnClose: true })` にして、閉じたらカメラを止めます
（止めないとカメラのランプが点いたままになります）。

## MediaPipe を使うアプリでの注意

カメラを切り替えると解像度が変わります。呼び出し側で次の 2 つが必要です。

- **Landmarker を作り直す**（`close()` してから再作成）。前の入力サイズのまま推論を
  続けると座標がずれます。chair-stand-test / block では `useVideoSource` が返す
  `generation` を `usePoseEngine(generation)` に渡して実現しています。
- **canvas の大きさと座標のスケールを毎回計算し直す**（`videoWidth` / `videoHeight` から）。

## 確認

`selftest.html` をブラウザで開くと、`navigator.mediaDevices` を差し替えて要件を
機械的に確かめます（実機のカメラは不要。「iPhone の連携カメラがある Mac」「USB を
抜いた瞬間」といった状況は実機では再現しにくいため）。

```bash
python3 -m http.server 8080   # → http://localhost:8080/selftest.html
```

選択の優先順とエラー案内は、chair-stand-test の `tests/camera.test.ts` でも
単体テストしています（`npx vitest run`）。
