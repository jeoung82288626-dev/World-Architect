# Exercise the same file writer used by the WPF host in a new isolated working folder.
$ErrorActionPreference='Stop'
$project=Split-Path -Parent $PSScriptRoot
$source=Get-Content -LiteralPath (Join-Path $project 'AtomicExport.cs') -Raw -Encoding utf8
$test=@'
public static class AtomicExportCheck
{
  public static void Run(string folder)
  {
    var target=Path.Combine(folder,"작업 원고.walib");
    static void Assert(bool ok) { if(!ok) throw new Exception("Atomic save invariant failed"); }
    using(var first=new AtomicExport(target))
    {
      File.WriteAllText(first.StagingPath,"first");
      first.Commit(5);
    }
    Assert(File.ReadAllText(target)=="first");
    using(var stopped=new AtomicExport(target))
    {
      File.WriteAllText(stopped.StagingPath,"unfinished");
    }
    Assert(File.ReadAllText(target)=="first");
    using(var shortWrite=new AtomicExport(target))
    {
      File.WriteAllText(shortWrite.StagingPath,"part");
      try { shortWrite.Commit(9000); throw new Exception("Short file accepted"); }
      catch(IOException) { }
    }
    Assert(File.ReadAllText(target)=="first");
    using(var conflict=new AtomicExport(target))
    {
      File.WriteAllText(conflict.StagingPath,"old");
      File.WriteAllText(target,"changed in another app");
      try { conflict.Commit(3); throw new Exception("Stale version overwritten"); }
      catch(IOException) { }
    }
    Assert(File.ReadAllText(target)=="changed in another app");
    using(var final=new AtomicExport(target))
    {
      File.WriteAllText(final.StagingPath,"complete");
      final.Commit(8);
    }
    Assert(File.ReadAllText(target)=="complete");
    Assert(Directory.GetFiles(folder).Length==1);
    File.Delete(target);
    Directory.Delete(folder, false);
  }
}
'@
Add-Type -TypeDefinition ("#nullable enable`nusing System;`n"+$source+"`n"+$test) -Language CSharp
$folder=[IO.Directory]::CreateDirectory((Join-Path $project ('obj\write-test-'+[guid]::NewGuid().ToString('N')))).FullName
[WorldArchitect.AtomicExportCheck]::Run($folder)
Write-Output 'PASS new destination, interruption, truncated output, concurrent update and successful replacement'
