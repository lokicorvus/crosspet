// 设置 → 通用 → 卡图放在哪（只有 Windows 有）：外壳给的 cardFolder 状态 → 这一行写什么、按钮能不能点。
// 真正搬文件在 app/windows/src/CardFolder.cs；error 是那边的返回值
;(function (root) {
  const mb = n => Math.max(1, Math.round(n / 1e6))
  const ERRORS = {
    own: '不能放在 CrossPet 自己的文件夹里，更新或卸载时会被动到。换一个地方试试',
    occupied: '那里已经有一个同名文件夹，里面是别的东西。换一个地方试试',
    write: '那个文件夹写不进去，换一个地方试试',
    copy: '没搬成，卡图还在原来的地方。可以再试一次',
    save: '设置没存上，卡图还在原来的地方。可以再试一次',
    busy: '正在下载卡图，下完再换',
  }
  function view(f) {
    if (typeof f.moving === 'number') return { path: f.path, note: `正在搬到新位置：${f.moving}%。先别退出 CrossPet`, bad: false, change: false, reset: false, open: false }
    let note, bad = true
    if (f.error === 'space') note = f.need > 0 ? `硬盘空间不够，还差约 ${Math.max(1, Math.ceil(f.need / 1e6))} MB` : '硬盘空间不够'
    else if (f.error) note = ERRORS[f.error] || ERRORS.copy
    else if (f.missing) note = '找不到这个文件夹。硬盘没插上的话，插好再打开卡册；文件夹已经不在了，就重新选，或者恢复默认再下载'
    else { bad = false; note = f.size == null ? '' : f.size > 0 ? `现在占 ${mb(f.size)} MB。抽到哪些卡另外存着，换位置不影响` : '还没有下载卡图。约 400 MB，可以先换到别的盘再下' }
    return { path: f.path, note, bad, change: true, reset: !!f.custom, open: !f.missing }
  }
  const api = { view }
  root.CardFolder = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof window !== 'undefined' ? window : globalThis)
