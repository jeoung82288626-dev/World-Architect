using System.IO;

namespace WorldArchitect;

// Stage next to the selected destination so that the final rename stays on one volume.
internal sealed class AtomicExport(string target) : IDisposable
{
    private readonly FileInfo? prior = Existing(target);
    internal string StagingPath { get; } = Path.Combine(Path.GetDirectoryName(target)!,
        ".wa-" + Guid.NewGuid().ToString("N") + ".tmp");

    private static FileInfo? Existing(string path)
    {
        var file = new FileInfo(path);
        file.Refresh();
        return file.Exists ? file : null;
    }

    public void Commit(long expectedBytes)
    {
        var actual = new FileInfo(StagingPath).Length;
        if (actual == 0 || (expectedBytes > 0 && actual != expectedBytes))
            throw new IOException("파일이 완전히 기록되지 않았습니다.");
        if (prior == null)
        {
            File.Move(StagingPath, target, overwrite: false);
            return;
        }
        var current = Existing(target);
        if (current == null || current.LastWriteTimeUtc != prior.LastWriteTimeUtc || current.Length != prior.Length)
            throw new IOException("저장 중 대상 파일이 변경되었습니다. 다른 이름으로 다시 저장하세요.");
        File.Replace(StagingPath, target, null);
    }

    public void Dispose()
    {
        try { File.Delete(StagingPath); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
