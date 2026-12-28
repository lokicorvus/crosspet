using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using CrossPet;

/// 导入存档的文件部分：断电接着做、写失败恢复、备份。和 tests/SaveFileProbe.swift 对着
static class SaveFileTests
{
    static object Plain(JsonElement e) => e.ValueKind == JsonValueKind.Object ? e.EnumerateObject().ToDictionary(p => p.Name, p => Plain(p.Value))
        : e.ValueKind == JsonValueKind.Number ? e.GetInt32() : (object)e.ToString();
    static Dictionary<string, object> Read(string f)
    {
        try { return Plain(JsonDocument.Parse(File.ReadAllText(f)).RootElement) as Dictionary<string, object>; } catch { return null; }
    }
    static void Write(string f, object o) { Directory.CreateDirectory(Path.GetDirectoryName(f)); File.WriteAllText(f, JsonSerializer.Serialize(o)); }
    static Dictionary<string, object> N(int n) => new Dictionary<string, object> { ["n"] = n };

    public static void Run(Action<string, bool> check)
    {
        var top = Path.Combine(Path.GetTempPath(), "crosspet-save-" + Guid.NewGuid().ToString("N"));
        try { All(check, top); } finally { try { Directory.Delete(top, true); } catch { } }
    }
    static void All(Action<string, bool> check, string top)
    {
        SaveFile At(string name, Action<string, object> write = null) { var d = Path.Combine(top, name); Directory.CreateDirectory(d); return new SaveFile(d, Read, write ?? Write); }
        int? Num(SaveFile f, string part) => Read(f.FileOf(part))?["n"] as int?;
        var next = new Dictionary<string, object> { ["notebook"] = N(2), ["cards"] = N(2), ["friendship"] = N(2), ["names"] = new Dictionary<string, object> { ["gpt"] = "小G" } };

        var a = At("a");
        Write(a.FileOf("notebook"), N(1));
        var packed = a.Pack("1.4.6", N(0), N(0));
        check("存档：打包，有的带上、没有的不带", packed["notebook"] is Dictionary<string, object> && !packed.ContainsKey("cards") && (int)packed["v"] == 1);
        check("存档：没有待导入的", a.Apply() == null && a.Stamp == null);
        a.Stage(next, "x");
        check("存档：只写了待导入，三份还没动", Num(a, "notebook") == 1);
        var done = a.Apply();   // 等于断电后重启接着做
        check("存档：接着做完", done["names"] is Dictionary<string, object> && SaveFile.Parts.All(p => Num(a, p) == 2) && a.Stamp == "x" && !File.Exists(a.Pending));
        Write(a.FileOf("notebook"), N(3)); a.Stage(next, "x");
        check("存档：做完没删掉的不会再导一遍", a.Apply() == null && Num(a, "notebook") == 3 && !File.Exists(a.Pending));
        var threw = false; try { a.Stage(N(1), "y"); } catch (InvalidDataException) { threw = true; }
        check("存档：缺一部分不收", threw);
        File.WriteAllText(a.Pending, "{");
        check("存档：待导入的坏了，删掉、不动", a.Apply() == null && Num(a, "notebook") == 3 && !File.Exists(a.Pending));

        var b = At("b", (f, o) => { if (Path.GetFileName(f) == "friendship.json") throw new IOException("磁盘满了"); Write(f, o); });
        Write(b.FileOf("notebook"), N(1)); b.Stage(next, "x");
        threw = false; try { b.Apply(); } catch (IOException) { threw = true; }
        check("存档：写到一半失败，恢复原样", threw && Num(b, "notebook") == 1 && !File.Exists(b.FileOf("cards")) && b.Stamp == null && !File.Exists(b.Pending));

        var c = At("c");
        Write(Path.Combine(c.Backups, "我的.json"), N(0));
        for (var i = 0; i < 7; i++) c.Backup(N(i), new DateTime(2026, 12, 25, 10, 0, i));
        var left = Directory.GetFiles(c.Backups).OrderBy(f => f, StringComparer.Ordinal).Where(f => !f.EndsWith("我的.json")).ToArray();
        check("存档：备份留最近 5 份，别人的不删", left.Length == 5 && (int)Read(left[0])["n"] == 2 && File.Exists(Path.Combine(c.Backups, "我的.json")));
        var d2 = At("d"); File.WriteAllText(d2.Backups, "");
        threw = false; try { d2.Backup(N(1), DateTime.Now); } catch (IOException) { threw = true; }
        check("存档：备份写不成就抛", threw);
    }
}
