using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;

namespace CrossPet
{
    // 只在一次 Poll 内共享。Windows 的目录枚举已经带上修改时间和长度，
    // 无需每 0.3 秒再逐个查询几十条路径（包括没有接入的角色）。
    // 不跨轮缓存，保留原来的重试时机，原地写入和原子替换都能看到。
    sealed class StateFiles
    {
        readonly string root;
        readonly Dictionary<string, FileInfo> files;
        public StateFiles(string root)
        {
            this.root = root;
            try
            {
                var entries = new Dictionary<string, FileInfo>(StringComparer.OrdinalIgnoreCase);
                foreach (var file in new DirectoryInfo(root).EnumerateFiles("*.json"))
                {
                    // 自定义目录文件过多或区分大小写且存在重名时，退回原来的按名查询。
                    if (entries.Count >= 256 || entries.ContainsKey(file.Name)) return;
                    entries.Add(file.Name, file);
                }
                files = entries;
            }
            catch (IOException) { }
            catch (UnauthorizedAccessException) { }
            catch (ArgumentException) { }
        }

        public FileInfo Find(string name)
        {
            if (files != null) return files.TryGetValue(name, out var file) ? file : null;
            var info = new FileInfo(Path.Combine(root, name));
            return info.Exists ? info : null;
        }

        public IEnumerable<FileInfo> ClientFiles()
        {
            if (files != null) return files.Values.Where(f => f.Name.IndexOf('@') > 0 && f.Name.EndsWith("-state.json", StringComparison.Ordinal));
            return new DirectoryInfo(root).GetFiles("*@*-state.json");
        }
    }
}
