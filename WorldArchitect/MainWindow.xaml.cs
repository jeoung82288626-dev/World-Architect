using System.IO;
using System.ComponentModel;
using System.Windows;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;
using Microsoft.Win32;

namespace WorldArchitect;

public partial class MainWindow : Window
{
    private const string StartPage = "https://worldarchitect.example/index.html";
    private bool editing;
    private bool saving;
    private int activeDownloads;
    private bool recovering;
    private AiLink? aiLink;

    private void StopAi()
    {
        aiLink?.Dispose();
        aiLink = null;
    }

    public MainWindow()
    {
        InitializeComponent();
        MinWidth = Math.Min(MinWidth, SystemParameters.WorkArea.Width);
        MinHeight = Math.Min(MinHeight, SystemParameters.WorkArea.Height);
        Width = Math.Min(Width, SystemParameters.WorkArea.Width);
        Height = Math.Min(Height, SystemParameters.WorkArea.Height);
        Browser.CreationProperties = new CoreWebView2CreationProperties
        {
            UserDataFolder = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "WorldArchitect", "WebView2")
        };
    }

    private async void OnLoaded(object sender, RoutedEventArgs e)
    {
        try
        {
            await Browser.EnsureCoreWebView2Async();
            if (!IsLoaded) return;

            // On a high-DPI screen the usable desktop may be smaller than the normal minimum.
            void FitEditor()
            {
                var scale = Math.Min(Browser.ActualWidth / 815.0, Browser.ActualHeight / 560.0);
                if (scale > 0) Browser.ZoomFactor = Math.Clamp(scale, 0.5, 1);
            }
            FitEditor();
            Browser.SizeChanged += (_, _) => FitEditor();
            var web = Browser.CoreWebView2;
            web.SetVirtualHostNameToFolderMapping(
                "worldarchitect.example", Path.Combine(AppContext.BaseDirectory, "Web"),
                CoreWebView2HostResourceAccessKind.Deny);
            web.Settings.IsStatusBarEnabled = false;
            // This profile belongs to the editor. Its names are fictional records.
            web.Settings.IsGeneralAutofillEnabled = false;
            web.Settings.IsZoomControlEnabled = false;
            web.Settings.IsSwipeNavigationEnabled = false;
            web.Settings.AreBrowserAcceleratorKeysEnabled = false;
            web.NavigationStarting += (_, args) =>
            {
                args.Cancel = args.Uri != StartPage;
                if (!args.Cancel) StopAi();
            };
            web.NewWindowRequested += (_, args) => args.Handled = true;
            web.DocumentTitleChanged += (_, _) => Title = web.DocumentTitle;
            web.WebMessageReceived += (_, args) =>
            {
                if (args.Source != StartPage) return;
                var message = args.TryGetWebMessageAsString();
                switch (message)
                {
                    case "ai:info":
                        web.PostWebMessageAsJson(System.Text.Json.JsonSerializer.Serialize(
                            new { type = "wa-info", path = Environment.ProcessPath }));
                        break;
                    case "ai:start":
                        StopAi();
                        try
                        {
                            aiLink = new AiLink(web.PostWebMessageAsJson);
                            web.PostWebMessageAsJson("""{"type":"wa-link","active":true}""");
                        }
                        catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                        {
                            web.PostWebMessageAsJson("""{"type":"wa-link","active":false,"error":"다른 창에서 AI를 사용 중이거나 연결할 수 없습니다. 먼저 다른 창의 연결을 끊어 주세요."}""");
                        }
                        break;
                    case "ai:stop": StopAi(); break;
                    case string transfer when transfer.StartsWith("ai:art:", StringComparison.Ordinal):
                        if (aiLink != null) _ = aiLink.SendArtAsync(transfer["ai:art:".Length..], web);
                        break;
                    case string reply when reply.StartsWith("ai:reply:", StringComparison.Ordinal):
                        aiLink?.Reply(reply["ai:reply:".Length..]);
                        break;
                    case "editing": editing = true; break;
                    case "idle": editing = false; break;
                    case "saving": saving = true; break;
                    case "saved": saving = false; break;
                }
            };
            web.DownloadStarting += SaveBackup;
            web.ProcessFailed += OnProcessFailed;
            web.Navigate(StartPage);
        }
        catch (WebView2RuntimeNotFoundException)
        {
            const string url = "https://developer.microsoft.com/microsoft-edge/webview2/";
            if (!IsLoaded) return;
            if (MessageBox.Show(this, "화면을 표시하려면 Microsoft Edge WebView2 런타임이 필요합니다.\n" +
                "Microsoft의 Evergreen Runtime 다운로드 페이지를 열까요?\n" + url,
                "World Architect", MessageBoxButton.YesNo, MessageBoxImage.Information) == MessageBoxResult.Yes)
            {
                try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(url) { UseShellExecute = true }); }
                catch (Win32Exception) { MessageBox.Show(this, "브라우저에서 이 주소를 열어 주세요.\n" + url); }
            }
            Close();
        }
        catch (Exception error)
        {
            if (!IsLoaded) return;

            MessageBox.Show(this, $"화면을 열 수 없습니다.\n{error.Message}", "World Architect",
                MessageBoxButton.OK, MessageBoxImage.Error);
            Close();
        }
    }

    private async void OnProcessFailed(object? sender, CoreWebView2ProcessFailedEventArgs args)
    {
        if (!IsLoaded || recovering ||
            args.ProcessFailedKind is not (CoreWebView2ProcessFailedKind.RenderProcessExited or
                CoreWebView2ProcessFailedKind.BrowserProcessExited)) return;
        StopAi();
        recovering = true;
        var canReload = args.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited;
        await System.Windows.Threading.Dispatcher.Yield();
        try
        {
            if (!IsLoaded) return;
            editing = saving = false;
            if (!canReload) activeDownloads = 0;
            MessageBox.Show(this, "편집 화면이 예기치 않게 종료되었습니다.\n" +
                (canReload ? "화면을 다시 불러옵니다." : "앱을 다시 실행해 주세요.") +
                " 임시 원고는 저장 기록에서 확인하세요.", "World Architect",
                MessageBoxButton.OK, MessageBoxImage.Warning);
            if (canReload) Browser.Reload();
            else Close();
        }
        catch (InvalidOperationException) { Close(); }
        finally { recovering = false; }
    }

    private async void SaveBackup(object? sender, CoreWebView2DownloadStartingEventArgs args)
    {
        using var deferral = args.GetDeferral();
        args.Handled = true;
        args.Cancel = true;
        var download = args.DownloadOperation;
        if (!download.Uri.StartsWith("blob:https://worldarchitect.example/", StringComparison.Ordinal))
            return;

        // Leave the WebView callback before showing a modal Windows dialog.
        activeDownloads++;
        bool started = false;
        try
        {
            await System.Windows.Threading.Dispatcher.Yield();
            if (!IsLoaded) return;
            var fileName = Path.GetFileName(args.ResultFilePath);
            var (extension, filter) = Path.GetExtension(fileName).ToLowerInvariant() switch
            {
                ".walib" => (".walib", "World Architect 서재 (*.walib)|*.walib"),
                ".txt" => (".txt", "텍스트 원고 (*.txt)|*.txt"),
                _ => (".wa.json", "World Architect 백업 (*.wa.json)|*.wa.json")
            };
            if (!fileName.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
                fileName = Path.GetFileNameWithoutExtension(fileName) + extension;
            var picker = new SaveFileDialog
            {
                FileName = fileName, DefaultExt = extension, OverwritePrompt = true,
                AddExtension = true, Filter = filter
            };
            if (picker.ShowDialog(this) != true) return;
            if (!picker.FileName.EndsWith(extension, StringComparison.OrdinalIgnoreCase))
            {
                MessageBox.Show(this, $"파일 이름 끝에 {extension}을 붙여 주세요.", "World Architect");
                return;
            }
            var export = new AtomicExport(picker.FileName);
            args.ResultFilePath = export.StagingPath;
            void OnExportChanged(object? sender, object e)
            {
                var state = download.State;
                if (state == CoreWebView2DownloadState.InProgress) return;
                download.StateChanged -= OnExportChanged;
                activeDownloads = Math.Max(0, activeDownloads - 1);
                string result;
                using (export)
                {
                    try
                    {
                        if (state != CoreWebView2DownloadState.Completed)
                            throw new IOException("파일 저장이 중단되었습니다.");
                        export.Commit((long?)download.TotalBytesToReceive ?? download.BytesReceived);
                        result = "저장 완료 · " + Path.GetFileName(picker.FileName);
                    }
                    catch (Exception error) { result = "저장 실패 · " + error.Message; }
                }
                if (IsLoaded && !recovering) Browser.CoreWebView2.PostWebMessageAsString(result);
            }
            download.StateChanged += OnExportChanged;
            args.Cancel = false;
            started = true;
        }
        catch (Exception error)
        {
            if (IsLoaded) MessageBox.Show(this, $"파일을 저장하지 못했습니다.\n{error.Message}", "World Architect");
        }
        finally { if (!started) activeDownloads--; }
    }

    protected override void OnClosing(CancelEventArgs e)
    {
        if (saving || activeDownloads > 0)
        {
            e.Cancel = true;
        }
        else if (editing)
        {
            e.Cancel = MessageBox.Show(this, "저장하지 않은 변경 사항을 버리고 닫을까요?",
                "World Architect", MessageBoxButton.YesNo, MessageBoxImage.Question,
                MessageBoxResult.No) != MessageBoxResult.Yes;
        }
        base.OnClosing(e);
    }

    protected override void OnClosed(EventArgs e)
    {
        StopAi();
        Browser.Dispose();
        base.OnClosed(e);
    }
}
