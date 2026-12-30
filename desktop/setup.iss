; BLACK MARKET PC 설치 파일 (Inno Setup 7). desktop/build.mjs가 버전(GameVersion)을 넣어 부른다.
; 묻는 화면이 없다: 두 번 누르면 바로 설치하고 게임을 켠다. 관리자 권한 없이 지금 쓰는 사용자에게만 설치한다: 프로그램은 %LOCALAPPDATA%\Programs\BLACK MARKET, 기록은 %LOCALAPPDATA%\BLACK MARKET
#define Game "BLACK MARKET"
#define WebView2 "{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"

[Setup]
AppId={{7D0C5B0E-52C4-4C0B-9B1E-3A6B0E9A41F7}
AppName={#Game}
AppVersion={#GameVersion}
AppVerName={#Game}: 괴물의 비밀
AppPublisher=sungsoo-p
AppPublisherURL=https://sungsoo-p.github.io/black-market-game/
VersionInfoVersion={#GameVersion}
SetupArchitecture=x64
MinVersion=10.0.17763
PrivilegesRequired=lowest
; 사용자 폴더를 다른 드라이브로 옮겨(정션) 둔 PC에서도 설치되게 끈다. 관리자 권한을 쓰지 않으므로 이것이 막으려는 위험이 없다
RedirectionGuard=no
DefaultDirName={autopf}\{#Game}
DisableDirPage=yes
DisableProgramGroupPage=yes
DisableReadyPage=yes
DisableFinishedPage=yes
AppMutex=BLACK MARKET running
SourceDir=out\app
OutputDir=..
OutputBaseFilename=BLACK-MARKET-Setup
SetupIconFile=..\..\..\icons\icon.ico
UninstallDisplayIcon={app}\BlackMarket.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern dark

[Languages]
Name: ko; MessagesFile: compiler:Languages\Korean.isl

[Messages]
SetupAppRunningError=게임이 켜져 있습니다.%n%n게임을 끈 뒤 [확인]을 누르세요.
UninstallAppRunningError=게임이 켜져 있습니다.%n%n게임을 끈 뒤 [확인]을 누르세요.

[Files]
Source: *; DestDir: {app}; Flags: ignoreversion
; 윈도우 11에는 들어 있다. 없는 윈도우 10에서만 마이크로소프트에서 받아 설치한다
Source: "https://go.microsoft.com/fwlink/p/?LinkId=2124703"; DestDir: {tmp}; DestName: webview2.exe; ExternalSize: 2000000; Flags: external download ignoreversion deleteafterinstall; Check: not HasWebView2

[Icons]
Name: {autoprograms}\{#Game}; Filename: {app}\BlackMarket.exe
Name: {autodesktop}\{#Game}; Filename: {app}\BlackMarket.exe

[Run]
Filename: {tmp}\webview2.exe; Parameters: /silent /install; StatusMsg: 게임 화면을 그리는 WebView2를 설치하는 중입니다...; Check: not HasWebView2
Filename: {app}\BlackMarket.exe; Flags: nowait skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: {localappdata}\{#Game}\web
Type: files; Name: {localappdata}\{#Game}\window.txt
Type: dirifempty; Name: {localappdata}\{#Game}

[Code]
function HasWebView2: Boolean;
var V: String;
begin
  Result := (RegQueryStringValue(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{#WebView2}', 'pv', V) and (V <> '') and (V <> '0.0.0.0'))
    or (RegQueryStringValue(HKCU, 'SOFTWARE\Microsoft\EdgeUpdate\Clients\{#WebView2}', 'pv', V) and (V <> '') and (V <> '0.0.0.0'));
end;

// 묻는 화면을 모두 꺼도 '설치 준비 완료'는 한 번 나온다(Inno Setup의 규칙). 그 [설치]를 대신 누른다
procedure CurPageChanged(CurPageID: Integer);
begin
  if (CurPageID = wpReady) and not WizardSilent then PostMessage(WizardForm.NextButton.Handle, $F5, 0, 0);
end;

// 기록은 묻고 지운다. 조용히 제거할 때는 남긴다
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var Dir: String; I: Integer;
begin
  Dir := ExpandConstant('{localappdata}\{#Game}');
  if (CurUninstallStep <> usUninstall) or not DirExists(Dir + '\data') then exit;
  if SuppressibleMsgBox('저장된 기록(이어하기, 최고 기록)도 지울까요?' + #13#10#13#10 + '[아니요]를 누르면 남겨 두고, 다시 설치하면 이어서 할 수 있습니다.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) <> IDYES then exit;
  for I := 1 to 10 do if DelTree(Dir + '\data', True, True, True) then break else Sleep(500);   // 방금 닫은 게임이 파일을 놓을 때까지
end;
