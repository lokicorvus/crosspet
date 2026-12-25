using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Threading;

namespace CrossPet
{
    /// <summary>Windows DPAPI 安全存 Token（CurrentUser 作用域，绝不写进日志或反馈）。</summary>
    static class CloudSyncTokenStore
    {
        static string FilePath => Path.Combine(Store.Data, "cloud-sync-token.bin");
        public static string Read()
        {
            try
            {
                if (!File.Exists(FilePath)) return null;
                var raw = ProtectedData.Unprotect(File.ReadAllBytes(FilePath), null, DataProtectionScope.CurrentUser);
                var s = Encoding.UTF8.GetString(raw).Trim();
                return s.Length > 0 ? s : null;
            }
            catch { return null; }
        }
        public static void Write(string token)
        {
            Directory.CreateDirectory(Store.Data);
            var enc = ProtectedData.Protect(Encoding.UTF8.GetBytes(token.Trim()), null, DataProtectionScope.CurrentUser);
            File.WriteAllBytes(FilePath, enc);
        }
        public static void Clear()
        {
            try { if (File.Exists(FilePath)) File.Delete(FilePath); } catch { }
        }
    }

    sealed partial class Pet
    {
        static readonly string[] CloudSyncFiles = { "notebook.json", "cards.json", "friendship.json" };
        static string CloudSyncStateFile => Path.Combine(Store.Data, "cloud-sync-state.json");
        static readonly GistClient cloudGist = new GistClient();
        Dictionary<string, object> cloudSyncState;
        bool cloudSyncRunning, cloudSyncDirty;
        string cloudSyncError, cloudSyncMessage;
        Dictionary<string, object> cloudSyncPreview;
        string pendingCloudToken, pendingCloudGistId;
        DispatcherTimer cloudSyncDebounce, cloudSyncPeriodic;

        Dictionary<string, object> LoadCloudSyncState()
        {
            if (cloudSyncState != null) return cloudSyncState;
            cloudSyncState = Store.ReadJson(CloudSyncStateFile) ?? new Dictionary<string, object>();
            if (!(cloudSyncState.TryGetValue("deviceId", out var did) && did is string s && !string.IsNullOrWhiteSpace(s)))
            {
                cloudSyncState["deviceId"] = Guid.NewGuid().ToString("N");
                SaveCloudSyncState();
            }
            return cloudSyncState;
        }
        void SaveCloudSyncState()
        {
            if (cloudSyncState == null) return;
            try { Store.WriteJson(CloudSyncStateFile, cloudSyncState); } catch (Exception e) { Store.Log("保存云同步状态失败: " + e.Message); }
        }
        bool CloudSyncConnected => !string.IsNullOrWhiteSpace(CloudSyncTokenStore.Read()) &&
            LoadCloudSyncState().TryGetValue("gistId", out var g) && g is string gs && !string.IsNullOrWhiteSpace(gs);
        bool CloudSyncSettingsOn => LoadCloudSyncState().TryGetValue("syncSettings", out var b) && b is bool on && on;

        Dictionary<string, object> CloudSyncStatus()
        {
            var st = LoadCloudSyncState();
            var gistId = st.TryGetValue("gistId", out var g) ? g as string : null;
            var last = st.TryGetValue("lastSyncAt", out var l) ? l : null;
            return new Dictionary<string, object>
            {
                ["connected"] = CloudSyncConnected,
                ["gistId"] = gistId,
                ["lastSyncAt"] = last,
                ["syncSettings"] = CloudSyncSettingsOn,
                ["syncing"] = cloudSyncRunning,
                ["error"] = cloudSyncError,
                ["message"] = cloudSyncMessage,
                ["preview"] = cloudSyncPreview,
            };
        }

        void InitCloudSyncTimers()
        {
            try { ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12; } catch { }
            if (cloudSyncPeriodic == null)
            {
                cloudSyncPeriodic = new DispatcherTimer { Interval = TimeSpan.FromMinutes(15) };
                cloudSyncPeriodic.Tick += (_, __) => { if (CloudSyncConnected) _ = RunCloudSyncAsync(false, false); };
                cloudSyncPeriodic.Start();
            }
            After(8000, () => { if (ready && CloudSyncConnected) _ = RunCloudSyncAsync(false, false); });
        }

        void MarkCloudSyncDirty()
        {
            if (!CloudSyncConnected) return;
            cloudSyncDirty = true;
            if (cloudSyncDebounce == null)
            {
                cloudSyncDebounce = new DispatcherTimer { Interval = TimeSpan.FromSeconds(30) };
                cloudSyncDebounce.Tick += (_, __) =>
                {
                    cloudSyncDebounce.Stop();
                    if (cloudSyncDirty && CloudSyncConnected) _ = RunCloudSyncAsync(false, false);
                };
            }
            cloudSyncDebounce.Stop();
            cloudSyncDebounce.Start();
        }

        void FlushCloudSyncOnQuit()
        {
            if (!cloudSyncDirty || !CloudSyncConnected || cloudSyncRunning) return;
            try { RunCloudSyncAsync(false, false).Wait(TimeSpan.FromSeconds(3)); } catch { }
        }

        void HandleCloudSyncCommand(string cmd, Dictionary<string, object> msg)
        {
            switch (cmd)
            {
                case "cloudSyncConnect":
                {
                    var tok = msg.TryGetValue("token", out var tv) ? (tv as string ?? "").Trim() : "";
                    var gid = msg.TryGetValue("gistId", out var gv) ? (gv as string ?? "").Trim() : "";
                    if (msg.TryGetValue("syncSettings", out var sv) && sv is bool ss) { LoadCloudSyncState()["syncSettings"] = ss; SaveCloudSyncState(); }
                    if (tok.Length == 0) { cloudSyncError = "请先输入 GitHub Token"; PushSettings(); return; }
                    pendingCloudToken = tok;
                    pendingCloudGistId = gid.Length > 0 ? gid : null;
                    _ = RunCloudSyncAsync(previewOnly: true, force: true, overrideToken: tok, overrideGistId: pendingCloudGistId);
                    break;
                }
                case "cloudSyncConfirm":
                {
                    if (msg.TryGetValue("syncSettings", out var sv) && sv is bool ss) { LoadCloudSyncState()["syncSettings"] = ss; SaveCloudSyncState(); }
                    var tok = pendingCloudToken ?? CloudSyncTokenStore.Read();
                    var gid = pendingCloudGistId ?? (LoadCloudSyncState().TryGetValue("gistId", out var g) ? g as string : null);
                    if (string.IsNullOrWhiteSpace(tok)) { cloudSyncError = "请先输入 GitHub Token"; PushSettings(); return; }
                    _ = RunCloudSyncAsync(previewOnly: false, force: true, overrideToken: tok, overrideGistId: gid, persistConnection: true);
                    break;
                }
                case "cloudSyncCancelPreview":
                    cloudSyncPreview = null; pendingCloudToken = null; pendingCloudGistId = null; cloudSyncError = null; cloudSyncMessage = null;
                    PushSettings();
                    break;
                case "cloudSyncNow":
                    _ = RunCloudSyncAsync(false, true);
                    break;
                case "cloudSyncDisconnect":
                    CloudSyncTokenStore.Clear();
                    cloudSyncState = LoadCloudSyncState();
                    cloudSyncState.Remove("gistId");
                    cloudSyncState.Remove("etag");
                    cloudSyncState.Remove("lastSyncAt");
                    cloudSyncState.Remove("cursor");
                    SaveCloudSyncState();
                    cloudSyncPreview = null; pendingCloudToken = null; pendingCloudGistId = null;
                    cloudSyncError = null; cloudSyncMessage = "已断开连接";
                    cloudSyncDirty = false;
                    PushSettings();
                    break;
                case "cloudSyncSet":
                    if (msg.TryGetValue("syncSettings", out var ssv) && ssv is bool on)
                    {
                        LoadCloudSyncState()["syncSettings"] = on;
                        SaveCloudSyncState();
                        PushSettings();
                    }
                    break;
            }
        }

        async Task<string> EvalCloudJsonAsync(string script)
        {
            if (web?.CoreWebView2 == null) return null;
            var raw = await web.CoreWebView2.ExecuteScriptAsync(script);
            if (string.IsNullOrWhiteSpace(raw) || raw == "null") return null;
            return Store.Json.DeserializeObject(raw) as string;
        }

        async Task<(bool ok, string gistId, string etag, bool notModified, Dictionary<string, object> remote, string err)> FetchRemoteGistAsync(string token, string gistId, string etag, bool force)
        {
            if (string.IsNullOrWhiteSpace(gistId))
            {
                var listResp = await cloudGist.ListGistsAsync(token);
                if (!listResp.Ok) return (false, null, null, false, null, $"读取 Gist 列表失败：{listResp.Error}");
                var listJson = Store.Json.DeserializeObject(listResp.Body) as object[] ?? new object[0];
                var found = await EvalCloudJsonAsync($"JSON.stringify(CloudSync.findSyncGist({Store.Json.Serialize(listJson)}))");
                if (found != null && Store.Json.DeserializeObject(found) is Dictionary<string, object> fg && fg.TryGetValue("id", out var fid) && fid is string fids)
                    gistId = fids;
                else
                    return (true, null, null, false, null, null);
            }
            var getResp = await cloudGist.GetGistAsync(token, gistId, force ? null : etag);
            if (getResp.NotModified) return (true, gistId, getResp.ETag ?? etag, true, null, null);
            if (!getResp.Ok) return (false, gistId, null, false, null, $"读取 Gist 失败：{getResp.Error}");
            var gistObj = Store.Json.DeserializeObject(getResp.Body) as Dictionary<string, object>;
            var overrides = new Dictionary<string, object>();
            if (gistObj != null && gistObj.TryGetValue("files", out var fo) && fo is Dictionary<string, object> files)
            {
                foreach (var kv in files)
                {
                    if (kv.Key.StartsWith("crosspet-") && kv.Value is Dictionary<string, object> fd &&
                        fd.TryGetValue("truncated", out var tr) && tr is bool isTr && isTr &&
                        fd.TryGetValue("raw_url", out var ru) && ru is string rawUrl && !string.IsNullOrWhiteSpace(rawUrl))
                    {
                        var rawResp = await cloudGist.FetchRawAsync(token, rawUrl);
                        if (rawResp.Ok) overrides[kv.Key] = rawResp.Body;
                    }
                }
            }
            var parsedJson = await EvalCloudJsonAsync($"JSON.stringify(CloudSync.parseRemoteGist({Store.Json.Serialize(gistObj)}, {Store.Json.Serialize(overrides)}))");
            var parsed = parsedJson != null ? Store.Json.DeserializeObject(parsedJson) as Dictionary<string, object> : null;
            return (true, gistId, getResp.ETag, false, parsed, null);
        }

        async Task RunCloudSyncAsync(bool previewOnly, bool force, string overrideToken = null, string overrideGistId = null, bool persistConnection = false, bool isRetry = false)
        {
            if (cloudSyncRunning && !isRetry) return;
            var token = overrideToken ?? CloudSyncTokenStore.Read();
            if (string.IsNullOrWhiteSpace(token)) return;
            var st = LoadCloudSyncState();
            var gistId = overrideGistId ?? (st.TryGetValue("gistId", out var g) ? g as string : null);
            var etag = st.TryGetValue("etag", out var e) ? e as string : null;
            cloudSyncRunning = true; cloudSyncError = null; cloudSyncMessage = null;
            PushSettings();
            try
            {
                var fetched = await FetchRemoteGistAsync(token, gistId, etag, force || previewOnly);
                if (!fetched.ok) { cloudSyncError = fetched.err; return; }
                if (fetched.notModified && !cloudSyncDirty)
                {
                    st["lastSyncAt"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                    SaveCloudSyncState();
                    cloudSyncMessage = "已是最新";
                    return;
                }
                var localObj = new Dictionary<string, object>
                {
                    ["notebook"] = Store.ReadJson(NotebookFile),
                    ["cards"] = Store.ReadJson(CardsFile),
                    ["friendship"] = Store.ReadJson(FriendshipFile),
                    ["settings"] = Store.Settings,
                };
                var argsObj = new Dictionary<string, object>
                {
                    ["local"] = localObj,
                    ["remote"] = fetched.remote,
                    ["cursor"] = st.TryGetValue("cursor", out var cv) ? cv : null,
                    ["device"] = new Dictionary<string, object> { ["id"] = st["deviceId"], ["name"] = Environment.MachineName, ["platform"] = "windows" },
                    ["syncSettings"] = CloudSyncSettingsOn,
                    ["nowMs"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
                };
                var resultJson = await EvalCloudJsonAsync($"computeCloudSync({Store.Json.Serialize(argsObj)})");
                if (resultJson == null || !(Store.Json.DeserializeObject(resultJson) is Dictionary<string, object> res))
                {
                    cloudSyncError = "桌宠页面尚未就绪，请稍后再试";
                    return;
                }
                if (previewOnly)
                {
                    pendingCloudGistId = fetched.gistId;
                    cloudSyncPreview = res.TryGetValue("preview", out var pv) ? pv as Dictionary<string, object> : null;
                    cloudSyncMessage = fetched.gistId != null ? "已找到云端存档，请核对合并摘要" : "将创建新的私有 Gist 并上传本地存档";
                    return;
                }

                // 强制先做本地备份
                CloudSyncBackup.Save(Store.Data, CloudSyncFiles);

                var changedRemote = res.TryGetValue("changedRemote", out var cr) && cr is bool crb && crb;
                var filesDict = new Dictionary<string, string>();
                if (res.TryGetValue("nextRemoteFiles", out var nf) && nf is Dictionary<string, object> nfd)
                    foreach (var kv in nfd) filesDict[kv.Key] = kv.Value as string ?? "";

                var finalGistId = fetched.gistId;
                var finalEtag = fetched.etag;
                if (string.IsNullOrWhiteSpace(finalGistId))
                {
                    var createResp = await cloudGist.CreateGistAsync(token, "CrossPet Cloud Sync", filesDict);
                    if (!createResp.Ok) { cloudSyncError = $"创建 Gist 失败：{createResp.Error}"; return; }
                    if (Store.Json.DeserializeObject(createResp.Body) is Dictionary<string, object> cg && cg.TryGetValue("id", out var cid) && cid is string cids)
                        finalGistId = cids;
                    finalEtag = createResp.ETag;
                }
                else if (changedRemote)
                {
                    var patchResp = await cloudGist.PatchGistAsync(token, finalGistId, filesDict);
                    if ((patchResp.StatusCode == 409 || patchResp.StatusCode == 412) && !isRetry)
                    {
                        await RunCloudSyncAsync(false, true, token, finalGistId, persistConnection, isRetry: true);
                        return;
                    }
                    if (!patchResp.Ok) { cloudSyncError = $"上传 Gist 失败：{patchResp.Error}"; return; }
                    finalEtag = patchResp.ETag;
                }

                if (persistConnection)
                {
                    CloudSyncTokenStore.Write(token);
                    pendingCloudToken = null; pendingCloudGistId = null; cloudSyncPreview = null;
                }
                if (res.TryGetValue("mergedLocal", out var ml) && ml is Dictionary<string, object> merged)
                {
                    if (merged.TryGetValue("notebook", out var nb) && nb is Dictionary<string, object> nbd)
                        try { Store.WriteJson(NotebookFile, nbd); } catch { }
                    if (merged.TryGetValue("cards", out var cd) && cd is Dictionary<string, object> cdd)
                        try { Store.WriteJson(CardsFile, cdd); } catch { }
                    if (merged.TryGetValue("friendship", out var fr) && fr is Dictionary<string, object> frd)
                        try { Store.WriteJson(FriendshipFile, frd); } catch { }
                    if (CloudSyncSettingsOn && merged.TryGetValue("settings", out var ms) && ms is Dictionary<string, object> msd)
                    {
                        foreach (var kv in msd) Store.Settings[kv.Key] = kv.Value;
                        Store.SaveSettings();
                    }
                    Js($"applySyncedProgress({Store.Json.Serialize(new Dictionary<string, object> { ["notebook"] = merged["notebook"], ["friendship"] = merged["friendship"] })})");
                    cards?.Js($"applySyncedCards({Store.Json.Serialize(merged["cards"])})");
                }
                if (res.TryGetValue("nextCursor", out var nc)) st["cursor"] = nc;
                if (!string.IsNullOrWhiteSpace(finalGistId)) st["gistId"] = finalGistId;
                if (!string.IsNullOrWhiteSpace(finalEtag)) st["etag"] = finalEtag;
                st["lastSyncAt"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                SaveCloudSyncState();
                cloudSyncDirty = false;
                cloudSyncMessage = "同步完成";
            }
            catch (Exception ex)
            {
                Store.Log("云同步出错: " + ex.Message);
                cloudSyncError = "同步出错：" + ex.Message;
            }
            finally
            {
                cloudSyncRunning = false;
                PushSettings();
            }
        }
    }
}
