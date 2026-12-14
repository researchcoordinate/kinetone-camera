/**
 * カメラを選び直す設定パネル。全アプリ共通。
 *
 * 常時表示にせず、小さな歯車ボタンの中に隠してある。展示会では来場者が画面に
 * 触るので、選択UIが出ていると誤操作でカメラが切り替わってしまう。
 *
 * 選んでいる間はプレビューを出す。切り替えたつもりで切り替わっていない
 * （＝また iPhone のカメラを掴んでいる）のを、その場で目視できるようにするため。
 *
 * フレームワークに依存しない素のDOMで作る（Vite の各アプリからも、ビルドの無い
 * 静的サイトからも同じものを使うため）。スタイルは kc- 接頭辞で 1 度だけ入れる。
 */

const STYLE_ID = 'kinetone-camera-settings-style'

// 字の大きさ：どの字も 20px より小さくしない（2026-12-12 本人「遠くから見にくい小さすぎる文字は
// 絶対に出ないように」）。rem はページの根の大きさで変わるので、max(20px, …) で下限を固定する。
const CSS = `
.kc-gear{position:fixed;z-index:2147483000;width:44px;height:44px;border-radius:50%;
  display:inline-flex;align-items:center;justify-content:center;cursor:pointer;
  border:1px solid rgba(255,255,255,.35);background:rgba(20,26,38,.55);color:#fff;
  font-size:20px;line-height:1;padding:0;
  /* 来場者の目を引かないよう薄く置き、操作したい人が近づいたときだけはっきりさせる */
  opacity:.35;transition:opacity .15s ease;}
.kc-gear:hover,.kc-gear:focus-visible{opacity:1;}
.kc-gear:focus-visible{outline:3px solid #ffb020;outline-offset:2px;}
.kc-gear--bottom-right{right:12px;bottom:12px;}
.kc-gear--bottom-left{left:12px;bottom:12px;}
.kc-gear--top-right{right:12px;top:12px;}
.kc-gear--top-left{left:12px;top:12px;}

.kc-backdrop{position:fixed;inset:0;z-index:2147483001;background:rgba(4,9,16,.66);
  display:flex;align-items:center;justify-content:center;padding:16px;}
.kc-backdrop[hidden]{display:none;}

.kc-panel{width:min(560px,100%);max-height:calc(100vh - 32px);overflow-y:auto;
  background:#132339;color:#fff;border:1px solid rgba(255,255,255,.16);border-radius:18px;
  padding:20px;box-shadow:0 18px 48px rgba(0,0,0,.45);
  font-family:"Hiragino Maru Gothic ProN","Hiragino Kaku Gothic ProN","Yu Gothic",YuGothic,Meiryo,sans-serif;
  display:flex;flex-direction:column;gap:14px;}
.kc-title{margin:0;font-size:max(20px,1.5rem);font-weight:800;}
.kc-note{margin:0;font-size:max(20px,1.25rem);line-height:1.6;color:#b9c9dc;}
.kc-status{margin:0;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.06);
  font-size:max(20px,1.25rem);line-height:1.6;color:#dbe6f2;white-space:pre-line;}
.kc-preview{width:100%;aspect-ratio:16/9;background:#04060f;border-radius:12px;object-fit:cover;display:block;}
.kc-list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none;}
.kc-item{display:block;width:100%;text-align:left;min-height:56px;padding:10px 14px;
  border-radius:12px;border:2px solid rgba(255,255,255,.22);background:rgba(255,255,255,.06);
  color:#fff;font:inherit;font-size:max(20px,1.35rem);font-weight:700;cursor:pointer;}
.kc-item[aria-pressed="true"]{border-color:#35d6a4;background:rgba(53,214,164,.18);}
.kc-item small{display:block;font-weight:400;font-size:max(20px,1.25rem);color:#b9c9dc;margin-top:2px;}
.kc-error{margin:0;padding:12px 14px;border-radius:12px;font-size:max(20px,1.25rem);line-height:1.6;
  border:2px solid #ff6b6b;background:rgba(255,107,107,.12);}
.kc-error[hidden]{display:none;}
.kc-actions{display:flex;justify-content:flex-end;gap:10px;}
.kc-close{min-height:52px;padding:0 24px;border-radius:999px;border:none;cursor:pointer;
  background:#ffb020;color:#2a1a00;font:inherit;font-size:max(20px,1.35rem);font-weight:800;}
`

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return
  const style = document.createElement('style')
  style.id = STYLE_ID
  style.textContent = CSS
  document.head.appendChild(style)
}

/**
 * 歯車ボタンと設定パネルを置く。
 *
 * @param {object} manager createCameraManager() の戻り値
 * @param {object} [options]
 * @param {'bottom-right'|'bottom-left'|'top-right'|'top-left'} [options.position]
 * @param {HTMLElement} [options.container]
 * @param {boolean} [options.stopOnClose]
 *   閉じたときにカメラを止める。ホーム画面のように映像の使い手がいない画面で使う
 *   （止めないとカメラのランプが点いたままになる）。
 */
export function mountCameraSettings(manager, options = {}) {
  const { position = 'bottom-right', container = document.body, stopOnClose = false } = options
  ensureStyle()

  const gear = document.createElement('button')
  gear.type = 'button'
  gear.className = `kc-gear kc-gear--${position}`
  gear.setAttribute('aria-label', 'カメラの設定')
  gear.setAttribute('aria-expanded', 'false')
  gear.textContent = '⚙'

  const backdrop = document.createElement('div')
  backdrop.className = 'kc-backdrop'
  backdrop.hidden = true
  backdrop.innerHTML = `
    <div class="kc-panel" role="dialog" aria-modal="true" aria-label="カメラの設定" tabindex="-1">
      <h2 class="kc-title">カメラの設定</h2>
      <p class="kc-note">使うカメラを選んでください。選ぶと下のプレビューが切り替わります。次回も同じカメラで開きます。</p>
      <p class="kc-status"></p>
      <video class="kc-preview" autoplay muted playsinline></video>
      <ul class="kc-list"></ul>
      <p class="kc-error" hidden></p>
      <div class="kc-actions"><button type="button" class="kc-close">閉じる</button></div>
    </div>`

  const panel = backdrop.querySelector('.kc-panel')
  const preview = backdrop.querySelector('.kc-preview')
  const list = backdrop.querySelector('.kc-list')
  const errorEl = backdrop.querySelector('.kc-error')
  const closeBtn = backdrop.querySelector('.kc-close')
  const statusEl = backdrop.querySelector('.kc-status')

  /**
   * いま使っているカメラと、保存されている選択を出す。
   * この 2 つが食い違っていると「選んだのに使われない」ように見えるので、
   * 現場で切り分けられるように必ず見せる。
   */
  const renderStatus = () => {
    const saved = manager.saved
    const lines = [
      manager.label ? `いま使用中: ${manager.label}` : 'いまカメラは開いていません',
      saved && saved.label ? `保存済み（次もこれで開きます）: ${saved.label}` : '保存された選択はありません',
    ]
    statusEl.textContent = lines.join('\n')
  }

  const showError = (message) => {
    errorEl.textContent = message || ''
    errorEl.hidden = !message
  }

  const renderList = () => {
    list.textContent = ''
    if (manager.devices.length === 0) {
      const li = document.createElement('li')
      li.className = 'kc-note'
      li.textContent = 'カメラが見つかりません。接続を確認してください。'
      list.appendChild(li)
      return
    }
    manager.devices.forEach((device, i) => {
      const li = document.createElement('li')
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'kc-item'
      button.setAttribute('aria-pressed', String(device.deviceId === manager.deviceId))
      button.textContent = device.label || `カメラ ${i + 1}`
      const saved = manager.saved
      // まだ開いていないときは「次に使う予定」を示す。何も印が付かないと
      // 選択が消えたように見えてしまう
      const mark =
        device.deviceId === manager.deviceId
          ? 'いま使っています'
          : !manager.deviceId &&
              saved &&
              (device.deviceId === saved.deviceId || device.label === saved.label)
            ? '次にこれで開きます'
            : ''
      if (mark) {
        const small = document.createElement('small')
        small.textContent = mark
        button.appendChild(small)
      }
      button.addEventListener('click', async () => {
        showError('')
        try {
          await manager.start(device.deviceId)
        } catch (e) {
          showError(manager.errorMessage)
        }
      })
      li.appendChild(button)
      list.appendChild(li)
    })
  }

  /** プレビューは本体と同じ stream を映す（カメラを二重に開かない）。 */
  const syncPreview = () => {
    if (preview.srcObject !== manager.stream) preview.srcObject = manager.stream
    if (manager.stream) void preview.play().catch(() => undefined)
  }

  const unsubscribe = manager.subscribe(() => {
    if (backdrop.hidden) return
    renderStatus()
    renderList()
    syncPreview()
    showError(manager.errorMessage)
  })

  async function open() {
    backdrop.hidden = false
    gear.setAttribute('aria-expanded', 'true')
    panel.focus()
    showError('')
    try {
      // 権限を取ってから列挙しないとカメラ名が空になり、どれを選べばよいか分からない
      await manager.listDevices()
    } catch (e) {
      showError(manager.errorMessage || 'カメラの一覧を取得できませんでした。')
    }
    renderStatus()
    renderList()
    syncPreview()
  }

  function close() {
    backdrop.hidden = true
    gear.setAttribute('aria-expanded', 'false')
    preview.srcObject = null
    if (stopOnClose) manager.stop()
    gear.focus()
  }

  gear.addEventListener('click', () => {
    if (backdrop.hidden) void open()
    else close()
  })
  closeBtn.addEventListener('click', close)
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close()
  })
  backdrop.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') close()
  })

  container.appendChild(gear)
  container.appendChild(backdrop)

  return {
    open,
    close,
    destroy() {
      unsubscribe()
      gear.remove()
      backdrop.remove()
    },
  }
}
