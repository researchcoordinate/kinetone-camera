/** 既定の画質。USB 2.0 バスパワーのカメラで開ける範囲に収めてある。 */
export declare const DEFAULT_VIDEO: Readonly<{ width: number; height: number; frameRate: number }>

/**
 * 選んだカメラを覚えておく場所。全アプリで共通。
 * ホーム画面で 1 回選べば、どのゲームでもそのカメラで開く。
 */
export declare const CAMERA_STORAGE_KEY: string

/** 失敗の理由を、現場の人が次の行動を取れる日本語にする。 */
export declare function cameraErrorMessage(error: unknown): string

/** 保存しておく選択。deviceId は権限のリセットで変わるので label も持つ。 */
export interface CameraSelection {
  deviceId: string | null
  label: string
}

/**
 * どのカメラを使うかを決める。
 * 保存した deviceId → 保存した label → iPhone/FaceTime/連携カメラ以外 → 先頭。
 */
export declare function pickDevice(
  devices: MediaDeviceInfo[],
  saved?: Partial<CameraSelection> | null,
): MediaDeviceInfo | null

export type CameraState = 'idle' | 'starting' | 'ready' | 'error'

export interface CameraSnapshot {
  state: CameraState
  stream: MediaStream | null
  devices: MediaDeviceInfo[]
  deviceId: string | null
  label: string
  error: unknown
  /** error を日本語にしたもの。error が無いときは空文字。 */
  errorMessage: string
}

export interface CameraManager extends CameraSnapshot {
  /** localStorage に保存されている選択（まだ開いていなくても分かる）。 */
  readonly saved: CameraSelection | null
  /** どの localStorage キーを見ているか。 */
  readonly storageKey: string
  /** 権限を取ってから列挙する（権限前は label が空になるため）。 */
  listDevices(): Promise<MediaDeviceInfo[]>
  /** 省略すると、保存した選択と優先順から決める。 */
  start(deviceId?: string): Promise<MediaStream>
  stop(): void
  /** <video> につないで、映像の大きさが決まるまで待つ。 */
  attach(video: HTMLVideoElement): Promise<void>
  /** 状態が変わるたびに呼ばれる。戻り値を呼ぶと解除。 */
  subscribe(listener: (snapshot: CameraSnapshot) => void): () => void
  destroy(): void
}

export interface CameraManagerOptions {
  /** 選んだカメラを覚えておく localStorage のキー。既定は全アプリ共通の CAMERA_STORAGE_KEY。 */
  storageKey?: string
  /** 要求する画質。exact ではなく ideal で渡される。 */
  video?: { width?: number; height?: number; frameRate?: number }
  onChange?: (snapshot: CameraSnapshot) => void
}

export declare function createCameraManager(options?: CameraManagerOptions): CameraManager

export interface CameraSettingsOptions {
  position?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left'
  container?: HTMLElement
  /** 閉じたときにカメラを止める。映像の使い手がいない画面（ホーム）で使う。 */
  stopOnClose?: boolean
}

export interface CameraSettings {
  open(): Promise<void>
  close(): void
  destroy(): void
}

/** 小さな歯車ボタンと、プレビュー付きの選択パネルを置く。 */
export declare function mountCameraSettings(
  manager: CameraManager,
  options?: CameraSettingsOptions,
): CameraSettings
