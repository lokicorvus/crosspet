; 由 setup-zh.isl 转成的繁体（台湾用词），改了那份要一起改
[LangOptions]
LanguageName=繁體中文
LanguageID=$0404
LanguageCodePage=950

[Messages]
SetupAppTitle=安裝
SetupWindowTitle=安裝 %1
UninstallAppTitle=解除安裝
UninstallAppFullTitle=解除安裝 %1
InformationTitle=提示
ConfirmTitle=確認
ErrorTitle=出錯了

LdrCannotCreateTemp=沒法建立暫時檔案，安裝已停止
LdrCannotExecTemp=沒法執行暫時資料夾裡的檔案，安裝已停止
LastErrorMessage=%1。%n%n錯誤 %2：%3
SetupFileMissing=安裝資料夾裡缺少檔案 %1，請重新下載安裝檔。
SetupFileCorrupt=安裝檔已損壞，請重新下載。
SetupFileCorruptOrWrongVer=安裝檔已損壞或版本不對，請重新下載。
SetupAlreadyRunning=安裝程式已經在執行了。
WindowsVersionNotSupported=這個程式不支援你現在的 Windows 版本。
WinVersionTooLowError=需要 %1 %2 或更高版本。
ErrorCreatingDir=沒法建立資料夾「%1」
ErrorTooManyFilesInDir=資料夾「%1」裡的檔案太多，沒法再建立檔案

ExitSetupTitle=退出安裝
ExitSetupMessage=還沒安裝完，現在退出就不會裝上。%n%n以後可以重新執行安裝程式。%n%n要退出嗎？
AboutSetupMenuItem=關於安裝程式(&A)...
AboutSetupTitle=關於安裝程式
AboutSetupMessage=%1 版本 %2%n%3%n%n%1 主頁：%n%4

ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安裝(&I)
ButtonOK=確定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonYesToAll=全部選是(&A)
ButtonNo=否(&N)
ButtonNoToAll=全部選否(&O)
ButtonFinish=完成(&F)
ButtonBrowse=瀏覽(&B)...
ButtonWizardBrowse=瀏覽(&R)...
ButtonNewFolder=新建資料夾(&M)

ClickNext=點「下一步」繼續，點「取消」退出。
BrowseDialogTitle=選擇資料夾
BrowseDialogLabel=在下面選一個資料夾，然後點「確定」。
NewFolderName=新建資料夾
WelcomeLabel1=歡迎安裝 [name]
WelcomeLabel2=接下來會在你的電腦上安裝 [name/ver]。

WizardSelectDir=選擇安裝位置
SelectDirDesc=把 [name] 裝到哪裡？
SelectDirLabel3=[name] 會裝到下面這個資料夾。
SelectDirBrowseLabel=點「下一步」繼續。想裝到別的地方，點「瀏覽」。
DiskSpaceGBLabel=至少需要 [gb] GB 可用空間。
DiskSpaceMBLabel=至少需要 [mb] MB 可用空間。
CannotInstallToNetworkDrive=不能裝到網路驅動器上。
CannotInstallToUNCPath=不能裝到網路路徑上。
InvalidPath=請填帶盤符的完整路徑，例如：%n%nD:\CrossPet
InvalidDrive=選的磁碟不存在或打不開，請換一個。
DiskSpaceWarningTitle=磁碟空間不夠
DiskSpaceWarning=至少需要 %1 KB 可用空間，選的磁碟只剩 %2 KB。%n%n仍要繼續嗎？
DirNameTooLong=資料夾名或路徑太長。
InvalidDirName=資料夾名不對。
BadDirName32=資料夾名不能包含這些字元：%n%n%1
DirExistsTitle=資料夾已存在
DirExists=資料夾：%n%n%1%n%n已經存在，仍要裝到這裡嗎？
DirDoesntExistTitle=資料夾不存在
DirDoesntExist=資料夾：%n%n%1%n%n不存在，要建立嗎？

WizardReady=準備安裝
ReadyLabel1=可以開始安裝 [name] 了。
ReadyLabel2a=點「安裝」開始。想改安裝位置，點「上一步」。
ReadyLabel2b=點「安裝」開始。
ReadyMemoDir=安裝位置：
WizardPreparing=正在準備
PreparingDesc=正在準備安裝 [name]。
PreviousInstallNotCompleted=上一個程式的安裝或解除安裝還沒完成，需要重新啟動電腦。%n%n重新啟動後請重新執行安裝程式，繼續安裝 [name]。
CannotContinue=沒法繼續安裝，請點「取消」退出。
ApplicationsFound=下面這些程式正在佔用要更新的檔案，建議讓安裝程式自動關閉它們。
ApplicationsFound2=下面這些程式正在佔用要更新的檔案，建議讓安裝程式自動關閉它們，裝完會嘗試重新打開。
CloseApplications=自動關閉這些程式(&A)
DontCloseApplications=不關閉(&D)
ErrorCloseApplications=有些程式沒能自動關閉，建議先手動關掉再繼續。
PrepareToInstallNeedsRestart=需要重新啟動電腦。重新啟動後請重新執行安裝程式，繼續安裝 [name]。%n%n現在重新啟動嗎？

WizardInstalling=正在安裝
InstallingLabel=正在安裝 [name]，請稍等。
FinishedHeadingLabel=[name] 安裝完成
FinishedLabelNoIcons=[name] 已經裝好了。
FinishedLabel=[name] 已經裝好了，可以從開始選單打開。
ClickFinish=點「完成」退出。
FinishedRestartLabel=需要重新啟動電腦才能裝完 [name]。現在重新啟動嗎？
FinishedRestartMessage=需要重新啟動電腦才能裝完 [name]。%n%n現在重新啟動嗎？
YesRadio=是，現在重新啟動(&Y)
NoRadio=否，稍後自己重新啟動(&N)
RunEntryExec=執行 %1

SetupAborted=沒有安裝成功。%n%n請解決問題後重新執行安裝程式。
AbortRetryIgnoreSelectAction=請選擇
AbortRetryIgnoreRetry=重試(&T)
AbortRetryIgnoreIgnore=忽略錯誤並繼續(&I)
AbortRetryIgnoreCancel=取消安裝
RetryCancelSelectAction=請選擇
RetryCancelRetry=重試(&T)
RetryCancelCancel=取消
StatusClosingApplications=正在關閉程式...
StatusCreateDirs=正在建立資料夾...
StatusExtractFiles=正在解壓檔案...
StatusCreateIcons=正在建立捷徑...
StatusCreateRegistryEntries=正在寫入登錄檔...
StatusSavingUninstall=正在儲存解除安裝資訊...
StatusRunProgram=正在收尾...
StatusRestartingApplications=正在重新打開程式...
StatusRollback=正在撤銷更改...

ErrorInternal2=內部錯誤：%1
ErrorFunctionFailedNoCode=%1 失敗
ErrorFunctionFailed=%1 失敗，錯誤程式碼 %2
ErrorFunctionFailedWithMessage=%1 失敗，錯誤程式碼 %2。%n%3
ErrorExecutingProgram=沒法執行檔案：%n%1
FileAbortRetryIgnoreSkipNotRecommended=跳過這個檔案（不推薦）(&S)
FileAbortRetryIgnoreIgnoreNotRecommended=忽略錯誤並繼續（不推薦）(&I)
SourceIsCorrupted=安裝檔裡的檔案已損壞
ExistingFileReadOnly2=原有檔案是只讀的，沒法替換。
ExistingFileReadOnlyRetry=去掉只讀屬性後重試(&R)
ExistingFileReadOnlyKeepExisting=保留原有檔案(&K)
ErrorReadingExistingDest=讀取原有檔案時出錯：
ErrorChangingAttr=修改原有檔案的屬性時出錯：
ErrorCreatingTemp=在安裝資料夾裡建立檔案時出錯：
ErrorReadingSource=讀取安裝檔裡的檔案時出錯：
ErrorCopying=複製檔案時出錯：
ErrorReplacingExistingFile=替換原有檔案時出錯：
ErrorRenamingTemp=在安裝資料夾裡給檔案改名時出錯：
ErrorRestartingComputer=沒能重新啟動電腦，請手動重新啟動。

UninstallNotFound=找不到檔案「%1」，沒法解除安裝。
UninstallOpenError=打不開檔案「%1」，沒法解除安裝
UninstallDataCorrupted=檔案「%1」已損壞，沒法解除安裝
UninstallUnsupportedVer=解除安裝程式認不出解除安裝記錄「%1」的格式，沒法解除安裝
UninstallUnknownEntry=解除安裝記錄裡有認不出的內容（%1）
ConfirmUninstall=確定要解除安裝 %1 嗎？會撤銷已接入的 AI，設定和角色會保留。
UninstallStatusLabel=正在解除安裝 %1，請稍等。
UninstalledAll=%1 已解除安裝。
UninstalledMost=%1 已解除安裝。%n%n有些檔案沒能刪掉，可以手動刪除。
UninstalledAndNeedsRestart=需要重新啟動電腦才能解除安裝完 %1。%n%n現在重新啟動嗎？
WizardUninstalling=解除安裝進度
StatusUninstalling=正在解除安裝 %1...
ShutdownBlockReasonInstallingApp=正在安裝 %1。
ShutdownBlockReasonUninstallingApp=正在解除安裝 %1。

[CustomMessages]
LaunchProgram=打開 %1
