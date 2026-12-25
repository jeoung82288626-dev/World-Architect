using System.IO;
using System.IO.Pipes;
using System.Security.Principal;
using System.Text;
using System.Text.Json;

namespace WorldArchitect;

// One opt-in editor window per Windows user and login session. No listener while disconnected.
internal sealed class AiLink : IDisposable
{
    private static readonly string PipeName =
        $"WorldArchitect.AI.v1.{WindowsIdentity.GetCurrent().User!.Value}.{System.Diagnostics.Process.GetCurrentProcess().SessionId}";
    private const int PacketLimit = 1024 * 1024;
    private readonly NamedPipeServerStream server;
    private readonly Action<string> send;
    private readonly CancellationTokenSource lifetime = new();
    private TaskCompletionSource<string>? pending;
    private string? requestId;
    private bool disposed;

    internal AiLink(Action<string> sendToEditor)
    {
        send = sendToEditor;
        server = new NamedPipeServerStream(PipeName, PipeDirection.InOut, 1,
            PipeTransmissionMode.Byte, PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly);
        _ = Listen(lifetime.Token);
    }

    private static async Task WritePacket(Stream pipe, string data, CancellationToken cancel)
    {
        byte[] bytes = Encoding.UTF8.GetBytes(data);
        if (bytes.Length > PacketLimit) throw new InvalidDataException();
        await pipe.WriteAsync(BitConverter.GetBytes(bytes.Length), cancel);
        await pipe.WriteAsync(bytes, cancel);
        await pipe.FlushAsync(cancel);
    }

    private static async Task<string> ReadPacket(Stream pipe, CancellationToken cancel)
    {
        byte[] size = new byte[4];
        await pipe.ReadExactlyAsync(size, cancel);
        int length = BitConverter.ToInt32(size);
        if (length < 2 || length > PacketLimit) throw new InvalidDataException();
        byte[] data = new byte[length];
        await pipe.ReadExactlyAsync(data, cancel);
        return Encoding.UTF8.GetString(data);
    }

    internal static async Task<string> Ask(string name, JsonElement arguments)
    {
        using var pipe = new NamedPipeClientStream(".", PipeName, PipeDirection.InOut,
            PipeOptions.Asynchronous | PipeOptions.CurrentUserOnly, TokenImpersonationLevel.Identification);
        using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(10));
        await pipe.ConnectAsync(1200, timeout.Token);
        await WritePacket(pipe, JsonSerializer.Serialize(new { name, arguments }), timeout.Token);
        return await ReadPacket(pipe, timeout.Token);
    }

    // All editor-side work, including WebView2 messaging, stays on the dispatcher thread.
    private async Task Listen(CancellationToken cancel)
    {
        try
        {
            while (!cancel.IsCancellationRequested)
            {
                await server.WaitForConnectionAsync(cancel);
                try
                {
                    using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancel);
                    timeout.CancelAfter(TimeSpan.FromSeconds(8));
                    using var call = JsonDocument.Parse(await ReadPacket(server, timeout.Token));
                    if (cancel.IsCancellationRequested) return;
                    requestId = Guid.NewGuid().ToString("N");
                    pending = new(TaskCreationOptions.RunContinuationsAsynchronously);
                    // Client data is always nested and can never become a WebView control message.
                    send(JsonSerializer.Serialize(new { type = "wa-call", id = requestId, call = call.RootElement }));
                    var response = await pending.Task.WaitAsync(timeout.Token);
                    await WritePacket(server, response, timeout.Token);
                }
                catch (Exception error) when (error is IOException or JsonException or InvalidDataException
                    or OperationCanceledException or ObjectDisposedException) { /* discard this request */ }
                finally
                {
                    pending = null;
                    requestId = null;
                    if (!disposed) server.Disconnect();
                }
            }
        }
        catch (Exception) when (cancel.IsCancellationRequested) { }
        catch (Exception)
        {
            Dispose();
            try { send("""{"type":"wa-link","active":false,"error":"연결이 끊어졌습니다. 다시 연결해 주세요."}"""); }
            catch (InvalidOperationException) { /* window closing */ }
        }
    }

    internal void Reply(string message)
    {
        if (requestId == null || !message.StartsWith(requestId + ":", StringComparison.Ordinal)) return;
        pending?.TrySetResult(message[(requestId.Length + 1)..]);
    }

    public void Dispose()
    {
        if (disposed) return;
        disposed = true;
        lifetime.Cancel();
        server.Dispose();
        lifetime.Dispose();
    }
}
