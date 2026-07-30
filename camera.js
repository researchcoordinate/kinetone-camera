/**
 * カメラの選択と保持。全アプリ共通。
 *
 * 展示・デモの現場では外付けの広角USBカメラを使うが、Mac では getUserMedia が
 * iPhone の連携カメラや内蔵の FaceTime カメラを掴んでしまい、目的のカメラで
 * 映像が取れないことがある。その場で選び直せて、次回も同じカメラで開くのが目的。
 *
 * フレームワークに依存しない素の ES モジュールにしてある（Vite の各アプリからも、
 * ビルドの無い静的サイトからも同じものを使うため）。依存は無い。
 */

/**
 * 避けたいカメラの名前。
 * Mac の「iPhone を Web カメラにする」機能（連携カメラ）と内蔵カメラは、
 * 外付けカメラを挿していても優先されてしまうことがある。
 */
const AVOID_LABEL = /iPhone|FaceTime|Continuity/i

/**
 * 既定の画質。
 * USB 2.0 のバスパワー給電のカメラでは、これ以上を要求すると開けない・落ちることがある。
 * また `exact` で指定すると非対応値のときに OverconstrainedError で全部失敗するので、
 * 解像度とフレームレートは必ず `ideal` で渡す。
 */
export const DEFAULT_VIDEO = Object.freeze({ width: 1280, height: 720, frameRate: 30 })

/**
 * 選んだカメラを覚えておく場所。**全アプリで共通**。
 *
 * 施設や展示で使うカメラは 1 台なので、アプリごとに選ばせる意味がない。
 * 統合サイトは全アプリが同じ origin なので localStorage を共有できる。
 * ホーム画面で 1 回選べば、どのゲームでもそのカメラで開く。
 */
export const CAMERA_STORAGE_KEY = 'kinetone.camera.v1'

/** 失敗の理由を、現場の人が次の行動を取れる日本語にする。 */
export function cameraErrorMessage(error) {
  switch (error && error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'カメラの使用が許可されていません。ブラウザの設定でこのサイトのカメラを許可してください。'
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'カメラが見つかりません。ケーブルの接続を確認してください。'
    case 'NotReadableError':
    case 'TrackStartError':
      // 現場でいちばん多い。電力不足か、他のアプリの占有。
      return 'カメラを開けませんでした。ほかのアプリ（Zoom・Teams など）が使用中か、USB の電力が足りていない可能性があります。ほかのアプリを閉じ、USB ハブを使っている場合はパソコン本体に直接つないでお試しください。'
    case 'OverconstrainedError':
      return 'このカメラでは指定した画質で開けませんでした。別のカメラを選んでください。'
    case 'AbortError':
      return 'カメラの取得が中断されました。もう一度お試しください。'
    default:
      return `カメラを開けませんでした（${(error && error.name) || '原因不明'}）。`
  }
}

/**
 * どのカメラを使うかを決める。優先順は次のとおり。
 *   1. 前回選んだ deviceId が今の一覧にあればそれ
 *   2. 前回選んだ label に一致するもの（deviceId は権限のリセットで変わる）
 *   3. iPhone / FaceTime / 連携カメラ以外
 *   4. 一覧の先頭
 */
export function pickDevice(devices, saved) {
  if (!devices || devices.length === 0) return null
  if (saved && saved.deviceId) {
    const byId = devices.find((d) => d.deviceId === saved.deviceId)
    if (byId) return byId
  }
  if (saved && saved.label) {
    const byLabel = devices.find((d) => d.label && d.label === saved.label)
    if (byLabel) return byLabel
  }
  const external = devices.find((d) => !AVOID_LABEL.test(d.label || ''))
  return external || devices[0]
}

const readSaved = (storageKey) => {
  if (!storageKey) return null
  try {
    const raw = localStorage.getItem(storageKey)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

const writeSaved = (storageKey, selection) => {
  if (!storageKey) return
  try {
    localStorage.setItem(storageKey, JSON.stringify(selection))
  } catch {
    // 保存できなくても計測はできる
  }
}

/**
 * カメラを 1 つ持ち、選び直しと再接続を面倒みる。
 *
 * @param {object} options
 * @param {string} [options.storageKey] 選んだカメラを覚えておく localStorage のキー（既定は全アプリ共通）
 * @param {{width?:number,height?:number,frameRate?:number}} [options.video] 要求する画質
 * @param {(state:object)=>void} [options.onChange] 状態が変わったとき（映像の差し替えに使う）
 */
export function createCameraManager(options = {}) {
  const { storageKey = CAMERA_STORAGE_KEY, video: videoWanted = DEFAULT_VIDEO, onChange } = options
  const listeners = new Set()
  if (onChange) listeners.add(onChange)

  let state = 'idle'
  let stream = null
  let devices = []
  let deviceId = null
  let label = ''
  let error = null
  let destroyed = false

  const snapshot = () => ({
    state,
    stream,
    devices,
    deviceId,
    label,
    error,
    errorMessage: error ? cameraErrorMessage(error) : '',
  })

  const emit = () => {
    const s = snapshot()
    for (const listener of listeners) listener(s)
  }

  /** 古い stream は必ず止めてから次を取る。開放漏れがあると次回の取得が失敗する。 */
  const stopStream = () => {
    if (!stream) return
    for (const track of stream.getTracks()) track.stop()
    stream = null
  }

  const refreshDevices = async () => {
    const all = await navigator.mediaDevices.enumerateDevices()
    devices = all.filter((d) => d.kind === 'videoinput')
    return devices
  }

  /**
   * 権限を取ってから列挙する。
   * 権限を取る前の enumerateDevices() は label が空文字になるため、名前で選べない。
   */
  async function listDevices() {
    if (devices.length > 0 && devices.some((d) => d.label)) return devices
    let probe = null
    try {
      probe = await navigator.mediaDevices.getUserMedia({ video: true })
      return await refreshDevices()
    } finally {
      // 権限を取るだけの呼び出しなので、掴んだカメラはすぐ放す
      if (probe) for (const track of probe.getTracks()) track.stop()
    }
  }

  /**
   * カメラを開く。deviceId を省略すると、保存した選択と優先順から決める。
   */
  async function start(requestedId) {
    if (destroyed) throw new Error('destroyed')
    state = 'starting'
    error = null
    emit()

    try {
      let target = requestedId || null
      if (!target) {
        await listDevices()
        const picked = pickDevice(devices, readSaved(storageKey))
        target = picked ? picked.deviceId : null
      }

      stopStream()
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          // 指定なしだと無視されることがあるので exact で当てる
          ...(target ? { deviceId: { exact: target } } : {}),
          // 非対応値で全体が失敗しないよう、画質は ideal のみ
          width: { ideal: videoWanted.width ?? DEFAULT_VIDEO.width },
          height: { ideal: videoWanted.height ?? DEFAULT_VIDEO.height },
          frameRate: { ideal: videoWanted.frameRate ?? DEFAULT_VIDEO.frameRate },
        },
        audio: false,
      })

      const track = stream.getVideoTracks()[0]
      const settings = track ? track.getSettings() : {}
      deviceId = settings.deviceId || target || null
      label = (track && track.label) || ''
      // 権限を取った後でないとカメラ名が空になるので、ここで一覧を取り直す
      await refreshDevices()
      const known = devices.find((d) => d.deviceId === deviceId)
      if (known && known.label) label = known.label
      writeSaved(storageKey, { deviceId, label })

      state = 'ready'
      emit()
      return stream
    } catch (e) {
      stopStream()
      error = e
      state = 'error'
      emit()
      throw e
    }
  }

  function stop() {
    stopStream()
    state = 'idle'
    emit()
  }

  /** <video> に今の映像をつなぐ。映像の大きさが決まるまで待つ（0 幅で推論すると落ちる）。 */
  async function attach(videoEl) {
    if (!videoEl || !stream) return
    videoEl.srcObject = stream
    videoEl.muted = true
    videoEl.playsInline = true
    try {
      await videoEl.play()
    } catch {
      // 自動再生が拒否されても、可視化やタップで再生される
    }
    if (videoEl.readyState >= 2 && videoEl.videoWidth > 0) return
    await new Promise((resolve) => {
      const done = () => resolve()
      videoEl.addEventListener('loadeddata', done, { once: true })
      setTimeout(done, 10000)
    })
  }

  /**
   * 使用中のカメラが抜かれたら、一覧を取り直して選び直す。
   * 展示会では USB を挿し直すことがあるので、放っておくと映像が止まったままになる。
   */
  const onDeviceChange = async () => {
    if (destroyed) return
    try {
      await refreshDevices()
      const gone = deviceId && !devices.some((d) => d.deviceId === deviceId)
      if (gone && state !== 'idle') {
        await start().catch(() => undefined)
      } else {
        emit()
      }
    } catch {
      emit()
    }
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)

  return {
    get state() {
      return state
    },
    /**
     * localStorage に保存されている選択。
     * 「選んだのに使われていない」を現場で切り分けられるよう、画面に出せるように公開する。
     */
    get saved() {
      return readSaved(storageKey)
    },
    /** どの localStorage キーを見ているか（別オリジンでの取り違えを切り分けるため）。 */
    get storageKey() {
      return storageKey
    },
    get stream() {
      return stream
    },
    get devices() {
      return devices
    },
    get deviceId() {
      return deviceId
    },
    get label() {
      return label
    },
    get error() {
      return error
    },
    get errorMessage() {
      return error ? cameraErrorMessage(error) : ''
    },
    listDevices,
    start,
    stop,
    attach,
    /** 状態が変わるたびに呼ばれる。戻り値を呼ぶと解除。 */
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    destroy() {
      destroyed = true
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
      listeners.clear()
      stopStream()
    },
  }
}
