using System;
using System.Collections.Generic;
using System.IO;

namespace CrossPet
{
    static class CharacterFolders
    {
        // 内置 ID 优先，避免把旧版本残留的同名副本当成自定义角色。
        public static Dictionary<string, string> Index(string bundled, string custom)
        {
            var result = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
            foreach (var root in new[] { bundled, custom })
            {
                if (!Directory.Exists(root)) continue;
                foreach (var dir in Directory.GetDirectories(root))
                {
                    var id = Path.GetFileName(dir);
                    if (!result.ContainsKey(id)) result.Add(id, dir);
                }
            }
            return result;
        }
    }
}
