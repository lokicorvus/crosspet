; 安装向导的中文。Inno Setup 6.7 不自带简体中文，这里盖在它的英文（Default.isl）上面；没列的是这个安装器用不到、或极少见的报错。
[LangOptions]
LanguageName=简体中文
LanguageID=$0804
LanguageCodePage=936

[Messages]
SetupAppTitle=安装
SetupWindowTitle=安装 %1
UninstallAppTitle=卸载
UninstallAppFullTitle=卸载 %1
InformationTitle=提示
ConfirmTitle=确认
ErrorTitle=出错了

LdrCannotCreateTemp=没法创建临时文件，安装已停止
LdrCannotExecTemp=没法运行临时文件夹里的文件，安装已停止
LastErrorMessage=%1。%n%n错误 %2：%3
SetupFileMissing=安装文件夹里缺少文件 %1，请重新下载安装包。
SetupFileCorrupt=安装包已损坏，请重新下载。
SetupFileCorruptOrWrongVer=安装包已损坏或版本不对，请重新下载。
SetupAlreadyRunning=安装程序已经在运行了。
WindowsVersionNotSupported=这个程序不支持你现在的 Windows 版本。
WinVersionTooLowError=需要 %1 %2 或更高版本。
ErrorCreatingDir=没法创建文件夹“%1”
ErrorTooManyFilesInDir=文件夹“%1”里的文件太多，没法再创建文件

ExitSetupTitle=退出安装
ExitSetupMessage=还没安装完，现在退出就不会装上。%n%n以后可以重新运行安装程序。%n%n要退出吗？
AboutSetupMenuItem=关于安装程序(&A)...
AboutSetupTitle=关于安装程序
AboutSetupMessage=%1 版本 %2%n%3%n%n%1 主页：%n%4

ButtonBack=< 上一步(&B)
ButtonNext=下一步(&N) >
ButtonInstall=安装(&I)
ButtonOK=确定
ButtonCancel=取消
ButtonYes=是(&Y)
ButtonYesToAll=全部选是(&A)
ButtonNo=否(&N)
ButtonNoToAll=全部选否(&O)
ButtonFinish=完成(&F)
ButtonBrowse=浏览(&B)...
ButtonWizardBrowse=浏览(&R)...
ButtonNewFolder=新建文件夹(&M)

ClickNext=点“下一步”继续，点“取消”退出。
BrowseDialogTitle=选择文件夹
BrowseDialogLabel=在下面选一个文件夹，然后点“确定”。
NewFolderName=新建文件夹
WelcomeLabel1=欢迎安装 [name]
WelcomeLabel2=接下来会在你的电脑上安装 [name/ver]。

WizardSelectDir=选择安装位置
SelectDirDesc=把 [name] 装到哪里？
SelectDirLabel3=[name] 会装到下面这个文件夹。
SelectDirBrowseLabel=点“下一步”继续。想装到别的地方，点“浏览”。
DiskSpaceGBLabel=至少需要 [gb] GB 可用空间。
DiskSpaceMBLabel=至少需要 [mb] MB 可用空间。
CannotInstallToNetworkDrive=不能装到网络驱动器上。
CannotInstallToUNCPath=不能装到网络路径上。
InvalidPath=请填带盘符的完整路径，例如：%n%nD:\CrossPet
InvalidDrive=选的磁盘不存在或打不开，请换一个。
DiskSpaceWarningTitle=磁盘空间不够
DiskSpaceWarning=至少需要 %1 KB 可用空间，选的磁盘只剩 %2 KB。%n%n仍要继续吗？
DirNameTooLong=文件夹名或路径太长。
InvalidDirName=文件夹名不对。
BadDirName32=文件夹名不能包含这些字符：%n%n%1
DirExistsTitle=文件夹已存在
DirExists=文件夹：%n%n%1%n%n已经存在，仍要装到这里吗？
DirDoesntExistTitle=文件夹不存在
DirDoesntExist=文件夹：%n%n%1%n%n不存在，要创建吗？

WizardReady=准备安装
ReadyLabel1=可以开始安装 [name] 了。
ReadyLabel2a=点“安装”开始。想改安装位置，点“上一步”。
ReadyLabel2b=点“安装”开始。
ReadyMemoDir=安装位置：
WizardPreparing=正在准备
PreparingDesc=正在准备安装 [name]。
PreviousInstallNotCompleted=上一个程序的安装或卸载还没完成，需要重启电脑。%n%n重启后请重新运行安装程序，继续安装 [name]。
CannotContinue=没法继续安装，请点“取消”退出。
ApplicationsFound=下面这些程序正在占用要更新的文件，建议让安装程序自动关闭它们。
ApplicationsFound2=下面这些程序正在占用要更新的文件，建议让安装程序自动关闭它们，装完会尝试重新打开。
CloseApplications=自动关闭这些程序(&A)
DontCloseApplications=不关闭(&D)
ErrorCloseApplications=有些程序没能自动关闭，建议先手动关掉再继续。
PrepareToInstallNeedsRestart=需要重启电脑。重启后请重新运行安装程序，继续安装 [name]。%n%n现在重启吗？

WizardInstalling=正在安装
InstallingLabel=正在安装 [name]，请稍等。
FinishedHeadingLabel=[name] 安装完成
FinishedLabelNoIcons=[name] 已经装好了。
FinishedLabel=[name] 已经装好了，可以从开始菜单打开。
ClickFinish=点“完成”退出。
FinishedRestartLabel=需要重启电脑才能装完 [name]。现在重启吗？
FinishedRestartMessage=需要重启电脑才能装完 [name]。%n%n现在重启吗？
YesRadio=是，现在重启(&Y)
NoRadio=否，稍后自己重启(&N)
RunEntryExec=运行 %1

SetupAborted=没有安装成功。%n%n请解决问题后重新运行安装程序。
AbortRetryIgnoreSelectAction=请选择
AbortRetryIgnoreRetry=重试(&T)
AbortRetryIgnoreIgnore=忽略错误并继续(&I)
AbortRetryIgnoreCancel=取消安装
RetryCancelSelectAction=请选择
RetryCancelRetry=重试(&T)
RetryCancelCancel=取消
StatusClosingApplications=正在关闭程序...
StatusCreateDirs=正在创建文件夹...
StatusExtractFiles=正在解压文件...
StatusCreateIcons=正在创建快捷方式...
StatusCreateRegistryEntries=正在写入注册表...
StatusSavingUninstall=正在保存卸载信息...
StatusRunProgram=正在收尾...
StatusRestartingApplications=正在重新打开程序...
StatusRollback=正在撤销更改...

ErrorInternal2=内部错误：%1
ErrorFunctionFailedNoCode=%1 失败
ErrorFunctionFailed=%1 失败，错误代码 %2
ErrorFunctionFailedWithMessage=%1 失败，错误代码 %2。%n%3
ErrorExecutingProgram=没法运行文件：%n%1
FileAbortRetryIgnoreSkipNotRecommended=跳过这个文件（不推荐）(&S)
FileAbortRetryIgnoreIgnoreNotRecommended=忽略错误并继续（不推荐）(&I)
SourceIsCorrupted=安装包里的文件已损坏
ExistingFileReadOnly2=原有文件是只读的，没法替换。
ExistingFileReadOnlyRetry=去掉只读属性后重试(&R)
ExistingFileReadOnlyKeepExisting=保留原有文件(&K)
ErrorReadingExistingDest=读取原有文件时出错：
ErrorChangingAttr=修改原有文件的属性时出错：
ErrorCreatingTemp=在安装文件夹里创建文件时出错：
ErrorReadingSource=读取安装包里的文件时出错：
ErrorCopying=复制文件时出错：
ErrorReplacingExistingFile=替换原有文件时出错：
ErrorRenamingTemp=在安装文件夹里给文件改名时出错：
ErrorRestartingComputer=没能重启电脑，请手动重启。

UninstallNotFound=找不到文件“%1”，没法卸载。
UninstallOpenError=打不开文件“%1”，没法卸载
UninstallDataCorrupted=文件“%1”已损坏，没法卸载
UninstallUnsupportedVer=卸载程序认不出卸载记录“%1”的格式，没法卸载
UninstallUnknownEntry=卸载记录里有认不出的内容（%1）
ConfirmUninstall=确定要卸载 %1 吗？会撤销已接入的 AI，设置和角色会保留。
UninstallStatusLabel=正在卸载 %1，请稍等。
UninstalledAll=%1 已卸载。
UninstalledMost=%1 已卸载。%n%n有些文件没能删掉，可以手动删除。
UninstalledAndNeedsRestart=需要重启电脑才能卸载完 %1。%n%n现在重启吗？
WizardUninstalling=卸载进度
StatusUninstalling=正在卸载 %1...
ShutdownBlockReasonInstallingApp=正在安装 %1。
ShutdownBlockReasonUninstallingApp=正在卸载 %1。

[CustomMessages]
LaunchProgram=打开 %1
