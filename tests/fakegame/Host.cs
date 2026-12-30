// Loads the mods named on the command line, in order, the way Unity does, then plays matches.
using System; using System.Collections.Generic; using System.Reflection;
using MatchLogic; using SharedSDKUtils; using _Rainier.Scripts.BattleLog;
class Host {
 static void Main(string[] mods) {
  Assembly.Load("TPCI.RainierClient");
  foreach (var m in mods) Assembly.Load(m).GetType(m + ".Bootstrap").GetMethod("Init").Invoke(null, null);
  Play("aa:1", true, 1, false); Play("aa:2", false, 1, false); Play("aa:3", true, 0, true);
 }
 static PlayerDetails P(string n, bool me) { return new PlayerDetails { playerName = n + "{x}", playerId = n, competitiveElo = 1600, playerExp = 300,
   deckInfo = new DeckInfo { deckName = me ? "Pult \"v2\"" : null, cards = me ? new Dictionary<string,int>{{"sv1_196",4},{"sv6_130",3}} : null, ServerAuthoritativeMetadata = me ? new Dictionary<string,string>{{"wins","7"},{"losses","2"}} : null } }; }
 static void Play(string id, bool p1, int winner, bool timeout) {
  NetworkMatchController.gameplayType = GameplayType.Ranked; NetworkMatchController.isPlayer1 = p1;
  var ps = p1 ? new[]{P("Ash",true),P("Misty",false)} : new[]{P("Misty",false),P("Ash",true)};
  NetworkMatchController.currentMatch = new NetworkMatchController.MatchDetails { matchID = id, players = ps };
  var c = new NetworkMatchController(); c.OnMatchCreation(); c.StartVersusScene(ps);
  var setup = new Phase { t = PhaseType.Setup, title = "Setup" }; setup.e.Add(new Main { a = "Misty decided to go first." });
  var turn = new Phase { t = PhaseType.Opponent, title = "Misty's Turn" }; var e = new Main { a = "Misty played (sv8_1) Poffin." }; e.s.Add(new Sub { a = "Misty drew 2 cards.", b = "(me2-5_46) Snorunt" }); turn.e.Add(e);
  var h = new EndGameHandler(new List<IBattleLogData>{ setup, turn });
  h.LoadEndBattleScreen(timeout, "reason_x", timeout ? null : new EndGameModification { winner = winner, player1Stats = new EndGameModification.PlayerEndGameStats{damageDealt=100}, player2Stats = new EndGameModification.PlayerEndGameStats{damageDealt=200} });
  new RainierClientSDK.source.SeasonRank.SeasonRankQuery().UpdateInfoCache();
 }
}
