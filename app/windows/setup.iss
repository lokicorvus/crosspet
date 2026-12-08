#ifndef Payload
  #error Pass /DPayload=<absolute path to the staged CrossPet folder>
#endif
#ifndef OutputFolder
  #error Pass /DOutputFolder=<absolute output directory>
#endif
#ifndef AppVersion
  #error Pass /DAppVersion=<version from VERSION>
#endif

[Setup]
AppId=CrossPet
AppName=CrossPet
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\CrossPet
DisableDirPage=no
UsePreviousAppDir=yes
DirExistsWarning=no
PrivilegesRequired=lowest
MinVersion=10.0.18362
CloseApplications=yes
CloseApplicationsFilter=CrossPet.exe,python.exe,pythonw.exe
RestartApplications=no
UninstallDisplayIcon={app}\AppIcon.ico
SetupIconFile={#Payload}\AppIcon.ico
OutputDir={#OutputFolder}
OutputBaseFilename=CrossPet-Windows-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Excludes: "install.cmd,install.ps1,uninstall.cmd"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\CrossPet"; Filename: "{app}\CrossPet.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\python\python.exe"; Parameters: "-X utf8 ""{app}\tools\integrate.py"" refresh"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated
Filename: "{app}\CrossPet.exe"; Description: "{cm:LaunchProgram,CrossPet}"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent

[Code]
const
  RunKey = 'Software\Microsoft\Windows\CurrentVersion\Run';

function InstallLocationFile(): String;
begin
  Result := ExpandConstant('{localappdata}\CrossPet\windows-install-path.txt');
end;

function RecordedExe(): String;
var
  Raw: AnsiString;
begin
  Result := '';
  if LoadStringFromFile(InstallLocationFile(), Raw) then
    Result := Trim(UTF8Decode(Raw));
end;

function DestinationProblem(): String;
var
  Dest, Existing, Legacy, DataPath: String;
  FindRec: TFindRec;
begin
  Result := '';
  Dest := RemoveBackslashUnlessRoot(ExpandConstant('{app}'));
  DataPath := ExpandConstant('{localappdata}\CrossPet');
  if (CompareText(Dest, DataPath) = 0) or (Pos(Lowercase(AddBackslash(DataPath)), Lowercase(AddBackslash(Dest))) = 1) then begin
    Result := 'Choose a program folder outside the CrossPet user data directory.';
    Exit;
  end;
  Existing := RecordedExe();
  Legacy := ExpandConstant('{localappdata}\Programs\CrossPet\CrossPet.exe');
  if FileExists(Existing) then begin
    if CompareText(ExtractFileDir(Existing), Dest) <> 0 then
      Result := 'CrossPet is already installed. To move it, uninstall the current copy in Windows Settings first. Your data will be kept.';
  end else if FileExists(Legacy) then
    Result := 'Please run uninstall.cmd from the old CrossPet installation before switching to Setup. Your settings and custom characters will be kept.'
  else if FindFirst(AddBackslash(Dest) + '*', FindRec) then begin
    try
      repeat
        if (FindRec.Name <> '.') and (FindRec.Name <> '..') then begin
          Result := 'Choose an empty folder for the first installation.';
          Break;
        end;
      until not FindNext(FindRec);
    finally
      FindClose(FindRec);
    end;
  end;
end;

function NextButtonClick(CurPageID: Integer): Boolean;
var
  Problem: String;
begin
  Result := True;
  if CurPageID = wpSelectDir then begin
    Problem := DestinationProblem();
    Result := Problem = '';
    if not Result then MsgBox(Problem, mbError, MB_OK);
  end;
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  Result := DestinationProblem();
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Exe, Old: String;
begin
  if CurStep <> ssPostInstall then Exit;
  Exe := ExpandConstant('{app}\CrossPet.exe');
  if not ForceDirectories(ExtractFileDir(InstallLocationFile())) or
     not SaveStringToFile(InstallLocationFile(), UTF8Encode(Exe), False) then
    RaiseException('Could not record the CrossPet installation path.');
  if RegQueryStringValue(HKCU, RunKey, 'CrossPet', Old) then
    RegWriteStringValue(HKCU, RunKey, 'CrossPet', '"' + Exe + '"');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ExitCode: Integer;
begin
  if CurUninstallStep = usUninstall then begin
    if not Exec(ExpandConstant('{sys}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\uninstall.ps1') +
      '" -Target "' + ExpandConstant('{app}') + '" -CleanupOnly', ExpandConstant('{app}'),
      SW_HIDE, ewWaitUntilTerminated, ExitCode) or (ExitCode <> 0) then
      RaiseException('Could not disconnect CrossPet from your AI tools. See %LOCALAPPDATA%\CrossPet\uninstall.log.');
  end;
  if (CurUninstallStep = usPostUninstall) and
     (CompareText(RecordedExe(), ExpandConstant('{app}\CrossPet.exe')) = 0) then
    DeleteFile(InstallLocationFile());
end;
