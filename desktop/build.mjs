// PC 설치 파일 만들기: dist/index.html을 담아 desktop/out/BLACK-MARKET-Setup.exe를 만든다. 윈도우에서 npm run desktop
// 컴파일러는 윈도우에 들어 있는 것을 쓴다. WebView2 라이브러리와 Inno Setup은 nuget.org에서 한 번 받아 desktop/tools에 둔다(내용이 바뀌면 멈춘다).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const here = import.meta.dirname, root = resolve(here, '..'), tools = join(here, 'tools'), out = join(here, 'out'), app = join(out, 'app');
const PACKS = {
  'microsoft.web.webview2': ['1.0.4443.33', 'a570cb0767db31c525040c4f889aa32cedbd71ff92d5fc2e0e98b85f9530d44b'],
  'tools.innosetup': ['7.1.1', '116cc1548c861f2f9bb9aef9b3017ed834e49804b6435853a8b6ba2e8f76ba67'],
};
for (const [id, [ver, sha]] of Object.entries(PACKS)) {
  const dir = join(tools, id), zip = join(tools, id + '.zip');
  if (existsSync(join(dir, ver))) continue;
  console.log('받는 중:', id, ver);
  const r = await fetch(`${process.env.NUGET || 'https://api.nuget.org/v3-flatcontainer'}/${id}/${ver}/${id}.${ver}.nupkg`), b = Buffer.from(await r.arrayBuffer());
  if (!r.ok || createHash('sha256').update(b).digest('hex') !== sha) throw new Error(`${id} ${ver}: 받은 파일이 적어 둔 것과 다릅니다 (HTTP ${r.status})`);
  rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true }); writeFileSync(zip, b);
  execFileSync(join(process.env.SystemRoot, 'System32/tar.exe'), ['-xf', zip, '-C', dir]); rmSync(zip); writeFileSync(join(dir, ver), '');
}

// 프로그램: exe 하나와 WebView2 라이브러리 셋, 게임 한 장
const version = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version, page = join(root, 'dist/index.html'), wv = join(tools, 'microsoft.web.webview2');
if (!existsSync(page) || !readFileSync(page, 'utf8').includes('__bmApp')) throw new Error('dist/index.html이 없거나 옛 것입니다. 먼저 npm run build');
rmSync(out, { recursive: true, force: true }); mkdirSync(app, { recursive: true });
const DLL = ['lib/net462/Microsoft.Web.WebView2.Core.dll', 'lib/net462/Microsoft.Web.WebView2.WinForms.dll', 'runtimes/win-x64/native/WebView2Loader.dll'].map((f) => join(wv, f));
for (const f of DLL) copyFileSync(f, join(app, f.split(/[\\/]/).pop()));
writeFileSync(join(app, 'WebView2 license.txt'), '\ufeff' + readFileSync(join(wv, 'LICENSE.txt'), 'utf8') + '\r\n\r\n' + readFileSync(join(wv, 'NOTICE.txt'), 'utf8'));
copyFileSync(page, join(app, 'game.html'));   // 파일 시각(만든 때)이 그대로 따라간다: 프로그램이 이것으로 새 버전인지 가린다
writeFileSync(join(out, 'version.cs'), `[assembly: System.Reflection.AssemblyVersion("${version}")]`);
execFileSync(join(process.env.SystemRoot, 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'), ['/nologo', '/target:winexe', '/platform:x64', '/optimize+', '/codepage:65001', '/warnaserror+', `/out:${join(app, 'BlackMarket.exe')}`,
  `/win32icon:${join(root, 'icons/icon.ico')}`, `/resource:${join(root, 'icons/icon.ico')},icon.ico`, `/win32manifest:${join(here, 'app.manifest')}`, ...DLL.slice(0, 2).map((f) => '/r:' + f), join(here, 'BlackMarket.cs'), join(out, 'version.cs')], { stdio: 'inherit' });

// 설치 파일
execFileSync(join(tools, 'tools.innosetup/tools/ISCC.exe'), ['--quiet', '/DGameVersion=' + version, join(here, 'setup.iss')], { stdio: 'inherit' });
const setup = join(out, 'BLACK-MARKET-Setup.exe'); console.log('만듦:', setup, (statSync(setup).size / 1048576).toFixed(1) + 'MB', version);
