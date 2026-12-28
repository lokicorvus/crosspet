// 设置 → 通用 → 皮肤放在哪（只有 Windows 有）：外壳给的 skinFolder 状态 → 这一行写什么、按钮能不能点。
// 真正搬文件在 app/windows/src/DataFolder.cs；error 是那边的返回值。卡图的那行在 card-folder.js
;(function (root) {
  const mb = n => Math.max(1, Math.round(n / 1e6))
  const ERRORS = {
    own: '不能放在 CrossPet 自己的文件夹里，更新或卸载时会被动到。换一个地方试试',
    occupied: '那里已经有一个同名文件夹，里面是别的东西。换一个地方试试',
    used: '那里已经有一份皮肤。先点「恢复默认」，再选那里，就会接上那一份',
    write: '那个文件夹写不进去，换一个地方试试',
    copy: '没搬成，还在原来的地方。可以再试一次',
    save: '设置没存上，还在原来的地方。可以再试一次',
    busy: '正在下载皮肤，下完再换',
  }
  const spaceNote = need => need > 0 ? `硬盘空间不够，还差约 ${Math.max(1, Math.ceil(need / 1e6))} MB` : '硬盘空间不够'
  function skin(f) {
    if (typeof f.moving === 'number') return { path: f.path, note: `正在搬到新位置：${f.moving}%。先别退出 CrossPet`, bad: false, change: false, reset: false, open: false }
    let note, bad = true
    if (f.error === 'space') note = spaceNote(f.need)
    else if (f.error) note = ERRORS[f.error] || ERRORS.copy
    else if (f.away) note = '找不到这个文件夹（硬盘没插上？），先用默认位置的。插好后重开 CrossPet，就会接回来'
    else { bad = false; note = f.size == null ? '' : `现在占 ${mb(f.size)} MB。角色立绘和下载的皮肤都在这里` }
    return { path: f.path, note, bad, change: true, reset: !!f.custom, open: true }
  }
  const api = { skin }
  root.DataFolder = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
