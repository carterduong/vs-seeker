using System; using System.Collections; using System.Collections.Generic; using System.Diagnostics;
using MatchLogic; using SharedSDKUtils; using _Rainier.Scripts.BattleLog;
public class NetworkMatchController {
 public class MatchDetails { public string matchID; public PlayerDetails[] players; }
 public static MatchDetails currentMatch { get; set; }
 public static string currentMatchID { get { return currentMatch == null ? null : currentMatch.matchID; } }
 public static bool isPlayer1 { get; set; }
 public static GameMode gameMode; public static GameplayType gameplayType;
 public void OnMatchCreation() { Console.Write(""); }
 public void StartVersusScene(PlayerDetails[] details) { Console.Write(""); }
}
public class EndGameHandler {
 List<IBattleLogData> _battleLogExportData; Stopwatch _matchTimeStopWatch = Stopwatch.StartNew();
 public EndGameHandler(List<IBattleLogData> d) { _battleLogExportData = d; }
 public IEnumerator LoadEndBattleScreen(bool useAbbreviatedResults, string gameEndReasonLocID, EndGameModification modification) { yield return null; }
}
namespace _Rainier.Scripts.BattleLog {
 public enum PhaseType { Setup, Player, Opponent }
 public interface IBattleLogData { }
 public interface IBattleLogEntryData : IBattleLogData { string PlainTextDisplayString { get; } }
 public interface IBattleLogSubEntryData : IBattleLogEntryData { string PlainTextSubString { get; } }
 public interface IBattleLogMainEntryData : IBattleLogEntryData { IEnumerable<IBattleLogSubEntryData> SubEntries { get; } }
 public interface IBattleLogPhaseData : IBattleLogData { PhaseType BattlePhase { get; } string PhaseTitle { get; } string PlainTextPhaseTitle { get; } IEnumerable<IBattleLogEntryData> LogEntries { get; } }
 // Explicit implementations: the harder case for reflection.
 public class Sub : IBattleLogSubEntryData { public string a, b; string IBattleLogEntryData.PlainTextDisplayString { get { return a; } } string IBattleLogSubEntryData.PlainTextSubString { get { return b; } } }
 public class Main : IBattleLogMainEntryData { public string a; public List<IBattleLogSubEntryData> s = new List<IBattleLogSubEntryData>(); string IBattleLogEntryData.PlainTextDisplayString { get { return a; } } IEnumerable<IBattleLogSubEntryData> IBattleLogMainEntryData.SubEntries { get { return s; } } }
 public class Phase : IBattleLogPhaseData { public PhaseType t; public string title; public List<IBattleLogEntryData> e = new List<IBattleLogEntryData>(); PhaseType IBattleLogPhaseData.BattlePhase { get { return t; } } string IBattleLogPhaseData.PhaseTitle { get { return title; } } string IBattleLogPhaseData.PlainTextPhaseTitle { get { return title; } } IEnumerable<IBattleLogEntryData> IBattleLogPhaseData.LogEntries { get { return e; } } }
}
public class ManagerSingleton<T> where T : new() { static T _i = new T(); public static T instance { get { return _i; } } }
public class CardRow { public string id; public string EnglishCardName { get { return id == "sv1_196" ? "Ultra Ball" : "Dragapult ex"; } } }
public class CardDatabase { public CardRow GetCardById(string id) { return new CardRow { id = id }; } }
public class CardDatabaseManager : ManagerSingleton<CardDatabaseManager> { public CardDatabase cardDatabase { get { return new CardDatabase(); } } }
public enum CardCategory { Pokemon, Trainer, Energy }
public static class CardDataRowExtensions { public static CardCategory GetCardCategory(this CardRow r) { return r.id == "sv1_196" ? CardCategory.Trainer : CardCategory.Pokemon; } public static int GetTrainerType(this CardRow r) { return 0; } }
namespace RainierClientSDK.source.SeasonRank {
 public class SeasonRankQuery { public Dictionary<GameMode,uint> competitiveElo { get { return new Dictionary<GameMode,uint>{{GameMode.Standard,1612}}; } } public uint competitiveEloDefault { get { return 1500; } }
  public uint exp { get { return 0; } } public uint wins { get { return 10; } } public uint losses { get { return 4; } } public int previousMatchExpDelta { get { return 13; } } public int currentSeason { get { return 54; } } public void UpdateInfoCache() { Console.Write(""); } }
}
