#!/usr/bin/env python3
import json,hashlib,base64
from pathlib import Path
root=Path(__file__).resolve().parents[1]
files=['package.json','vercel.json','public/index.html','public/app.js','public/base.css','public/style.css','api/index.js','lib/db.js','lib/engine.js','lib/exams.json','lib/lessons.json','lib/features.js','lib/xlsx.js','server.js','lib/curriculum.js','lib/grade-course.js','lib/grade-content.json','lib/legacy-exams-v2.json','lib/mix.js','public/ui.js','public/theme.css','lib/report.js','lib/roster.js','lib/portal.js','lib/learn.js','lib/sanitize.js','lib/theory-index.json','public/learn.js','public/learn.css','public/theory.json','public/portal.js','public/portal.css','public/workspace.css','public/workspace.js','public/ict12-study-hero.webp','public/lq-mark.webp','lib/ai.js']+['public/fonts/BeVietnamPro-Regular.woff', 'public/fonts/BeVietnamPro-SemiBold.woff', 'public/fonts/BeVietnamPro-Bold.woff', 'public/fonts/OFL-Be-Vietnam-Pro.txt']
u=root/'release-audit/uploads';u.mkdir(parents=True,exist_ok=True);manifest=[];upload=[]
for i,f in enumerate(files):
 b=(root/f).read_bytes();sha=hashlib.sha1(b).hexdigest();manifest.append({'file':f,'sha':sha,'size':len(b)});base=u/f'{i}.base64';base.write_text(base64.b64encode(b).decode());upload.append({'file':f,'sha':sha,'size':len(b),'base64Path':str(base.resolve())})
req={'teamId':'team_blt8sqvJQ9ixAqMCP9WBUGga','forceNew':'1','requestBody':{'name':'ict12-learning-platform','project':'ict12-learning-platform',**({'target':'production'} if __import__('os').environ.get('TARGET','production')=='production' else {}),'files':manifest,'projectSettings':{'framework':None,'outputDirectory':'public','nodeVersion':'24.x'}}}
(root/'deploy-upload-request.json').write_text(json.dumps(req,indent=2));(root/'release-audit/upload-manifest.json').write_text(json.dumps(upload,indent=2))
print('Frozen deployment manifest:',len(files),'explicit runtime files; no env, credentials, backups, tests or documents included')
