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

[Tasks]
Name: "desktopicon"; Description: "{cm:DesktopIcon}"

[Files]
; the app and its starter content; the school's database (data\database) is created on first run and kept on uninstall
Source: "{#SourceDir}\*"; DestDir: "{app}"; Excludes: "data\database\*,data\window\*,data\logs\*"; Flags: ignoreversion recursesubdirs createallsubdirs

[Dirs]
Name: "{app}\data\database"; Flags: uninsneveruninstall

[Icons]
Name: "{group}\PalMind"; Filename: "{app}\PalMind.exe"; WorkingDir: "{app}"
Name: "{autodesktop}\PalMind"; Filename: "{app}\PalMind.exe"; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\PalMind.exe"; Description: "{cm:LaunchApp}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{app}\data\window"
Type: filesandordirs; Name: "{app}\data\logs"
