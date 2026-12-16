; Inno Setup 6 script for Torball-Turniere. DRAFT - not yet compiled or run.
; Build the package first:  node scripts/baue-windows-paket.mjs --node=... --winsw=...
; then:                     iscc installer\windows\torball-turniere.iss
;
; An update is the same installer with a newer package: the files are replaced, server.env and the
; data in %ProgramData%\Torball-Turniere stay, einrichten.ps1 re-creates the service.

#define Paket "..\..\dist-paket\Torball-Turniere"
#define AppVersion "0.1.0"

[Setup]
AppId={{14B99D2E-A88B-4501-8A63-D062C74E7144}
AppName=Torball-Turniere
AppVersion={#AppVersion}
AppPublisher=Torball-Turniere
DefaultDirName=C:\Torball-Turniere\App
DisableDirPage=yes
DefaultGroupName=Torball-Turniere
DisableProgramGroupPage=yes
PrivilegesRequired=admin
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\..\dist-paket
OutputBaseFilename=Torball-Turniere-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
; Screen readers read the classic wizard pages; no custom images or animations.

[Languages]
Name: "de"; MessagesFile: "compiler:Languages\German.isl"

[Tasks]
Name: "netzwerk"; Description: "Auch andere Geräte im selben Netz (z. B. Tablets in der Halle) dürfen zugreifen"; Flags: checkedonce
Name: "desktop"; Description: "Verknüpfung auf dem Desktop"

[Files]
Source: "{#Paket}\*"; DestDir: "{app}"; Flags: recursesubdirs createallsubdirs ignoreversion

[Icons]
Name: "{autodesktop}\Torball-Turniere"; Filename: "{app}\oeffnen.cmd"; Tasks: desktop
Name: "{autoprograms}\Torball-Turniere"; Filename: "{app}\oeffnen.cmd"

[Run]
Filename: "powershell.exe"; \
  Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\einrichten.ps1"" {code:NetzwerkSchalter}"; \
  StatusMsg: "Datenbank und Dienst werden eingerichtet ..."; Flags: waituntilterminated

[UninstallRun]
Filename: "{app}\dienst\torball-dienst.exe"; Parameters: "stop"; Flags: runhidden; RunOnceId: "DienstStop"
Filename: "{app}\dienst\torball-dienst.exe"; Parameters: "uninstall"; Flags: runhidden; RunOnceId: "DienstWeg"
; Deliberately NOT removed: CouchDB and the data in %ProgramData%\Torball-Turniere. Removing the app
; must never delete tournaments by accident; that stays a separate, explicit step.

[Code]
function NetzwerkSchalter(Param: String): String;
begin
  if WizardIsTaskSelected('netzwerk') then Result := '-Netzwerk' else Result := '';
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  Lines: TArrayOfString;
begin
  if CurStep = ssPostInstall then
  begin
    { The shortcut reads the port chosen at setup time. }
    SetArrayLength(Lines, 4);
    Lines[0] := '@echo off';
    Lines[1] := 'set /p PORT=<"%ProgramData%\Torball-Turniere\anschluss.txt"';
    Lines[2] := 'start "" "http://localhost:%PORT%/"';
    Lines[3] := '';
    SaveStringsToFile(ExpandConstant('{app}\oeffnen.cmd'), Lines, False);
  end;
end;
