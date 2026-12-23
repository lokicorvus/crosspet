// 社区创作草稿只用当前窗口的内存，只在点提交后发送。用户选择的图片和文字不进卡册存档、日志或反馈通道。
;(function (root) {
  const PROMPT = ['请生成一张竖图，宽高比为 2:3，', '尺寸为 1024 × 1536 像素。']

  const LIMIT = 10

  function checkSize(width, height) {
    if (!(width > 0 && height > 0) || 3 * width !== 2 * height) return '请选择宽高比为 2:3 的竖图。'
    return ''
  }

  // 按选择顺序逐张解码，出错的图不占名额。加满后不再读取剩余文件。
  async function addImages(images, files, read) {
    const issues = new Set()
    for (const file of files) {
      if (images.length >= LIMIT) {
        issues.add('多出的图片未加入，最多 10 张。')
        break
      }
      if (file.size > 20 * 1024 * 1024) { issues.add('单张图片不能超过 20 MB。'); continue }
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        issues.add('请选择 PNG、JPG 或 WebP 图片。')
        continue
      }
      const url = URL.createObjectURL(file)
      let accepted = false
      try {
        const { width, height } = await read(url)
        const issue = width * height > 32000000 ? '请检查图片格式和比例，单张最多 3200 万像素。' : checkSize(width, height)
        if (issue) { issues.add(issue); continue }
        images.push({ file, url, width, height })
        accepted = true
      } catch {
        issues.add('无法读取图片，请换一张。')
      } finally {
        if (!accepted) URL.revokeObjectURL(url)
      }
    }
    return [...issues]
  }

  function removeImage(images, index) {
    const item = images[index]
    if (!item) return
    URL.revokeObjectURL(item.url)
    images.splice(index, 1)
  }

  // 只拦截明显的推广和联系地址。投稿开放后，图片、署名和授权仍须复核。
  function checkDraft({ images, author, note }) {
    if (!images.length) return ['chooseArt', '请先选择卡面。']
    if (images.length > LIMIT) return ['removeArt', '每次最多 10 张，请先移除部分图片。']
    if (!author.trim()) return ['creatorName', '请填写创作者署名。']
    for (const [key, text] of [['creatorName', author], ['workNote', note]]) {
      if (/(?:https?:\/\/|www\.|\S+@\S+\.\S+|(?:微信号|微信群|QQ群|加微|加群)\s*[:：]?\s*[\w-]{4,})/i.test(text.normalize('NFKC'))) {
        return [key, '请去掉链接和联系方式。']
      }
    }
    return null
  }

  function mount(canOpen) {
    const el = id => document.getElementById(id)
    const dialog = el('createDialog'), box = el('promptText'), copy = el('copyPrompt')
    const form = el('submissionForm'), picker = el('submissionFile'), choose = el('chooseArt')
    const error = el('submissionError')
    const images = [], thumbs = el('thumbs')
    let page = 'intro', selected = 0, loading = false, copyRound = 0, copyTimer

    const send = el('submitFeishu'), status = el('sendStatus'), edit = el('editSubmission')
    const warmStatus = el('warmStatus')
    let pair = null, batch = null, sending = false, sent = false
    let warming = null, waiting = null
    function stopWarmup() {
      warming?.cancel()
      warming = null
      warmStatus.textContent = ''
    }
    function startWarmup() {
      if (warming || pair !== 'public') return
      const request = warming = CardsSubmit.warmup(pair)
      warmStatus.textContent = '正在唤醒收稿服务…'
      function done(message) {
        if (request !== warming) return
        warming = null
        warmStatus.textContent = message
      }
      // 选图、预览不等网络。提交时再次确认服务是否开放。
      request.ready.then(() => done('收稿服务已连接'), () => done('提交时将重新连接'))
    }
    function configure(value) {
      if ((value !== 'public' && !CardsSubmit.localTarget(value)) || sending) return
      if (pair !== value) stopWarmup()
      pair = value
      el('localNoticeText').textContent = value === 'public'
        ? '每天限 20 张。原图、署名和备注经 Render 新加坡转交飞书，使用随机标识和网络地址限流。'
        : '本机联调 · 点提交后，原图、署名和备注将发送到作者的飞书收稿表。'
      el('createGo').querySelector('span').textContent = '去投稿'
      send.disabled = sent
    }
    configure(CardsSubmit.browserPair() || 'public')
    function dirty() {
      batch = null
      status.textContent = ''
    }
    function lock(on) {
      sending = on
      el('createClose').disabled = el('submitBack').disabled = edit.disabled = on
      send.disabled = !pair || sent || on
      send.textContent = on ? '正在提交…' : sent ? '已提交' : '提交到飞书'
    }
    function clearSent() {
      if (!sent) return
      sent = false
      while (images.length) removeImage(images, 0)
      form.reset()
      el('reviewAuthor').textContent = el('reviewNote').textContent = ''
      edit.textContent = '继续编辑'
      dirty()
      renderImages(0)
      lock(false)
    }
    send.onclick = async () => {
      if (!pair || sending || sent || page !== 'review' || !dialog.open || !images.length) return
      const draft = {images: images.slice(), author: el('creatorName').value.trim(), note: el('workNote').value.trim()}
      if (checkDraft(draft)) return
      // 网络超时重试同一批次；修改图片、署名或备注之后才分配新的批次号。
      batch ||= crypto.randomUUID()
      status.classList.remove('received')
      status.textContent = ''
      let current = 0
      lock(true)
      if (pair === 'public') waiting = new AbortController()
      try {
        await CardsSubmit.submit(pair, draft, batch, undefined, (step, i, n) => {
          const waking = step === 'wake' || step === 'wakeRetry'
          if (!waking) waiting = null
          edit.disabled = !waking
          edit.textContent = waking ? '取消等待' : '继续编辑'
          current = step === 'image' || step === 'check' ? i : 0
          status.classList.add('sending')
          const label = {
            wake:'正在唤醒收稿服务，首次可能要等约一分钟。',
            wakeRetry:'正在唤醒收稿服务，自动重试',
            prepare:'正在读取卡面…', start:'正在登记投稿…',
            image:'正在上传卡面', check:'正在等待卡面检查结果',
            resume:'正在恢复投稿，自动重试',
            finish:'正在写入飞书，请勿关闭卡册。'
          }[step]
          status.textContent = n ? Lang.t(label) + ' ' + i + ' / ' + n : label
        }, {warmup:warming, signal:waiting?.signal})
        sent = true
        status.classList.add('received')
        status.textContent = Lang.t('已收到，等待逐张审核。') + '  ' + batch.slice(0,8)
      } catch (e) {
        const messages = {
          cancelled:'已取消等待，投稿内容还在本机。',
          wakeTimeout:'收稿服务暂时连不上，尚未发送投稿。请稍后重试。',
          busy:'收稿服务正忙，请稍后重试。', limit:'投稿过于频繁，请稍后重试。',
          quota:'免费额度即将用完，已暂停收稿。', paused:'当前暂停收稿，请保留原图，稍后再试。',
          daily:'这批会超过每天 20 张的上限，请减少图片或明天再试。',
          network:'当前网络今日投稿量已达上限，请明天再试。',
          capacity:'收稿表即将满，已暂停收稿。',
          advert:'图片包含二维码或推广信息，请检查后重新投稿。',
          screen:'暂时无法检查图片，请稍后重试。',
          duplicate:'图片重复或近期已投稿，请移除重复图片。',
          closed:'收稿服务尚未开放。', restart:'上传已中断，请点提交重试。',
          batch:'本批图片发生变化，请重新选择。',
          size:'单张图片不能超过 20 MB。', image:'请检查图片格式和比例，单张最多 3200 万像素。',
          text:'请检查署名和备注，去掉链接和联系方式。'
        }
        const message = messages[e.message] || '尚未收到提交回执，请重试。本批内容已保留。'
        status.textContent = current ? current + ' / ' + images.length + ' · ' + Lang.t(message) : message
      } finally {
        waiting = null
        stopWarmup()
        edit.textContent = sent ? '再投一批' : '继续编辑'
        status.classList.remove('sending')
        lock(false)
      }
    }
    dialog.oncancel = e => { if (sending) e.preventDefault() }

    function showPrompt() {
      // 只加高亮，不把换行、按钮或说明复制进提示词。
      box.replaceChildren()
      for (const line of PROMPT) {
        const span = document.createElement('span')
        const parts = Lang.t(line).split(/(2:3|1024 × 1536)/)
        for (let i = 0; i < parts.length; i++) {
          if (i % 2) span.append(Object.assign(document.createElement('b'), { textContent: parts[i] }))
          else span.append(parts[i])
        }
        box.append(span)
      }
    }
    function selectText() {
      const range = document.createRange(), selected = getSelection()
      range.selectNodeContents(box)
      selected.removeAllRanges()
      selected.addRange(range)
    }
    function resetCopy() {
      ++copyRound
      clearTimeout(copyTimer)
      copy.classList.remove('copied')
      el('copyLabel').textContent = '复制提示词'
      el('copyNotice').textContent = ''
      if (box.contains(getSelection()?.anchorNode)) getSelection().removeAllRanges()
    }
    box.onclick = () => { if (getSelection().isCollapsed) selectText() }
    box.onkeydown = e => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectText() }
    }
    copy.onclick = async () => {
      resetCopy()
      const round = copyRound
      try {
        await navigator.clipboard.writeText(box.textContent)
      } catch {
        if (round !== copyRound || !dialog.open) return
        box.focus()
        selectText()
        let copied = false
        try { copied = document.execCommand('copy') } catch {}
        if (!copied) {
          el('copyNotice').textContent = /Mac/i.test(navigator.platform) ? '文字已选中，请按 ⌘C 复制。' : '文字已选中，请按 Ctrl+C 复制。'
          return
        }
        getSelection().removeAllRanges()
        copy.focus()
      }
      if (round !== copyRound || !dialog.open) return
      copy.classList.add('copied')
      el('copyLabel').textContent = '已复制'
      copyTimer = setTimeout(resetCopy, 2000)
    }

    function show(next) {
      const intro = next === 'intro', review = next === 'review'
      page = next
      resetCopy()
      dialog.classList.toggle('submitting', !intro)
      dialog.setAttribute('aria-labelledby', intro ? 'createTitle' : 'submissionTitle')
      dialog.setAttribute('aria-describedby', intro ? 'createInvite promptText' : 'localNotice')
      el('createIntro').classList.toggle('hidden', !intro)
      el('submission').classList.toggle('hidden', intro)
      el('submissionTitle').textContent = review ? '投稿预览' : '社区投稿'
      form.classList.toggle('hidden', review)
      el('submissionReview').classList.toggle('hidden', !review)
      controls()
      if (intro) showPrompt()
      if (!dialog.open) dialog.showModal()
      dialog.scrollTop = 0
      ;(intro ? copy : el('submissionTitle')).focus({ preventScroll: true })
    }
    el('createEntry').onclick = () => {
      if (dialog.open || !canOpen()) return
      document.documentElement.classList.add('creatingCard')
      show('intro')
    }
    el('createGo').onclick = () => { show('edit'); startWarmup() }
    el('submitBack').onclick = () => {
      if (page === 'edit') stopWarmup()
      clearSent()
      show(page === 'review' ? 'edit' : 'intro')
    }
    edit.onclick = () => {
      if (waiting) {
        waiting.abort()
        stopWarmup()
        return
      }
      clearSent()
      show('edit')
    }
    el('createClose').onclick = () => dialog.close()
    dialog.onclick = e => { if (e.target === dialog && !sending) dialog.close() }
    dialog.onclose = () => {
      stopWarmup()
      clearSent()
      resetCopy()
      document.documentElement.classList.remove('creatingCard')
      el('createEntry').focus({ preventScroll: true })
    }

    function selectImage(index) {
      selected = index
      const item = images[selected], displayed = el('artPreview')
      if (item) displayed.src = item.url
      else displayed.removeAttribute('src')
      displayed.classList.toggle('hidden', !item)
      choose.classList.toggle('hidden', !!item)
      el('imageDetails').textContent = item
        ? (selected + 1) + ' / ' + images.length + '　·　' + item.width + ' × ' + item.height
        : '2:3 竖图 · 1024 × 1536'
      Array.from(thumbs.querySelectorAll('button')).forEach((b, i) => b.setAttribute('aria-pressed', String(i === selected)))
    }
    function controls() {
      const review = page === 'review'
      el('artCount').textContent = images.length + ' / ' + LIMIT
      el('addArt').classList.toggle('hidden', review)
      el('removeArt').classList.toggle('hidden', review || !images.length)
      el('addArt').disabled = loading || images.length >= LIMIT
      el('removeArt').disabled = choose.disabled = el('previewBatch').disabled = loading
    }
    function renderImages(index) {
      thumbs.replaceChildren()
      if (!images.length) {
        const hint = document.createElement('p')
        hint.textContent = '一次最多选 10 张，共用一个署名和一条备注。'
        thumbs.append(hint)
      }
      images.forEach(({ url }, i) => {
        const b = document.createElement('button'), thumb = new Image()
        b.type = 'button'
        b.setAttribute('aria-label', Lang.t('卡面') + ' ' + (i + 1))
        thumb.alt = ''
        thumb.draggable = false
        thumb.src = url
        b.append(thumb)
        b.onclick = () => selectImage(i)
        thumbs.append(b)
      })
      selectImage(index)
      controls()
    }
    async function chooseFiles(files) {
      if (!files.length || !dialog.open || page !== 'edit' || loading) return
      const before = images.length
      loading = true
      controls()
      error.textContent = '正在读取图片…'
      try {
        const issues = await addImages(images, Array.from(files), async url => {
          const probe = new Image()
          probe.src = url
          await probe.decode()
          return { width: probe.naturalWidth, height: probe.naturalHeight }
        })
        error.textContent = issues.map(s => Lang.t(s)).join(' ')
      } finally {
        loading = false
        if (images.length > before) dirty()
        renderImages(images.length > before ? before : selected)
      }
    }
    choose.onclick = el('addArt').onclick = () => picker.click()
    picker.onchange = () => { chooseFiles(picker.files); picker.value = '' }
    el('removeArt').onclick = () => {
      if (loading || page !== 'edit') return
      removeImage(images, selected)
      dirty()
      error.textContent = ''
      renderImages(Math.max(0, Math.min(selected, images.length - 1)))
      if (!images.length) choose.focus()
    }

    // 整个投稿面板接受拖入。拖错位置时不能让浏览器打开文件、顶掉卡册。
    const panel = el('submission')
    for (const type of ['dragover', 'drop']) document.addEventListener(type, e => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault()
    })
    panel.ondragover = e => {
      if (page === 'edit' && e.dataTransfer.types.includes('Files')) {
        e.preventDefault()
        el('artBoard').classList.add('dragging')
      }
    }
    panel.ondragleave = e => {
      if (!panel.contains(e.relatedTarget)) el('artBoard').classList.remove('dragging')
    }
    panel.ondrop = e => {
      e.preventDefault()
      el('artBoard').classList.remove('dragging')
      chooseFiles(e.dataTransfer.files)
    }
    renderImages(0)

    form.oninput = () => { dirty(); error.textContent = '' }
    form.onsubmit = e => {
      e.preventDefault()
      if (loading || page !== 'edit') return
      const draft = {
        images, author: el('creatorName').value.trim(),
        note: el('workNote').value.trim()
      }
      const issue = checkDraft(draft)
      if (issue) {
        error.textContent = issue[1]
        el(issue[0]).focus()
        return
      }
      error.textContent = ''
      el('reviewAuthor').textContent = draft.author
      el('reviewNote').textContent = draft.note || '—'
      show('review')
    }
    return configure
  }
  const api = { mount, checkSize, checkDraft, addImages, removeImage, PROMPT, LIMIT }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.CardsCommunity = api
})(globalThis)
