using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace CrossPet
{
    /// <summary>同步前本地快照备份（最多保留 keep 份）。</summary>
    static class CloudSyncBackup
    {
        public static string Save(string dataDir, IEnumerable<string> fileNames, int keep = 5, DateTime? nowUtc = null)
        {
            var root = Path.Combine(dataDir, "backups");
            var ts = (nowUtc ?? DateTime.UtcNow).ToString("yyyyMMdd-HHmmss-fff");
            var dir = Path.Combine(root, "pre-sync-" + ts);
            var copied = false;
            foreach (var name in fileNames ?? Array.Empty<string>())
            {
                var src = Path.Combine(dataDir, name);
                if (!File.Exists(src)) continue;
                Directory.CreateDirectory(dir);
                File.Copy(src, Path.Combine(dir, name), overwrite: true);
                copied = true;
            }
            if (Directory.Exists(root))
            {
                var dirs = Directory.GetDirectories(root, "pre-sync-*")
                    .OrderByDescending(Path.GetFileName, StringComparer.Ordinal)
                    .Skip(Math.Max(1, keep))
                    .ToList();
                foreach (var old in dirs)
                {
                    try { Directory.Delete(old, true); } catch { }
                }
            }
            return copied ? dir : null;
        }
    }

    sealed class GistResponse
    {
        public int StatusCode { get; set; }
        public bool NotModified { get; set; }
        public bool Ok => StatusCode >= 200 && StatusCode < 300;
        public string ETag { get; set; }
        public string Body { get; set; }
        public string Error { get; set; }
    }

    /// <summary>极简 GitHub Secret Gist HTTP 客户端（net48 / net8.0 通用，默认遵循系统代理）。</summary>
    sealed class GistClient
    {
        readonly string apiBase;
        readonly HttpClient http;

        public GistClient(string apiBase = "https://api.github.com", HttpClient httpClient = null)
        {
            this.apiBase = (apiBase ?? "https://api.github.com").TrimEnd('/');
            http = httpClient ?? new HttpClient { Timeout = TimeSpan.FromSeconds(20) };
        }

        public static string EscapeJson(string s)
        {
            var sb = new StringBuilder(s.Length + 2).Append('"');
            foreach (var ch in s)
            {
                switch (ch)
                {
                    case '"': sb.Append("\\\""); break;
                    case '\\': sb.Append("\\\\"); break;
                    case '\b': sb.Append("\\b"); break;
                    case '\f': sb.Append("\\f"); break;
                    case '\n': sb.Append("\\n"); break;
                    case '\r': sb.Append("\\r"); break;
                    case '\t': sb.Append("\\t"); break;
                    default:
                        if (ch < 0x20) sb.Append("\\u").Append(((int)ch).ToString("x4"));
                        else sb.Append(ch);
                        break;
                }
            }
            return sb.Append('"').ToString();
        }

        public static string BuildGistPayload(string description, IDictionary<string, string> files, bool? isPublic = null)
        {
            var sb = new StringBuilder().Append('{');
            var first = true;
            if (isPublic.HasValue)
            {
                sb.Append("\"public\":").Append(isPublic.Value ? "true" : "false");
                first = false;
            }
            if (description != null)
            {
                if (!first) sb.Append(',');
                sb.Append("\"description\":").Append(EscapeJson(description));
                first = false;
            }
            if (!first) sb.Append(',');
            sb.Append("\"files\":{");
            var fFirst = true;
            foreach (var kv in files)
            {
                if (!fFirst) sb.Append(',');
                fFirst = false;
                sb.Append(EscapeJson(kv.Key)).Append(":{\"content\":").Append(EscapeJson(kv.Value ?? "")).Append('}');
            }
            return sb.Append("}}").ToString();
        }

        HttpRequestMessage NewRequest(HttpMethod method, string url, string token, string etag = null, string jsonBody = null)
        {
            var req = new HttpRequestMessage(method, url);
            req.Headers.UserAgent.Add(new ProductInfoHeaderValue("CrossPet", "1.0"));
            req.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
            if (!string.IsNullOrWhiteSpace(token)) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Trim());
            if (!string.IsNullOrWhiteSpace(etag)) req.Headers.TryAddWithoutValidation("If-None-Match", etag);
            if (jsonBody != null) req.Content = new StringContent(jsonBody, Encoding.UTF8, "application/json");
            return req;
        }

        async Task<GistResponse> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            try
            {
                using (req)
                using (var resp = await http.SendAsync(req, ct).ConfigureAwait(false))
                {
                    var code = (int)resp.StatusCode;
                    var etag = resp.Headers.ETag?.Tag;
                    if (resp.StatusCode == HttpStatusCode.NotModified)
                        return new GistResponse { StatusCode = code, NotModified = true, ETag = etag };
                    var body = await resp.Content.ReadAsStringAsync().ConfigureAwait(false);
                    return new GistResponse
                    {
                        StatusCode = code,
                        ETag = etag,
                        Body = body,
                        Error = code >= 200 && code < 300 ? null : $"HTTP {code}",
                    };
                }
            }
            catch (Exception e)
            {
                return new GistResponse { StatusCode = 0, Error = e.Message };
            }
        }

        public Task<GistResponse> ListGistsAsync(string token, CancellationToken ct = default) =>
            SendAsync(NewRequest(HttpMethod.Get, $"{apiBase}/gists?per_page=100", token), ct);

        public Task<GistResponse> GetGistAsync(string token, string gistId, string etag = null, CancellationToken ct = default) =>
            SendAsync(NewRequest(HttpMethod.Get, $"{apiBase}/gists/{Uri.EscapeDataString(gistId)}", token, etag), ct);

        public Task<GistResponse> FetchRawAsync(string token, string rawUrl, CancellationToken ct = default) =>
            SendAsync(NewRequest(HttpMethod.Get, rawUrl, token), ct);

        public Task<GistResponse> CreateGistAsync(string token, string description, IDictionary<string, string> files, CancellationToken ct = default) =>
            SendAsync(NewRequest(HttpMethod.Post, $"{apiBase}/gists", token, jsonBody: BuildGistPayload(description, files, isPublic: false)), ct);

        public Task<GistResponse> PatchGistAsync(string token, string gistId, IDictionary<string, string> files, CancellationToken ct = default) =>
            SendAsync(NewRequest(new HttpMethod("PATCH"), $"{apiBase}/gists/{Uri.EscapeDataString(gistId)}", token, jsonBody: BuildGistPayload(null, files)), ct);
    }
}
