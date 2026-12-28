"""python3 -I tools/feedback --help"""
import argparse
from contextlib import closing
from datetime import datetime
import json
import os
import sqlite3
import sys

import feishu
import inbox


def timestamp(value):
    return int(datetime.fromisoformat(value).timestamp())


def positive(value):
    n = int(value)
    if n <= 0:
        raise ValueError()
    return n


def cli():
    parser = argparse.ArgumentParser(description='CrossPet 飞书反馈，默认只展示脱敏摘要')
    commands = parser.add_subparsers(dest='cmd', required=True)
    setup = commands.add_parser('setup', help='一次性连接本机钥匙串')
    setup.add_argument('--app-id', required=True)
    setup.add_argument('--group', required=True)
    commands.add_parser('status', help='本机数据覆盖范围和同步状态')
    sync = commands.add_parser('sync', help='增量同步，首次默认 30 天')
    sync.add_argument('--days', type=positive, help='向前补拉或重查天数')
    report = commands.add_parser('report', help='按时间、版本、词语、历史问题查询')
    report.add_argument('--refresh', action='store_true', help='先增量同步')
    span = report.add_mutually_exclusive_group()
    span.add_argument('--days', type=positive)
    span.add_argument('--since', type=timestamp, help='含起点，本地时间 YYYY-MM-DD 或 ISO 8601')
    report.add_argument('--until', type=timestamp, help='不含终点')
    report.add_argument('--version')
    report.add_argument('--platform')
    report.add_argument('--query')
    report.add_argument('--issue', type=positive, help='包含问题的历次变更和匹配卡片')
    report.add_argument('--limit', type=positive, default=30)
    report.add_argument('--offset', type=int, default=0)
    show = commands.add_parser('show', help='单条反馈的脱敏全文')
    show.add_argument('id', type=positive)
    show.add_argument('--logs', action='store_true', help='同时显示诊断')
    commands.add_parser('issues', help='列出所有本地问题')
    new = commands.add_parser('track', help='新增历史问题')
    new.add_argument('title')
    new.add_argument('--platform')
    update = commands.add_parser('mark', help='记录修复、重开、关联、排除或备注')
    update.add_argument('id', type=positive)
    for p in (new, update):
        p.add_argument('--match', help='正文、类型、补选匹配，+ 表示同时出现，| 表示或')
        p.add_argument('--include', type=positive, nargs='+')
        p.add_argument('--exclude', type=positive, nargs='+')
        p.add_argument('--note', default='')
        state = p.add_mutually_exclusive_group()
        state.add_argument('--fixed', help='首次包含修复的版本')
        state.add_argument('--reopen', action='store_true')
    schedule = commands.add_parser('hourly', help='macOS 每小时同步')
    schedule.add_argument('action', choices=['on', 'off', 'status'])
    return parser


def run(a):
    if a.cmd == 'setup':
        feishu.setup(a.app_id, a.group)
        return '反馈应用和群权限已验证。'
    if a.cmd == 'hourly':
        import hourly
        return hourly.manage(a.action)
    refresh = a.cmd == 'sync' or getattr(a, 'refresh', False)
    if refresh:
        feishu.config()
    with closing(inbox.database(refresh or a.cmd in ('track', 'mark'))) as db:
        if refresh:
            result = inbox.sync(db, a.days if a.cmd == 'sync' else None)
            if a.cmd == 'sync':
                return {**result, **inbox.status(db)}
        if a.cmd == 'status':
            return inbox.status(db)
        if a.cmd == 'report':
            if a.offset < 0:
                raise feishu.Problem('起始条数不能为负。')
            return inbox.report(db, a)
        if a.cmd == 'show':
            return inbox.detail(db, a.id, a.logs)
        if a.cmd == 'issues':
            return list(inbox.issues(db).values())
        return inbox.edit(db, a)


if __name__ == '__main__':
    os.umask(0o077)
    try:
        print(json.dumps(run(cli().parse_args()), ensure_ascii=False))
    except feishu.Problem as e:
        sys.exit(str(e))
    except (OSError, sqlite3.Error, ValueError, KeyError) as e:
        sys.exit(f'本次操作未完成（{type(e).__name__}），请检查本机目录、配置和数据库权限。')
    except KeyboardInterrupt:
        sys.exit('已取消。')
