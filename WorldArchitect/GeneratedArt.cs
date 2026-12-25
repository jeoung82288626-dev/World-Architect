using System.IO;
using System.Text;
using System.Runtime.InteropServices;
using Microsoft.Win32.SafeHandles;

namespace WorldArchitect;

// The editor accepts individual Codex outputs only. No directory listing, network
// access, or read-back of the file contents is exposed to the calling client.
internal static class GeneratedArt
{
    internal sealed record Picture(byte[] Bytes, string Mime);
    private const int MiB = 1 << 20;
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern uint GetFinalPathNameByHandle(SafeFileHandle file, StringBuilder path, uint length, uint flags);

    private static void Require(bool ok)
    {
        if (!ok) throw new InvalidDataException();
    }

    private static string ResolveOutput(string input)
    {
        var home = Environment.GetEnvironmentVariable("CODEX_HOME");
        if (string.IsNullOrWhiteSpace(home))
            home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), ".codex");
        Require(Path.IsPathFullyQualified(home));
        string root = Path.GetFullPath(Path.Combine(home, "generated_images"));
        Require(!root.StartsWith(@"\\", StringComparison.Ordinal) && !File.GetAttributes(root).HasFlag(FileAttributes.ReparsePoint));
        string path = input.Replace('/', '\\');
        if (path.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase)) path = path[(root.Length+1)..];
        string[] parts = path.Split('\\');
        Require(parts.Length is >= 1 and <= 4);
        foreach (string part in parts)
        {
            Require(part.Length is > 0 and <= 160 && !part.StartsWith('.') && !part.EndsWith('.') &&
                part.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or '.'));
            root = Path.Combine(root, part);
            Require(!File.GetAttributes(root).HasFlag(FileAttributes.ReparsePoint));
        }
        Require(Path.GetExtension(root).ToLowerInvariant() is ".png" or ".jpg" or ".jpeg" or ".webp");
        return root;
    }

    private static string Identify(ReadOnlySpan<byte> bytes)
    {
        if (bytes.StartsWith(new byte[] {137,80,78,71,13,10,26,10}) && bytes[12..16].SequenceEqual("IHDR"u8))
            return "image/png";
        if (bytes.StartsWith(new byte[] {255,216,255})) return "image/jpeg";
        if (bytes.StartsWith("RIFF"u8) && bytes[8..12].SequenceEqual("WEBP"u8)) return "image/webp";
        throw new InvalidDataException();
    }

    internal static async Task<List<Picture>> ReadAsync(string[] paths, CancellationToken cancel)
    {
        Require(paths.Length is >= 1 and <= 4);
        var seen = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        var pictures = new List<Picture>();
        int remaining = 32 * MiB;
        foreach (var input in paths)
        {
            cancel.ThrowIfCancellationRequested();
            string path = ResolveOutput(input);
            Require(seen.Add(path));
            using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read, 65536,
                FileOptions.Asynchronous | FileOptions.SequentialScan);
            // Recheck the opened handle, including directory redirection during open.
            var resolved = new StringBuilder(1024);
            uint count = GetFinalPathNameByHandle(file.SafeFileHandle, resolved, (uint)resolved.Capacity, 0);
            Require(count > 0 && count < resolved.Capacity &&
                string.Equals(resolved.ToString(), @"\\?\" + path, StringComparison.OrdinalIgnoreCase));
            Require(file.Length >= 24 && file.Length <= Math.Min(remaining, 16 * MiB));
            var bytes = new byte[(int)file.Length];
            await file.ReadExactlyAsync(bytes,cancel).ConfigureAwait(false);
            pictures.Add(new Picture(bytes, Identify(bytes)));
            remaining -= bytes.Length;
        }
        return pictures;
    }
}
