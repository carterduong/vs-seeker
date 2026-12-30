[assembly: System.Reflection.AssemblyVersion("82.0.0.0")]
namespace MatchLogic {
 public enum GameMode { Standard, Expanded }
 public enum GameplayType { Casual, Ranked }
 public class EndGameModification {
  public class PlayerEndGameStats { public int damageDealt, coinFlipsWon; public string mvpCardSourceID; }
  public int winner; public PlayerEndGameStats player1Stats, player2Stats; }
}
