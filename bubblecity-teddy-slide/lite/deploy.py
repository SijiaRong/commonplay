"""Publish only /bubbleport-lite/, with artifact, origin and rollback checks."""
from pathlib import Path
from datetime import datetime, timezone
import hashlib
import io
import json
import subprocess
import tarfile

HERE = Path(__file__).resolve().parent
REPO = HERE.parent.parent
HOST = 'actionl.ink'
SOURCE = 'cbebc9fa9e7507947bc0bdccc9c6dd2d84d27874'
sha = lambda data: hashlib.sha256(data).hexdigest()

report = json.loads((HERE / 'artifacts/build-report.json').read_text())
assert report['sourceCommit'] == SOURCE
assert report['totalBytes'] < 10_000_000 and report['zipBytes'] < 10_000_000
commit = subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=str(REPO), universal_newlines=True).strip()
for name, expected in report['liteInputs'].items():
    data = (HERE / name).read_bytes()
    assert sha(data) == expected, 'Stale build: ' + name
    rel = str((HERE / name).relative_to(REPO))
    committed = subprocess.check_output(['git', 'show', commit + ':' + rel], cwd=str(REPO))
    assert sha(committed) == expected, 'Commit the tested build source first: ' + name
payload = {}
for item in report['files']:
    assert '/' not in item['name'] and '..' not in item['name']
    data = (HERE / 'out' / item['name']).read_bytes()
    assert len(data) == item['bytes'] and sha(data) == item['sha256']
    payload['site/' + item['name']] = data
assert sum(len(v) for v in payload.values()) == report['totalBytes']
archive = (HERE / 'artifacts/bubbleport-lite.zip').read_bytes()
assert sha(archive) == report['zipSHA256'] and len(archive) == report['zipBytes']
payload['bubbleport-lite.zip'] = archive
payload['build-report.json'] = (json.dumps(report, indent=2) + '\n').encode()
deployment = 'lite-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + commit[:12]
manifest = {'id': deployment, 'commit': commit, 'report': report,
            'payload': {name: sha(data) for name, data in payload.items()}}
payload['manifest.json'] = (json.dumps(manifest, indent=2) + '\n').encode()
upload = HERE / 'artifacts' / (deployment + '.tar.gz')
with tarfile.open(str(upload), 'w:gz') as tar:
    for name, data in payload.items():
        info = tarfile.TarInfo(name)
        info.size = len(data)
        info.mode = 0o644
        tar.addfile(info, io.BytesIO(data))
remote_archive = '/home/admin/commonplay/' + upload.name
subprocess.check_call(['scp', '-q', '-o', 'BatchMode=yes', '-o', 'LogLevel=ERROR', str(upload), HOST + ':' + remote_archive])

REMOTE = r'''
from pathlib import Path
from datetime import datetime,timezone
import hashlib,json,os,shutil,stat,subprocess,tarfile
archive=Path(ARCHIVE)
sha=lambda p:hashlib.sha256(p.read_bytes()).hexdigest() if p.is_file() else None
with tarfile.open(str(archive),'r:gz') as tar:
    m=json.load(tar.extractfile('manifest.json'))
    assert m['id'].startswith('lite-') and m['report']['sourceCommit']==SOURCE
    stage=Path('/home/admin/commonplay/lite-staging')/m['id']
    stage.mkdir(parents=True,exist_ok=False)
    for member in tar.getmembers():
        p=Path(member.name)
        assert member.isfile() and not p.is_absolute() and '..' not in p.parts
    tar.extractall(str(stage))
for p,s in m['payload'].items():assert sha(stage/p)==s,p
report=m['report']
assert sum(f['bytes'] for f in report['files'])<10000000 and report['zipBytes']<10000000
assert sha(stage/'bubbleport-lite.zip')==report['zipSHA256']
meta=Path('/home/admin/commonplay/current-static-deployment.json')
meta_bytes=meta.read_bytes()
original=json.loads(meta_bytes)
assert original['staticCommit']==SOURCE,'Original deployment changed; rebuild against the actual game'
origin=Path(original['root'])
pins=report['pinnedInputs']
for p,s in pins.items():assert sha(origin/'bubblecity-teddy-slide/dist'/p)==s,'Original source differs: '+p
pids=subprocess.check_output(['pgrep','-f','^/usr/local/bin/node party-server.mjs --bubblecity$'],universal_newlines=True).split()
active=[int(p) for p in pids if Path('/proc/'+p+'/cwd').resolve()==origin/'teddy-playground/server']
assert len(active)==1,active
pid=active[0]
public=Path('/var/www/commonplay-lite')
if public.exists():
    assert (public/'.owner').read_text()=='commonplay-bubbleport-lite\n','Foreign deployment directory'
else:
    who=subprocess.check_output(['id','-un'],universal_newlines=True).strip()
    group=subprocess.check_output(['id','-gn'],universal_newlines=True).strip()
    subprocess.check_call(['sudo','-n','install','-d','-m','755','-o',who,'-g',group,str(public)])
    (public/'.owner').write_text('commonplay-bubbleport-lite\n')
releases=public/'releases';releases.mkdir(exist_ok=True)
release=releases/m['id'];release.mkdir(exist_ok=False)
for name in ['site','bubbleport-lite.zip','build-report.json']:
    src=stage/name;dest=release/name
    if src.is_dir():shutil.copytree(str(src),str(dest))
    else:shutil.copy2(str(src),str(dest))
for f in report['files']:assert sha(release/'site'/f['name'])==f['sha256']
cfg=Path('/etc/nginx/conf.d/actionl.ink.conf')
old_cfg=cfg.read_bytes();cfg_stat=cfg.stat()
backup=Path('/home/admin/commonplay/backups')/m['id'];backup.mkdir(parents=True,exist_ok=False)
(backup/'nginx.before.conf').write_bytes(old_cfg)
(backup/'origin.before.json').write_bytes(meta_bytes)
(backup/'manifest.json').write_text(json.dumps(m,indent=2)+'\n')
current=public/'current'
assert not current.exists() or current.is_symlink(),'Current must be a managed symlink'
previous=os.readlink(str(current)) if current.is_symlink() else None
if previous:assert str(Path(previous).resolve()).startswith(str(releases)+'/')
config=old_cfg.decode()
block=''' + "'''" + r'''
        # BEGIN COMMONPLAY BUBBLEPORT LITE
        location = /bubbleport-lite {
            absolute_redirect off;
            return 302 /bubbleport-lite/;
        }
        location = /bubbleport-lite/package.zip {
            alias /var/www/commonplay-lite/current/bubbleport-lite.zip;
            default_type application/zip;
            add_header Content-Disposition 'attachment; filename="bubbleport-lite.zip"';
            add_header Cache-Control "no-cache";
        }
        location ^~ /bubbleport-lite/ {
            alias /var/www/commonplay-lite/current/site/;
            index index.html;
            gzip on;
            gzip_vary on;
            gzip_comp_level 5;
            gzip_min_length 1024;
            gzip_types text/javascript application/javascript text/css application/json image/svg+xml;
            add_header Cache-Control "no-cache";
            add_header X-Content-Type-Options "nosniff";
        }
        # END COMMONPLAY BUBBLEPORT LITE

''' + "'''" + r'''
if '# BEGIN COMMONPLAY BUBBLEPORT LITE' in config:
    assert block.strip() in config,'Existing lite route differs'
    new_cfg=old_cfg
else:
    anchor='        location ^~ /bubbleport/ {'
    assert config.count(anchor)==1,'Original game route must stay intact'
    new_cfg=config.replace(anchor,block+anchor,1).encode()
def write_cfg(data):
    tmp=backup/'nginx.pending.conf';tmp.write_bytes(data)
    subprocess.check_call(['sudo','-n','install','-m',format(stat.S_IMODE(cfg_stat.st_mode),'o'),'-o',str(cfg_stat.st_uid),'-g',str(cfg_stat.st_gid),str(tmp),str(cfg)])
def point(target):
    tmp=public/('.current-'+m['id'])
    if tmp.is_symlink():tmp.unlink()
    tmp.symlink_to(target);os.replace(str(tmp),str(current))
applied=False
try:
    point(str(release));applied=True
    if new_cfg!=old_cfg:write_cfg(new_cfg)
    subprocess.check_call(['sudo','-n','/usr/sbin/nginx','-t'])
    if new_cfg!=old_cfg:subprocess.check_call(['sudo','-n','systemctl','reload','nginx'])
    assert meta.read_bytes()==meta_bytes,'Original metadata changed'
    for p,s in pins.items():assert sha(origin/'bubblecity-teddy-slide/dist'/p)==s,'Original changed: '+p
    assert Path('/proc/{}/cwd'.format(pid)).resolve()==origin/'teddy-playground/server'
except Exception:
    if applied:
        if previous:point(previous)
        elif current.is_symlink():current.unlink()
    if new_cfg!=old_cfg:
        write_cfg(old_cfg)
        subprocess.call(['sudo','-n','/usr/sbin/nginx','-t'])
        subprocess.call(['sudo','-n','systemctl','reload','nginx'])
    print('ROLLED BACK '+m['id'])
    raise
receipt={'deploymentId':m['id'],'commit':m['commit'],'sourceCommit':SOURCE,
 'buildFingerprint':report['buildFingerprint'],'root':str(release),
 'publicURL':'https://actionl.ink/bubbleport-lite/','packageURL':'https://actionl.ink/bubbleport-lite/package.zip',
 'totalBytes':report['totalBytes'],'zipBytes':report['zipBytes'],'zipSHA256':report['zipSHA256'],
 'originSourceFilesUnchanged':len(pins),'originProcessUnchanged':pid,'backup':str(backup),
 'appliedUtc':datetime.now(timezone.utc).isoformat(),'verified':False}
(backup/'receipt.json').write_text(json.dumps(receipt,indent=2)+'\n')
pointer=Path('/home/admin/commonplay/current-lite-deployment.json');temp=pointer.with_name('.current-lite-deployment.json.tmp')
temp.write_text(json.dumps(receipt,indent=2)+'\n');os.replace(str(temp),str(pointer))
print(json.dumps(receipt,indent=2))
'''
REMOTE = REMOTE.replace('ARCHIVE', repr(remote_archive)).replace('SOURCE', repr(SOURCE))
result = subprocess.check_output(['ssh', '-o', 'BatchMode=yes', '-o', 'LogLevel=ERROR', HOST, 'python3 -'], input=REMOTE.encode())
(HERE / 'artifacts/deployment-result.log').write_bytes(result)
print(result.decode())
