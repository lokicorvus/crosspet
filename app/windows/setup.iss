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
DisableProgramGroupPage=yes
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
; 按 Windows 的显示语言选，都不是就英文
ShowLanguageDialog=auto
; Inno 6.7 起默认打开 RedirectionGuard，子进程会跟着带上：接入工具拆不掉 DeepSeek 插件的目录联接（WinError 448），
; 装完直接打开的桌宠、桌宠再打开的 AI 也会带上。它防的是有管理员权限的安装器被普通程序骗，我们不要管理员权限，用不上
#if Ver >= EncodeVer(6, 7, 0)
RedirectionGuard=no
#endif

[Languages]
Name: "en"; MessagesFile: "compiler:Default.isl"
Name: "zh"; MessagesFile: "compiler:Default.isl,setup-zh.isl"
Name: "tw"; MessagesFile: "compiler:Default.isl,setup-zh-hant.isl"


[CustomMessages]
en.DataFolder=This folder holds your CrossPet settings and characters. Please choose another one.
zh.DataFolder=这里是 CrossPet 存设置和角色的地方，请换一个文件夹安装。
tw.DataFolder=這裡是 CrossPet 存設定和角色的地方，請換一個資料夾安裝。
en.AlreadyInstalled=CrossPet is already installed. To move it, uninstall it in Windows Settings first. Your settings and characters will be kept.
zh.AlreadyInstalled=已经装过 CrossPet 了。想换位置，请先在 Windows 设置的「已安装的应用」里卸载，设置和角色会保留。
tw.AlreadyInstalled=已經裝過 CrossPet 了。想換位置，請先在 Windows 設定的「已安裝的應用」裡解除安裝，設定和角色會保留。
en.OldZip=The ZIP version of CrossPet is installed. Please run uninstall.cmd in its folder first. Your settings and custom characters will be kept.
zh.OldZip=检测到 ZIP 版的 CrossPet。请先运行旧安装目录里的 uninstall.cmd 再来安装，设置和自己加的角色会保留。
tw.OldZip=檢測到 ZIP 版的 CrossPet。請先執行舊安裝目錄裡的 uninstall.cmd 再來安裝，設定和自己加的角色會保留。
en.NeedEmpty=Please choose an empty folder for the first installation.
zh.NeedEmpty=第一次安装请选一个空文件夹。
tw.NeedEmpty=第一次安裝請選一個空資料夾。
en.NoRecord=Could not record where CrossPet is installed.
zh.NoRecord=没能记下 CrossPet 的安装位置。
tw.NoRecord=沒能記下 CrossPet 的安裝位置。
en.UninstallStopped=CrossPet was not uninstalled. If it is still running, quit it from its right-click menu and try again. Details: %LOCALAPPDATA%\CrossPet\uninstall.log.
zh.UninstallStopped=卸载没有完成。CrossPet 还开着的话，请先右键退出再试。详情见 %LOCALAPPDATA%\CrossPet\uninstall.log。
tw.UninstallStopped=解除安裝沒有完成。CrossPet 還開著的話，請先按右鍵退出再試。詳情見 %LOCALAPPDATA%\CrossPet\uninstall.log。

[Files]
Source: "{#Payload}\*"; DestDir: "{app}"; Excludes: "install.cmd,install.ps1,uninstall.cmd"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userprograms}\CrossPet"; Filename: "{app}\CrossPet.exe"; WorkingDir: "{app}"

[Run]
Filename: "{app}\python\python.exe"; Parameters: "-X utf8 ""{app}\tools\integrate.py"" refresh"; WorkingDir: "{app}"; Flags: runhidden waituntilterminated
Filename: "{app}\CrossPet.exe"; Description: "{cm:LaunchProgram,CrossPet}"; WorkingDir: "{app}"; Flags: postinstall nowait skipifsilent
; 桌宠里点「更新」是静默安装（/VERYSILENT）：装完直接把她打开
Filename: "{app}\CrossPet.exe"; WorkingDir: "{app}"; Flags: nowait skipifnotsilent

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
    Result := CustomMessage('DataFolder');
    Exit;
  end;
  Existing := RecordedExe();
  Legacy := ExpandConstant('{localappdata}\Programs\CrossPet\CrossPet.exe');
  if FileExists(Existing) then begin
    if CompareText(ExtractFileDir(Existing), Dest) <> 0 then
      Result := CustomMessage('AlreadyInstalled');
  end else if FileExists(Legacy) then
    Result := CustomMessage('OldZip')
  else if FindFirst(AddBackslash(Dest) + '*', FindRec) then begin
    try
      repeat
        if (FindRec.Name <> '.') and (FindRec.Name <> '..') then begin
          Result := CustomMessage('NeedEmpty');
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

{ 1.4.3 以前的版本把皮肤装进了安装目录，更新时安装程序不会删旧文件。数据目录里有一份，这里的用不上了，删掉。
  删不掉也没关系：程序启动时不会再用它（PackStore.ShouldSync） }
procedure RemoveBundledSkins();
var
  Root, Dir: String;
  Info: AnsiString;
  FindRec: TFindRec;
begin
  Root := ExpandConstant('{app}\characters\');
  if not FindFirst(Root + '*', FindRec) then Exit;
  try
    repeat
      Dir := Root + FindRec.Name;
      if (FindRec.Attributes and FILE_ATTRIBUTE_DIRECTORY <> 0) and (FindRec.Name <> '.') and (FindRec.Name <> '..') and
         not FileExists(Dir + '\.crosspet-pack.json') and
         LoadStringFromFile(Dir + '\character.json', Info) and (Pos('"skinOf"', String(Info)) > 0) then
        DelTree(Dir, True, True, True);
    until not FindNext(FindRec);
  finally
    FindClose(FindRec);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Exe, Old: String;
begin
  if CurStep <> ssPostInstall then Exit;
  RemoveBundledSkins();
  Exe := ExpandConstant('{app}\CrossPet.exe');
  if not ForceDirectories(ExtractFileDir(InstallLocationFile())) or
     not SaveStringToFile(InstallLocationFile(), UTF8Encode(Exe), False) then
    RaiseException(CustomMessage('NoRecord'));
  if RegQueryStringValue(HKCU, RunKey, 'CrossPet', Old) then
    RegWriteStringValue(HKCU, RunKey, 'CrossPet', '"' + Exe + '"');
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ExitCode: Integer;
begin
  if CurUninstallStep = usUninstall then begin
    // 要用 64 位的 PowerShell（sysnative）：卸载器是 32 位的，sys 给的 PowerShell 也是 32 位，看不到 64 位 CrossPet 的路径，关不掉它
    if not Exec(ExpandConstant('{sysnative}\WindowsPowerShell\v1.0\powershell.exe'),
      '-NoProfile -ExecutionPolicy Bypass -File "' + ExpandConstant('{app}\uninstall.ps1') +
      '" -Target "' + ExpandConstant('{app}') + '" -CleanupOnly', ExpandConstant('{app}'),
      SW_HIDE, ewWaitUntilTerminated, ExitCode) or (ExitCode <> 0) then
      RaiseException(CustomMessage('UninstallStopped'));
  end;
  if (CurUninstallStep = usPostUninstall) and
     (CompareText(RecordedExe(), ExpandConstant('{app}\CrossPet.exe')) = 0) then
    DeleteFile(InstallLocationFile());
end;
