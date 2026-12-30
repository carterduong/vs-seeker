using System.Collections.Generic;
[assembly: System.Reflection.AssemblyVersion("50.0.1.0")]
namespace SharedSDKUtils {
 public class DeckInfo { public string deckName; public Dictionary<string,int> cards; public Dictionary<string,string> ServerAuthoritativeMetadata; string creationSource = "New"; int iterationCount = 3; }
 public class PlayerDetails { public string playerName, playerId; public uint competitiveElo, playerExp; public DeckInfo deckInfo; }
}
