// 已聚焦节点即使移动到同一个父节点也可能触发 change/blur。调序时只移动它的兄弟。
;(function(root) {
  function keyed(parent, rows, keyOf, create, update) {
    const old = new Map(Array.from(parent.children, node => [node.dataset.key, node]))
    const next = rows.map(row => {
      const key = keyOf(row)
      const node = old.get(key) || create(row)
      old.delete(key)
      node.dataset.key = key
      update(node, row)
      return node
    })
    for (const node of old.values()) {
      // 程序隐藏字段或卸载实例不是用户提交意图。
      for (const field of node.querySelectorAll('input,textarea,select')) field.onchange = null
      node.remove()
    }
    const focus = next.find(node => node.contains(document.activeElement))
    let after = null
    for (let i=next.length-1; i>=0; i--) {
      const node=next[i]
      if (node!==focus && (node.parentNode!==parent || node.nextSibling!==after)) parent.insertBefore(node,after)
      after=node
    }
    if (focus) {
      // 若有旧兄弟尚在焦点前面，再把它们移动到焦点之后。
      let before=focus
      for (let i=next.indexOf(focus)+1; i<next.length; i++) {
        if (before.nextSibling!==next[i]) parent.insertBefore(next[i],before.nextSibling)
        before=next[i]
      }
    }
  }
  function setText(node, value) {
    if (node.textContent!==value) node.textContent=value
  }
  root.PluginFields={keyed,setText}
})(window)
