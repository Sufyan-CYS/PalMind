; PalMind desktop app - setup file (Inno Setup 7). Built by scripts\build-desktop.ps1, which passes
; /DSourceDir=<dist\PalMind-Desktop> and /DIconFile=<build\palmind.ico>.
; Installs for the current user only (no admin rights) so the app can keep its database next to itself.

#ifndef SourceDir
  #define SourceDir "..\dist\PalMind-Desktop"
#endif
#ifndef IconFile
  #define IconFile "..\build\palmind.ico"
#endif
#define AppVersion "1.0.0"

[Setup]
AppId={{B59EB80F-9F98-49E4-86E4-F6B9605BC514}
AppName=PalMind
AppVerName=PalMind {#AppVersion}
AppVersion={#AppVersion}
AppPublisher=PalMind
DefaultDirName={localappdata}\Programs\PalMind
DefaultGroupName=PalMind
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
OutputDir=Output
OutputBaseFilename=PalMind-Setup
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\PalMind.exe
Compression=lzma2/max
SolidCompression=yes
LZMANumBlockThreads=4
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
CloseApplications=yes

[Languages]
Name: "arabic"; MessagesFile: "compiler:Languages\Arabic.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[CustomMessages]
arabic.DesktopIcon=أيقونة على سطح المكتب
english.DesktopIcon=Desktop shortcut
arabic.LaunchApp=افتح PalMind الآن
english.LaunchApp=Open PalMind now
arabic.MentorTask=المرشد الذكي: تثبيت Ollama ونموذج Qwen2.5 3B (حوالي 2.5 غيغا). من مجلد mentor-pack بجانب ملف التثبيت إن وُجد، وإلا من الإنترنت مرة واحدة
english.MentorTask=Smart mentor: install Ollama and the Qwen2.5 3B model (about 2.5 GB), from a mentor-pack folder next to this setup file if present, else from the internet once
arabic.MentorStatus=جارٍ تجهيز المرشد الذكي...
english.MentorStatus=Setting up the smart mentor...
arabic.MentorShortcut=إعداد المرشد الذكي
english.MentorShortcut=Set up the smart mentor
arabic.ResetShortcut=إعادة تعيين كلمة سر المعلّم
english.ResetShortcut=Reset the teacher password

[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopIcon}"
Name: "mentor"; Description: "{cm:MentorTask}"; Flags: unchecked

[Files]
; the app and its starter content; the school's data (database, backups) is created on first run and kept on uninstall
Source: "{#SourceDir}\*"; DestDir: "{app}"; Excludes: "data\database\*,data\backups\*,data\window\*,data\logs\*"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "install-mentor.ps1"; DestDir: "{app}\mentor"; Flags: ignoreversion

[Dirs]
Name: "{app}\data\database"; Flags: uninsneveruninstall
Name: "{app}\data\backups"; Flags: uninsneveruninstall

[Icons]
Name: "{group}\PalMind"; Filename: "{app}\PalMind.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\PalMind"; Filename: "{app}\PalMind.exe"; WorkingDir: "{app}"; Tasks: desktopicon
Name: "{group}\{cm:ResetShortcut}"; Filename: "{app}\PalMind.exe"; Parameters: "--reset-admin-password"; WorkingDir: "{app}"
Name: "{group}\{cm:MentorShortcut}"; Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\mentor\install-mentor.ps1"""; WorkingDir: "{app}"

[Run]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\mentor\install-mentor.ps1"" -PackDir ""{src}\mentor-pack"""; StatusMsg: "{cm:MentorStatus}"; Tasks: mentor; Flags: waituntilterminated
Filename: "{app}\PalMind.exe"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\data\window"
Type: filesandordirs; Name: "{app}\data\logs"
