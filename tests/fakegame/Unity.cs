namespace UnityEngine {
 public enum RuntimeInitializeLoadType { AfterSceneLoad, BeforeSceneLoad }
 public enum RuntimePlatform { OSXPlayer = 1, WindowsPlayer = 2 }
 public class RuntimeInitializeOnLoadMethodAttribute : System.Attribute { public RuntimeInitializeOnLoadMethodAttribute(RuntimeInitializeLoadType t) { } }
 public static class Application { public static string version { get { return "1.43.0-fake"; } } public static RuntimePlatform platform { get { return RuntimePlatform.OSXPlayer; } } }
}
