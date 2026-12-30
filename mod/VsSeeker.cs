// vs-seeker recorder: runs inside Pokemon TCG Live and writes what the client already
// knows about your matches to ~/.vs-seeker. It has no networking code.
//
// Every game type is reached by reflection, so this compiles without the game's files and
// a renamed member costs one field instead of the whole recorder.
//
// Hook points and the event format come from cbrew Tracker (MIT). See NOTICES.md.
using System;
using System.Collections;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;
using HarmonyLib;
using UnityEngine;

[assembly: AssemblyVersion("0.1.0.0")]
[assembly: AssemblyTitle("VsSeeker")]

namespace VsSeeker
{
    public static class Bootstrap
    {
        static bool _started;

        [RuntimeInitializeOnLoadMethod(RuntimeInitializeLoadType.BeforeSceneLoad)]
        public static void Init()
        {
            if (_started) return;
            _started = true;
            try
            {
                Out.Open();
                // Harmony is embedded in this DLL. If another mod has put 0Harmony.dll in the
                // game we use that one; if it is missing, or another mod's uninstaller removed
                // it, this supplies ours. Must be registered before any Harmony type is touched.
                AppDomain.CurrentDomain.AssemblyResolve += ResolveHarmony;
                Hooks.Apply();
            }
            catch (Exception ex) { Out.Log("ERROR could not start: " + ex); }
        }

        static Assembly ResolveHarmony(object sender, ResolveEventArgs args)
        {
            if (new AssemblyName(args.Name).Name != "0Harmony") return null;
            foreach (var a in AppDomain.CurrentDomain.GetAssemblies())
                if (a.GetName().Name == "0Harmony") return a;
            using (var s = typeof(Bootstrap).Assembly.GetManifestResourceStream("0Harmony.dll"))
            {
                if (s == null) return null;
                var bytes = new byte[s.Length];
                for (int n = 0, r; n < bytes.Length && (r = s.Read(bytes, n, bytes.Length - n)) > 0; n += r) { }
                Out.Log("INFO using the embedded Harmony");
                return Assembly.Load(bytes);
            }
        }
    }

    internal static class Hooks
    {
        const string Id = "local.vs-seeker";
        static string _open, _last, _lastRank;

        [MethodImpl(MethodImplOptions.NoInlining)]
        public static void Apply()
        {
            var h = new Harmony(Id);
            Patch(h, "NetworkMatchController", "OnMatchCreation", "MatchCreated");
            Patch(h, "NetworkMatchController", "StartVersusScene", "VersusScene");
            Patch(h, "EndGameHandler", "LoadEndBattleScreen", "MatchEnded");
            Patch(h, "RainierClientSDK.source.SeasonRank.SeasonRankQuery", "UpdateInfoCache", "RankUpdated");
        }

        // Each hook stands alone: one moved by a game update must not take down the others.
        static void Patch(Harmony h, string typeName, string method, string postfix)
        {
            try
            {
                var type = AccessTools.TypeByName(typeName);
                var target = type == null ? null : AccessTools.Method(type, method);
                if (target == null) { Out.Log("ERROR missing " + method); return; }
                h.Patch(target, null, new HarmonyMethod(typeof(Hooks).GetMethod(postfix,
                    BindingFlags.Static | BindingFlags.NonPublic)));
                Out.Log("INFO attached " + method);
            }
            catch (Exception ex) { Out.Log("ERROR " + method + ": " + ex.Message); }
        }

        static Type _controller;
        static Type Controller { get { return _controller ?? (_controller = AccessTools.TypeByName("NetworkMatchController")); } }

        static void MatchCreated() { Start(null); }
        static void VersusScene(object[] __args)
        {
            Start(__args.Length > 0 ? __args[0] as Array : null);
        }

        static void Start(Array players)
        {
            try
            {
                var match = R.Get(Controller, "currentMatch");
                var id = R.Get(match, "matchID") as string ?? R.Get(Controller, "currentMatchID") as string;
                players = players ?? R.Get(match, "players") as Array;
                if (string.IsNullOrEmpty(id) || players == null || players.Length < 2 || id == _last) return;

                var p1 = R.Get(Controller, "isPlayer1") as bool? ?? true;
                object me = players.GetValue(p1 ? 0 : 1), opp = players.GetValue(p1 ? 1 : 0);
                object deck = R.Get(me, "deckInfo");
                var record = R.Get(deck, "ServerAuthoritativeMetadata") as IDictionary;

                Out.Event("match_start", new Row {
                    { "match_id", id },
                    { "game_mode", R.Str(R.Get(Controller, "gameMode")) },
                    { "gameplay_type", R.Str(R.Get(Controller, "gameplayType")) },
                    { "i_am_player1", p1 },
                    { "my_display_name", Name(me) },
                    { "my_elo", Elo(me) },
                    { "my_exp", R.Int(R.Get(me, "playerExp")) },
                    { "my_deck", R.Str(R.Get(deck, "deckName")) },
                    { "my_decklist", Cards.List(R.Get(deck, "cards") as IDictionary) },
                    { "my_deck_wins", record != null && record.Contains("wins") ? R.Int(record["wins"]) : null },
                    { "my_deck_losses", record != null && record.Contains("losses") ? R.Int(record["losses"]) : null },
                    { "opponent_display_name", Name(opp) },
                    { "opponent_elo", Elo(opp) },
                    { "opponent_exp", R.Int(R.Get(opp, "playerExp")) },
                });
                _last = _open = id;
            }
            catch (Exception ex) { Out.Log("ERROR match start: " + ex); }
        }

        // Runs when the end screen is requested, before it loads. Covers concessions and
        // timeouts, which skip the full results screen.
        static void MatchEnded(object __instance, object[] __args)
        {
            try
            {
                if (_open == null) return;
                var id = _open;
                _open = null;

                string reason = null; bool? shortened = null; object mod = null;
                foreach (var a in __args)
                {
                    if (a is string) reason = (string)a;
                    else if (a is bool) shortened = (bool)a;
                    else if (a != null) mod = a;
                }
                var p1 = R.Get(Controller, "isPlayer1") as bool? ?? true;
                // No result object means the concede-timeout path, which is always a loss.
                var winner = R.Int(R.Get(mod, "winner"));
                var won = winner.HasValue && winner.Value == (p1 ? 1 : 2);
                object mine = R.Get(mod, p1 ? "player1Stats" : "player2Stats");
                object theirs = R.Get(mod, p1 ? "player2Stats" : "player1Stats");

                string log = null;
                try { log = BattleLog.Save(id, R.Get(__instance, "_battleLogExportData") as IEnumerable); }
                catch (Exception ex) { Out.Log("ERROR battle log: " + ex.Message); }
                var watch = R.Get(__instance, "_matchTimeStopWatch") as System.Diagnostics.Stopwatch;

                Out.Event("match_end", new Row {
                    { "match_id", id },
                    { "result", won ? "win" : "loss" },
                    { "end_reason", reason },
                    { "abbreviated", shortened },
                    { "duration_ms", watch == null ? (long?)null : watch.ElapsedMilliseconds },
                    { "my_damage_dealt", R.Int(R.Get(mine, "damageDealt")) },
                    { "my_mvp_card", R.Str(R.Get(mine, "mvpCardSourceID")) },
                    { "opponent_damage_dealt", R.Int(R.Get(theirs, "damageDealt")) },
                    { "opponent_mvp_card", R.Str(R.Get(theirs, "mvpCardSourceID")) },
                    { "battle_log", log },
                });
            }
            catch (Exception ex) { Out.Log("ERROR match end: " + ex); }
        }

        static void RankUpdated(object __instance)
        {
            try
            {
                var elo = R.Get(__instance, "competitiveElo");
                var perMode = elo as IDictionary;
                if (perMode != null)
                {
                    elo = null;
                    foreach (DictionaryEntry e in perMode)
                        if (R.Str(e.Key) == "Standard") elo = e.Value;
                }
                var row = new Row {
                    { "match_id", _last },
                    { "elo", R.Int(elo) },
                    { "exp", R.Int(R.Get(__instance, "exp")) },
                    { "wins", R.Int(R.Get(__instance, "wins")) },
                    { "losses", R.Int(R.Get(__instance, "losses")) },
                    { "previous_match_exp_delta", R.Int(R.Get(__instance, "previousMatchExpDelta")) },
                    { "season", R.Int(R.Get(__instance, "currentSeason")) },
                };
                var key = row.Json();
                if (key == _lastRank) return;   // the game refreshes this far more often than it changes
                _lastRank = key;
                Out.Event("season_rank", row);
            }
            catch (Exception ex) { Out.Log("ERROR rank: " + ex.Message); }
        }

        static string Name(object player)
        {
            return (R.Str(R.Get(player, "playerName")) ?? "").Split('{')[0];
        }

        // The client reports 0 outside the top league. That means "no rating".
        static long? Elo(object player)
        {
            var v = R.Int(R.Get(player, "competitiveElo"));
            return v == 0 ? null : v;
        }
    }

    /// <summary>Reads the same text the game's own Export button produces.</summary>
    internal static class BattleLog
    {
        public static string Save(string id, IEnumerable phases)
        {
            if (phases == null) return null;
            var sb = new StringBuilder();
            foreach (var phase in phases)
            {
                var entries = R.Get(phase, "LogEntries") as IEnumerable;
                if (entries == null) continue;
                var kind = R.Str(R.Get(phase, "BattlePhase"));
                sb.Append(R.Str(R.Get(phase, kind == "Player" || kind == "Opponent"
                    ? "PlainTextPhaseTitle" : "PhaseTitle"))).Append('\n');
                foreach (var entry in entries)
                {
                    var text = R.Str(R.Get(entry, "PlainTextDisplayString"));
                    if (text != null) sb.Append(text).Append('\n');
                    foreach (var sub in R.Get(entry, "SubEntries") as IEnumerable ?? new object[0])
                    {
                        sb.Append("- ").Append(R.Str(R.Get(sub, "PlainTextDisplayString"))).Append('\n');
                        var more = R.Str(R.Get(sub, "PlainTextSubString"));
                        if (!string.IsNullOrEmpty(more)) sb.Append("   - ").Append(more).Append('\n');
                    }
                }
                sb.Append('\n');
            }
            if (sb.Length == 0) return null;
            var safe = new StringBuilder();
            foreach (var c in id) safe.Append(char.IsLetterOrDigit(c) || c == '-' ? c : '_');
            var dir = Path.Combine(Out.Dir, "battlelogs");
            Directory.CreateDirectory(dir);
            var path = Path.Combine(dir, safe + ".txt");
            File.WriteAllText(path, sb.ToString(), new UTF8Encoding(false));
            return path;
        }
    }

    /// <summary>Card names from the game's own loaded database.</summary>
    internal static class Cards
    {
        static object _db; static MethodInfo _get, _category, _trainer;

        public static string List(IDictionary cards)
        {
            if (cards == null || cards.Count == 0) return null;
            var ids = new List<string>();
            foreach (var k in cards.Keys) ids.Add(R.Str(k));
            ids.Sort(StringComparer.Ordinal);
            var sb = new StringBuilder("[");
            foreach (var id in ids)
            {
                string name = null, section = null;
                try { Lookup(id, out name, out section); }
                catch (Exception ex) { Out.Log("ERROR card " + id + ": " + ex.Message); }
                if (sb.Length > 1) sb.Append(',');
                sb.Append('['); Row.Value(sb, id);
                sb.Append(','); Row.Value(sb, name);
                sb.Append(',').Append(R.Int(cards[id]) ?? 0).Append(',');
                Row.Value(sb, section);
                sb.Append(']');
            }
            return sb.Append(']').ToString();
        }

        static void Lookup(string id, out string name, out string section)
        {
            name = section = null;
            if (_db == null)
            {
                var manager = R.Type("CardDatabaseManager");
                _db = R.Get(R.Get(manager, "instance"), "cardDatabase");
                if (_db == null) return;      // not loaded yet; try again next match
                _get = _db.GetType().GetMethod("GetCardById", new[] { typeof(string) });
                var ext = R.Type("CardDataRowExtensions");
                if (ext != null)
                    foreach (var m in ext.GetMethods(BindingFlags.Public | BindingFlags.Static))
                    {
                        if (m.GetParameters().Length != 1) continue;
                        if (m.Name == "GetCardCategory") _category = m;
                        if (m.Name == "GetTrainerType") _trainer = m;
                    }
            }
            if (_get == null) return;
            var row = _get.Invoke(_db, new object[] { id });
            if (row == null) return;
            name = R.Str(R.Get(row, "EnglishCardName"));
            section = _category == null ? null : R.Str(_category.Invoke(null, new[] { row }));
            if (section == "Trainer" && _trainer != null)
            {
                // The game returns a bare int here, numbered differently from its own enum.
                var kinds = new[] { "Item", "Stadium", "Supporter", "Tool" };
                var t = R.Int(_trainer.Invoke(null, new[] { row }));
                if (t >= 0 && t < kinds.Length) section = kinds[(int)t.Value];
            }
        }
    }

    /// <summary>Reflection that answers null instead of throwing.</summary>
    internal static class R
    {
        const BindingFlags All = BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.Instance
                               | BindingFlags.Static | BindingFlags.DeclaredOnly;

        /// <summary>A property or field of an object, or a static one when given a Type.</summary>
        public static object Get(object target, string name)
        {
            if (target == null) return null;
            var asType = target as Type;
            var self = asType == null ? target : null;
            try
            {
                for (var t = asType ?? target.GetType(); t != null; t = t.BaseType)
                {
                    var p = t.GetProperty(name, All);
                    if (p != null) return p.GetValue(self, null);
                    var f = t.GetField(name, All);
                    if (f != null) return f.GetValue(self);
                }
                if (self != null)
                    foreach (var i in self.GetType().GetInterfaces())
                    {
                        var p = i.GetProperty(name);
                        if (p != null) return p.GetValue(self, null);
                    }
            }
            catch (Exception ex) { Out.Log("ERROR reading " + name + ": " + ex.Message); }
            return null;
        }

        public static Type Type(string name)
        {
            foreach (var a in AppDomain.CurrentDomain.GetAssemblies())
            {
                Type[] types;
                try { types = a.GetTypes(); }
                catch (ReflectionTypeLoadException ex) { types = ex.Types; }
                catch { continue; }
                foreach (var t in types) if (t != null && t.Name == name) return t;
            }
            return null;
        }

        public static string Str(object v)
        {
            return v == null ? null : Convert.ToString(v, CultureInfo.InvariantCulture);
        }

        public static long? Int(object v)
        {
            long n;
            if (v is Enum) return Convert.ToInt64(v);
            return long.TryParse(Str(v), NumberStyles.Integer, CultureInfo.InvariantCulture, out n) ? n : (long?)null;
        }
    }

    internal sealed class Row : IEnumerable
    {
        readonly List<KeyValuePair<string, object>> _f = new List<KeyValuePair<string, object>>();
        public void Add(string k, object v) { if (v != null) _f.Add(new KeyValuePair<string, object>(k, v)); }
        public IEnumerator GetEnumerator() { return _f.GetEnumerator(); }

        public string Json()
        {
            var sb = new StringBuilder("{");
            foreach (var kv in _f)
            {
                if (sb.Length > 1) sb.Append(',');
                Value(sb, kv.Key); sb.Append(':'); Value(sb, kv.Value);
            }
            return sb.Append('}').ToString();
        }

        public static void Value(StringBuilder sb, object v)
        {
            if (v == null) { sb.Append("null"); return; }
            if (v is bool) { sb.Append((bool)v ? "true" : "false"); return; }
            var s = v as string;
            if (s == null) { sb.Append(R.Str(v)); return; }
            sb.Append('"');
            foreach (var c in s)
            {
                if (c == '"' || c == '\\') sb.Append('\\').Append(c);
                else if (c < ' ') sb.Append("\\u").Append(((int)c).ToString("x4"));
                else sb.Append(c);
            }
            sb.Append('"');
        }
    }

    internal static class Out
    {
        public static string Dir;
        static readonly object Lock = new object();
        static string _version = "unknown";

        public static void Open()
        {
            var home = Environment.GetFolderPath(Environment.SpecialFolder.UserProfile);
            if (string.IsNullOrEmpty(home)) home = Environment.GetEnvironmentVariable("HOME") ?? ".";
            Dir = Path.Combine(home, ".vs-seeker");
            Directory.CreateDirectory(Dir);
            try { _version = Application.version; } catch { }
            File.WriteAllText(Path.Combine(Dir, "recorder.log"),
                "opened " + Now() + " game " + _version + "\n");
        }

        public static void Log(string line)
        {
            try { lock (Lock) File.AppendAllText(Path.Combine(Dir, "recorder.log"), line + "\n"); } catch { }
        }

        public static void Event(string type, Row row)
        {
            row.Add("event_type", type);
            row.Add("timestamp", Now());
            row.Add("client_version", _version);
            lock (Lock) File.AppendAllText(Path.Combine(Dir, "events.jsonl"), row.Json() + "\n");
            Log("INFO recorded " + type);
        }

        static string Now()
        {
            return DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ss.fffZ", CultureInfo.InvariantCulture);
        }
    }
}
