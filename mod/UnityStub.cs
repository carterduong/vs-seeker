// The three Unity names VsSeeker.cs mentions. Compile-time only: never shipped or installed.
// In the game, the real UnityEngine.CoreModule answers to these names.
namespace UnityEngine
{
    public enum RuntimeInitializeLoadType { AfterSceneLoad, BeforeSceneLoad, AfterAssembliesLoaded, BeforeSplashScreen, SubsystemRegistration }
    public class RuntimeInitializeOnLoadMethodAttribute : System.Attribute
    {
        public RuntimeInitializeOnLoadMethodAttribute(RuntimeInitializeLoadType loadType) { }
    }
    public static class Application { public static string version { get { return "0"; } } }
}
