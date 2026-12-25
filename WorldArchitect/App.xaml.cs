using System.Configuration;
using System.Data;
using System.Windows;

namespace WorldArchitect;

public partial class App : Application
{
    protected override void OnStartup(StartupEventArgs e)
    {
        if (e.Args is ["--mcp"])
        {
            // Never open a window, the WebView profile or the library in tool mode.
            Shutdown(Task.Run(McpServer.Run).GetAwaiter().GetResult());
            return;
        }
        base.OnStartup(e);
        new MainWindow().Show();
    }
}

