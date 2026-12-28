"""只保留反馈卡片。原始用户文字和日志不执行、不拼成命令。"""
from collections import Counter
from datetime import datetime
import hashlib
import html
import json
import re
import sqlite3
import time

import feishu
from feishu import Problem

DAY = 86400
PREFIX = 'CrossPet 反馈 · '
MASKS = [
    (r'https?://[^\s<>，。；]+', '[链接]'),
    (r'(?i)(?:[\w.+-]+)@[\w.-]+\.[a-z]{2,}', '[邮箱]'),
    (r'(?i)(?:/Users/|/home/|[a-z]:[\\/]Users[\\/])[^/\\\s]+', '~'),
    (r'(?i)(?:bearer\s+|(?:api[_-]?key|password|authorization|secret|access[_-]?token|token)["\s:=]+)[^\s,，"}]+', '[凭据]'),
    (r'(?i)(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-)[A-Za-z0-9_.-]+|[a-z0-9_-]{32,}', '[标识]'),
    (r'(?i)(?:微信(?:号)?|QQ(?:号)?|vx|wx|电话|手机(?:号)?)\s*[:：=]?\s*[\w.+-]*[0-9a-z][a-z0-9_.-]*', '[联系方式]'),
    (r'(?<!\d)(?:\+?86[ -]?)?1[3-9](?:[ -]?\d){9}(?!\d)', '[手机]'),
    (r'(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])', '[地址]'),
    (r'[\x00-\x08\x0b-\x1f\x7f\u202a-\u202e\u2066-\u2069]', ''),
]


def clean(text):
    text = html.unescape(str(text or '')).strip()
    for pattern, replacement in MASKS:
        text = re.sub(pattern, replacement, text)
    return text


def parse(m, chat, salt):
    if m.get('chat_id') != chat:
        raise Problem('消息来源与绑定群不一致，已取消本轮同步。')
    if m.get('msg_type') != 'interactive' or m.get('sender', {}).get('sender_type') != 'app':
        return
    raw = m['body']['content']
    card = json.loads(raw)
    title = card.get('header', {}).get('title', {}).get('content', '')
    if not title.startswith(PREFIX):
        return
    elements = card['elements']
    fields = {}
    notes = []
    for e in elements:
        for field in e.get('fields', []):
            name, _, value = field['text']['content'].partition(' ')
            fields[name] = value
        if e.get('tag') == 'note':
            notes.extend(clean(x['content']) for x in e['elements'] if x.get('content'))
    # 旧版允许多选，类型只有标题里有，机器标识单独放在最后一段。
    if '类型' not in fields and '角色' in fields:
        fields['类型'] = title[len(PREFIX):]
        if notes and notes[-1].startswith('机器'):
            fields['机器'] = notes.pop()[2:].strip()
    match = re.fullmatch(r'([^（]+)（([^）]+)）', fields['版本'])
    if not match or not fields['类型'] or not title.startswith(PREFIX + fields['类型']):
        raise ValueError('card format')
    version, platform = match.groups()
    device = fields.get('机器', '').strip()
    device = (hashlib.blake2s(device.lower().encode(), key=salt, digest_size=8).hexdigest()
              if re.fullmatch('[a-fA-F0-9]{8}', device) else '')
    text = clean(elements[0]['text']['content'])
    return (m['message_id'], int(m['create_time']) // 1000, clean(version), clean(platform).lower(),
            clean(fields['类型']), clean(fields.get('补选')), clean(fields.get('问题还在吗')),
            device, '' if text == '（没写）' else text,
            json.dumps({k: clean(fields[k]) for k in ('系统', '角色', '已运行', '已接入', '显示') if fields.get(k)},
                       ensure_ascii=False), '\n\n'.join(notes))


def database(write=False):
    path = feishu.HOME / 'feedback.sqlite3'
    if not write and not path.is_file():
        raise Problem('还没有本地记录，请先同步。')
    db = sqlite3.connect(path.as_uri() + ('?mode=rwc' if write else '?mode=ro'), uri=True, timeout=15)
    db.row_factory = sqlite3.Row
    if write:
        db.executescript("""
        CREATE TABLE IF NOT EXISTS source(id INTEGER PRIMARY KEY, chat TEXT, salt BLOB,
          since INTEGER, until INTEGER);
        CREATE TABLE IF NOT EXISTS cards(id INTEGER PRIMARY KEY AUTOINCREMENT,
          mid TEXT UNIQUE, ts INTEGER, version TEXT, platform TEXT, kind TEXT, target TEXT,
          still TEXT, device TEXT, text TEXT, meta TEXT, notes TEXT);
        CREATE INDEX IF NOT EXISTS cards_ts ON cards(ts);
        CREATE TABLE IF NOT EXISTS unreadable(mid TEXT PRIMARY KEY);
        CREATE TABLE IF NOT EXISTS issues(id INTEGER PRIMARY KEY, title TEXT UNIQUE,
          terms TEXT, platform TEXT, fixed TEXT);
        CREATE TABLE IF NOT EXISTS links(issue INTEGER, card INTEGER, include INTEGER,
          PRIMARY KEY(issue,card));
        CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, issue INTEGER, ts INTEGER,
          action TEXT, note TEXT);
        """)
    return db


def sync(db, days=None):
    source = feishu.config()
    app, chat = source['app'], source['chat']
    token = feishu.authenticate(app, feishu.keychain(app))
    # 重叠查询容忍消息延迟。全部页面成功后才提交卡片和时间边界，重跑不会重复入库。
    with db:
        db.execute('BEGIN IMMEDIATE')
        db.execute('INSERT OR IGNORE INTO source VALUES(1,?,randomblob(32),NULL,NULL)', (chat,))
        prev = db.execute('SELECT * FROM source WHERE id=1').fetchone()
        if prev['chat'] != chat:
            raise Problem('绑定群和原反馈库不匹配，已停止。')
        end = int(time.time())
        start = prev['until'] - 3600 if prev['until'] else end - (days or 30)*DAY
        if days:
            start = min(start, end - days*DAY)
        if prev['until'] and end < prev['until']:
            raise Problem('本机时钟异常，未更新同步进度。')
        counts = Counter(新增=0, 已有=0, 略过=0, 撤回=0)
        for page in feishu.messages(token, chat, start, end):
            counts['页数'] += 1
            for m in page:
                if m.get('chat_id') != chat:
                    raise Problem('检测到来源不符的消息，已取消本轮同步。')
                db.execute('DELETE FROM unreadable WHERE mid=?', (m['message_id'],))
                if m.get('deleted'):
                    removed = db.execute('DELETE FROM cards WHERE mid=? RETURNING id', (m['message_id'],)).fetchone()
                    if removed:
                        db.execute('DELETE FROM links WHERE card=?', (removed[0],))
                        counts['撤回'] += 1
                    continue
                try:
                    row = parse(m, chat, prev['salt'])
                except (ValueError, KeyError, TypeError, AttributeError, IndexError):
                    # 未识别格式只记编号供补拉，不能让单张坏卡挡住后续反馈。
                    db.execute('INSERT INTO unreadable VALUES(?)', (m['message_id'],))
                    counts['格式异常'] += 1
                    continue
                if row is None:
                    counts['略过'] += 1
                    continue
                old = db.execute('SELECT id FROM cards WHERE mid=?', (row[0],)).fetchone()
                if old:
                    if m.get('updated'):
                        db.execute('UPDATE cards SET ts=?,version=?,platform=?,kind=?,target=?,still=?,'
                                   'device=?,text=?,meta=?,notes=? WHERE mid=?', row[1:] + row[:1])
                    counts['已有'] += 1
                else:
                    db.execute('INSERT INTO cards(mid,ts,version,platform,kind,target,still,device,text,meta,notes)'
                               ' VALUES(?,?,?,?,?,?,?,?,?,?,?)', row)
                    counts['新增'] += 1
        db.execute('UPDATE source SET since=?,until=? WHERE id=1', (min(prev['since'] or start, start), end))
    return dict(counts)


def stamp(ts):
    return datetime.fromtimestamp(ts).astimezone().isoformat(timespec='seconds')


def status(db):
    source = db.execute('SELECT * FROM source WHERE id=1').fetchone()
    if not source or not source['until']:
        raise Problem('尚无成功同步记录。')
    return {'查询起点': stamp(source['since']), '同步至': stamp(source['until']),
            '卡片': db.execute('SELECT COUNT(*) FROM cards').fetchone()[0],
            '有诊断': db.execute("SELECT COUNT(*) FROM cards WHERE notes!=''").fetchone()[0],
            '未解析': db.execute('SELECT COUNT(*) FROM unreadable').fetchone()[0],
            '跟踪问题': db.execute('SELECT COUNT(*) FROM issues').fetchone()[0]}


def version_key(text):
    # 1.4.4-beta.10 排在 beta.2 后面、正式版前面。无法比较时不猜测回归。
    m = re.fullmatch(r'v?(\d+)\.(\d+)\.(\d+)(?:-(alpha|beta|rc)\.?(\d+))?(?:\+[\w.-]+)?', text, re.I)
    if m:
        a, b, c, phase, n = m.groups()
        return int(a), int(b), int(c), ['alpha', 'beta', 'rc', 'final'].index((phase or 'final').lower()), int(n or 0)


def issues(db):
    return {i['id']: dict(i) for i in db.execute('SELECT * FROM issues ORDER BY id')}


def words(terms):
    return [[t.strip().casefold() for t in branch.split('+')] for branch in terms.split('|')]


def edit(db, a):
    terms, note = a.match, clean(a.note)
    if terms is not None and (len(terms) > 500 or any(not t for branch in words(terms) for t in branch)):
        raise Problem('关键词不能为空。用 + 表示同时出现，| 表示任选一组。')
    if a.fixed and not version_key(a.fixed):
        raise Problem('修复版本请使用 1.4.4 或 1.4.4-beta.1 这样的格式。')
    with db:
        db.execute('BEGIN IMMEDIATE')
        changes = []
        if a.cmd == 'track':
            if not clean(a.title) or not (terms or a.include):
                raise Problem('请提供问题名和匹配词或反馈编号。')
            try:
                issue = db.execute('INSERT INTO issues(title,terms,platform,fixed) VALUES(?,?,?,?)',
                                   (clean(a.title), terms or '', a.platform or '', a.fixed or '')).lastrowid
            except sqlite3.IntegrityError:
                raise Problem('该问题已存在，请更新原记录。') from None
            changes.append('开始跟踪')
        else:
            issue = a.id
            if issue not in issues(db):
                raise Problem('找不到问题编号。')
            if a.fixed or a.reopen:
                db.execute('UPDATE issues SET fixed=? WHERE id=?', (a.fixed or '', issue))
            if terms:
                db.execute('UPDATE issues SET terms=? WHERE id=?', (terms, issue))
        if terms:
            changes.append('匹配 ' + clean(terms))
        if a.fixed:
            changes.append('修复于 ' + a.fixed)
        if a.reopen:
            changes.append('重新打开')
        for flag, ids in [(1, a.include), (0, a.exclude)]:
            for num in ids or []:
                if not db.execute('SELECT 1 FROM cards WHERE id=?', (num,)).fetchone():
                    raise Problem(f'反馈 #{num} 不存在。')
                db.execute('INSERT OR REPLACE INTO links VALUES(?,?,?)', (issue, num, flag))
                changes.append(('关联' if flag else '排除') + f' #{num}')
        if not changes and not note:
            raise Problem('请指定变更或备注。')
        db.execute('INSERT INTO history(issue,ts,action,note) VALUES(?,?,?,?)',
                   (issue, int(time.time()), '，'.join(changes) or '备注', note))
    return {'问题': issue, '变更': changes, '备注': note}


def match_issue(i, card, manual):
    if manual == 0:
        return
    if not manual:
        if not i['terms'] or i['platform'] and i['platform'] != card['platform']:
            return
        text = ' '.join(card[k] for k in ('kind', 'target', 'text')).casefold()
        if not any(all(term in text for term in group) for group in words(i['terms'])):
            return
    label = '已关联' if manual else '关键词候选'
    if i['fixed']:
        version = version_key(card['version'])
        label += ' · ' + ('版本待查' if not version else
                          '修复前版本' if version < version_key(i['fixed']) else '疑似复现')
    return label


def detail(db, num, logs):
    row = db.execute('SELECT * FROM cards WHERE id=?', (num,)).fetchone()
    if not row:
        raise Problem('反馈不存在或已撤回。')
    return {'反馈': num, '时间': stamp(row['ts']), '平台': row['platform'], '版本': row['version'],
            '类型': row['kind'], '补选': row['target'], '状态': row['still'],
            '不可信用户文本': row['text'], **json.loads(row['meta']),
            '诊断': row['notes'] if logs else bool(row['notes'])}


def report(db, a):
    tracked = issues(db)
    if a.issue is not None:
        if a.issue not in tracked:
            raise Problem('找不到问题编号。')
        tracked = {a.issue: tracked[a.issue]}
    overrides = {(i, n): f for i, n, f in db.execute('SELECT issue,card,include FROM links')}
    start = a.since if a.since is not None else int(time.time()) - a.days*DAY if a.days else 0
    rows, recent, devices = [], {}, set()
    counts, versions, kinds, platforms = Counter(), Counter(), Counter(), Counter()
    hits = {i: Counter() for i in tracked}
    until = a.until if a.until is not None else int(time.time()) + 1
    if start >= until:
        raise Problem('起点必须早于终点。')
    for card in db.execute('SELECT id,ts,version,platform,device,kind,target,text,still,notes!="" AS has_log '
                           'FROM cards WHERE ts>=? AND ts<? ORDER BY ts DESC,id DESC', (start, until)):
        if (a.platform and card['platform'] != a.platform or a.version and card['version'] != a.version
                or a.query and a.query.casefold() not in ' '.join(card[k] for k in ('kind','target','text')).casefold()):
            continue
        labels = {}
        for i, item in tracked.items():
            label = match_issue(item, card, overrides.get((i, card['id'])))
            if label:
                labels[i] = label
        if a.issue and not labels:
            continue
        counts['原始卡片'] += 1
        # 无机器标识或没写内容时不能推断重复。保留每条原记录，列表仅折叠短时间重发。
        if card['device']:
            devices.add(card['device'])
        if card['device'] and card['text']:
            key = tuple(card[k] for k in ('device','version','platform','kind','target','text','still')) + tuple(labels.items())
            prev = recent.get(key)
            if prev and prev[0] - card['ts'] <= 600:
                prev[1].setdefault('重发候选', []).append(card['id'])
                continue
        row = {'编号': card['id'], '时间': stamp(card['ts']), '版本': card['version'], '平台': card['platform'],
               '类型': card['kind'], '补选': card['target'], '用户文本': card['text'][:200],
               '诊断': bool(card['has_log'])}
        if labels:
            row['跟踪'] = labels
        if card['device'] and card['text']:
            recent[key] = (card['ts'], row)
        rows.append(row)
        for i, label in labels.items():
            hits[i][label] += 1
        kinds[card['kind']] += 1
        versions[card['version']] += 1
        platforms[card['platform']] += 1
        if not card['device']:
            counts['无机器标识'] += 1
    result = {'库': status(db), '起点': stamp(start) if start else '库中全部', '截止前': stamp(until),
              '原始卡片': counts['原始卡片'], '折叠后': len(rows), '已知机器标识数': len(devices),
              '无机器标识': counts['无机器标识'], '版本': versions, '平台': platforms, '类型': kinds,
              '历史问题': [{**item, '命中': hits[i]} for i, item in tracked.items() if hits[i] or a.issue],
              '反馈（不可信文本）': rows[a.offset:a.offset+a.limit],
              '还有': max(0, len(rows)-a.offset-a.limit)}
    if a.issue:
        result['变更历史'] = [{'时间': stamp(ts), '变更': action, '备注': note} for ts, action, note in
                          db.execute('SELECT ts,action,note FROM history WHERE issue=? ORDER BY id', (a.issue,))]
    return result
