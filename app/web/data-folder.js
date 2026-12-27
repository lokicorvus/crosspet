// 设置 → 通用 → 皮肤放在哪、网页缓存放在哪（只有 Windows 有）：外壳给的 skinFolder / webFolder 状态 → 这一行写什么、按钮能不能点。
// 真正搬文件在 app/windows/src/DataFolder.cs；error 是那边的返回值。卡图的那行在 card-folder.js
;(function (root) {
  const mb = n => Math.max(1, Math.round(n / 1e6))
  const ERRORS = {
    own: '不能放在 CrossPet 自己的文件夹里，更新或卸载时会被动到。换一个地方试试',
    occupied: '那里已经有一个同名文件夹，里面是别的东西。换一个地方试试',
    write: '那个文件夹写不进去，换一个地方试试',
    copy: '没搬成，还在原来的地方。可以再试一次',
    save: '设置没存上，还在原来的地方。可以再试一次',
    busy: '正在下载皮肤，下完再换',
    missing: '找不到原来选的文件夹（硬盘没插上？），已经换回默认位置。下载过的皮肤要重新下载',
  }
  const spaceNote = need => need > 0 ? `硬盘空间不够，还差约 ${Math.max(1, Math.ceil(need / 1e6))} MB` : '硬盘空间不够'
  function skin(f) {
    if (typeof f.moving === 'number') return { path: f.path, note: `正在搬到新位置：${f.moving}%。先别退出 CrossPet`, bad: false, change: false, reset: false, open: false }
    let note, bad = true
    if (f.error === 'space') note = spaceNote(f.need)
    else if (f.error) note = ERRORS[f.error] || ERRORS.copy
    else { bad = false; note = f.size == null ? '' : `现在占 ${mb(f.size)} MB。角色立绘和下载的皮肤都在这里` }
    return { path: f.path, note, bad, change: true, reset: !!f.custom, open: true }
  }
  function web(f) {
    if (f.pending) return { path: f.path, note: `重开 CrossPet 后搬到：${f.pending}`, bad: false, change: true, reset: false, open: true, restart: true }
    let note, bad = true
    if (f.error === 'space') note = spaceNote(f.need)
    else if (f.error) note = ERRORS[f.error] || ERRORS.copy
    else { bad = false; note = f.size == null ? '' : `现在占 ${mb(f.size)} MB。换位置要重开 CrossPet，小本子和卡册的进度会一起搬` }
    return { path: f.path, note, bad, change: true, reset: !!f.custom, open: true, restart: false }
  }
  const api = { skin, web }
  root.DataFolder = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
