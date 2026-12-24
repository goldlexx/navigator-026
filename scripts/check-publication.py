"""Fail closed on unexpected public paths. Verifies the complete site digest manifest."""
import hashlib, pathlib, re, subprocess
root=pathlib.Path(__file__).resolve().parents[1]
manifest={}
for line in (root/'site.sha256').read_text().splitlines():
 sha,name=line.split('  ',1)
 assert re.fullmatch('[a-f0-9]{64}',sha)
 assert name.startswith('site/') and '..' not in pathlib.PurePosixPath(name).parts
 assert hashlib.sha256((root/name).read_bytes()).hexdigest()==sha,name
 manifest[name]=sha
actual={p.relative_to(root).as_posix() for p in (root/'site').rglob('*') if p.is_file()}
assert actual==set(manifest) and not any(p.is_symlink() for p in (root/'site').rglob('*'))
allow={'.github/workflows/pages.yml','.gitignore','README.md','site.sha256','docs/legacy-demo-products.csv','docs/project-register-public.csv','docs/research-summary.md','scripts/check-publication.py','scripts/generate-routes.py','scripts/route-points.json','scripts/serve.py','tests/test-browser.py','tests/test-catalog-mode-browser.py','tests/test-catalog-mode.cjs','tests/test-disclosures.py','tests/test-gestures.py','tests/test-search.cjs','tests/test-static.py'}|actual
tracked=set(subprocess.check_output(['git','ls-files','-z'],cwd=root).decode().strip('\0').split('\0'))
extra=set(subprocess.check_output(['git','ls-files','--others','--exclude-standard','-z'],cwd=root).decode().strip('\0').split('\0'))-{''}
assert (tracked|extra)==allow,(tracked|extra)-allow
for name in allow:
 p=root/name
 assert p.is_file() and not p.is_symlink(),name
 assert not re.search(r'(?i)(data\.private|\.(zip|7z|rar|xlsx|sqlite|log)$|(?:^|/)(admin\.(?:html|js)|\.env|node_modules|__pycache__)(?:/|$))',name),name
 if p.suffix in {'.js','.cjs','.py','.html','.css','.md','.csv','.json','.svg','.yml'} and '/vendor/' not in name:
  b=p.read_text(encoding='utf-8')
  assert not re.search(r'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|[A-Z]:\\\\[^\s]+|[\w.+-]+@[\w.-]+\.(?:ru|com|net|org)',b),name
print('PASS: complete allowlist,',len(allow),'files;',len(manifest),'public site assets')
