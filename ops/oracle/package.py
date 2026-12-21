"""Build a credentials-free installer. Never archive the checkout or live data."""
from pathlib import Path
import io
import tarfile
import zipfile
import subprocess

root = Path(__file__).resolve().parents[2]
out = root.parent / 'generated-artifacts' / 'charcha-oracle.zip'
out.parent.mkdir(exist_ok=True)
files = subprocess.check_output(['git','ls-files','-z','lib','web','gallery'],cwd=root).decode().strip('\0').split('\0')
files += ['tools/observations.mjs', 'docs/board-sessions.md', 'tools/check-modal.mjs', 'docs/modal.md', 'package.json','requirements.txt','server.mjs','data/winniee.json']
ops = ['install.sh','control.sh','site.sh','login.sh','chrome.sh','ready.mjs','library.mjs',
       'chrome.service','worker.service','gallery.service','studio.service']
files += ['ops/oracle/'+name for name in ops]
archive = io.BytesIO()
with tarfile.open(fileobj=archive,mode='w:gz') as tar:
    for name in files:
        file=root/name
        assert file.is_file() and not file.is_symlink() and not file.name.startswith('.')
        info=tar.gettarinfo(str(file),name)
        info.mode=0o644
        with file.open('rb') as source: tar.addfile(info,source)
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED) as z:
    z.writestr('Oracle.cmd','@echo off\r\ncd /d "%~dp0"\r\nnode OracleKit\\ops\\oracle\\windows.mjs %*\r\n')
    z.writestr('OracleKit/runtime.tgz',archive.getvalue())
    for name in ['lib/paths.mjs','lib/flow/config.mjs','gallery/library.mjs','ops/oracle/library.mjs',
                 'docs/modal.md','ops/oracle/windows.mjs','ops/oracle/preflight.sh','ops/oracle/README.txt']:
        z.write(root/name,'OracleKit/'+name)
print(out)
