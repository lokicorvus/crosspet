using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading.Tasks;
using CrossPet;

static class CloudSyncTests
{
    public static void Run(Action<string, bool> check)
    {
        // 1. Pre-sync backup & retention
        var tmp = Path.Combine(Path.GetTempPath(), "crosspet-sync-test-" + Guid.NewGuid().ToString("N"));
        try
        {
            Directory.CreateDirectory(tmp);
            File.WriteAllText(Path.Combine(tmp, "notebook.json"), "{\"v\":1}");
            File.WriteAllText(Path.Combine(tmp, "cards.json"), "{\"v\":1}");
            var baseTime = new DateTime(2026, 12, 25, 1, 0, 0, DateTimeKind.Utc);
            for (var i = 0; i < 7; i++)
                CloudSyncBackup.Save(tmp, new[] { "notebook.json", "cards.json", "missing.json" }, keep: 5, nowUtc: baseTime.AddSeconds(i));
            var dirs = Directory.GetDirectories(Path.Combine(tmp, "backups"), "pre-sync-*");
            check("云同步备份：生成快照并只保留最近 5 份", dirs.Length == 5 && File.Exists(Path.Combine(dirs[0], "notebook.json")));
        }
        finally
        {
            try { if (Directory.Exists(tmp)) Directory.Delete(tmp, true); } catch { }
        }

        // 2. Gist payload builder
        var payload = GistClient.BuildGistPayload("CrossPet \"Sync\"", new Dictionary<string, string> { ["a.json"] = "{\"k\":1}" }, isPublic: false);
        check("Gist 请求体：私有 + 转义正确", payload.Contains("\"public\":false") && payload.Contains("CrossPet \\\"Sync\\\"") && payload.Contains("\\\"k\\\":1"));

        // 3. GistClient loopback HTTP tests (304, POST, PATCH, truncated raw_url)
        var port = FreePort();
        var listener = new HttpListener();
        listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        listener.Start();
        string seenIfNoneMatch = null, seenMethodPatch = null;
        var serverTask = Task.Run(async () =>
        {
            for (var i = 0; i < 4; i++)
            {
                var ctx = await listener.GetContextAsync();
                var req = ctx.Request;
                var resp = ctx.Response;
                if (req.Url.AbsolutePath == "/gists/g1" && req.HttpMethod == "GET")
                {
                    seenIfNoneMatch = req.Headers["If-None-Match"];
                    resp.StatusCode = 304;
                    resp.Headers["ETag"] = "\"v1\"";
                }
                else if (req.Url.AbsolutePath == "/raw/nb.json")
                {
                    var b = Encoding.UTF8.GetBytes("{\"raw\":true}");
                    resp.StatusCode = 200;
                    resp.OutputStream.Write(b, 0, b.Length);
                }
                else if (req.Url.AbsolutePath == "/gists" && req.HttpMethod == "POST")
                {
                    var b = Encoding.UTF8.GetBytes("{\"id\":\"created1\"}");
                    resp.StatusCode = 201;
                    resp.Headers["ETag"] = "\"v2\"";
                    resp.OutputStream.Write(b, 0, b.Length);
                }
                else if (req.Url.AbsolutePath == "/gists/created1" && req.HttpMethod == "PATCH")
                {
                    seenMethodPatch = req.HttpMethod;
                    var b = Encoding.UTF8.GetBytes("{\"id\":\"created1\"}");
                    resp.StatusCode = 200;
                    resp.Headers["ETag"] = "\"v3\"";
                    resp.OutputStream.Write(b, 0, b.Length);
                }
                resp.Close();
            }
        });
        try
        {
            var client = new GistClient($"http://127.0.0.1:{port}");
            var r304 = client.GetGistAsync("tok", "g1", "\"v1\"").GetAwaiter().GetResult();
            check("GistClient：支持 If-None-Match 并识别 304", r304.NotModified && seenIfNoneMatch == "\"v1\"" && r304.ETag == "\"v1\"");

            var rRaw = client.FetchRawAsync("tok", $"http://127.0.0.1:{port}/raw/nb.json").GetAwaiter().GetResult();
            check("GistClient：支持 truncated raw_url 回退拉取", rRaw.Ok && rRaw.Body == "{\"raw\":true}");

            var rCreate = client.CreateGistAsync("tok", "CrossPet Cloud Sync", new Dictionary<string, string> { ["crosspet-meta.json"] = "{}" }).GetAwaiter().GetResult();
            check("GistClient：POST 创建私有 Gist", rCreate.Ok && rCreate.StatusCode == 201 && rCreate.ETag == "\"v2\"");

            var rPatch = client.PatchGistAsync("tok", "created1", new Dictionary<string, string> { ["crosspet-meta.json"] = "{}" }).GetAwaiter().GetResult();
            check("GistClient：PATCH 更新 Gist", rPatch.Ok && seenMethodPatch == "PATCH" && rPatch.ETag == "\"v3\"");

            serverTask.Wait(TimeSpan.FromSeconds(5));
        }
        finally
        {
            try { listener.Stop(); listener.Close(); } catch { }
        }
    }

    static int FreePort()
    {
        var l = new TcpListener(IPAddress.Loopback, 0);
        l.Start();
        var p = ((IPEndPoint)l.LocalEndpoint).Port;
        l.Stop();
        return p;
    }
}
