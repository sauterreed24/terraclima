# Split an upgrade batch report into per-place findings for finish-workflow.js.
# Usage: split-batch-report.py <workflow output> <findings dir> <audit json>
import json,sys,os
d=json.load(open(sys.argv[1])); r=d.get('result',d); r=json.loads(r) if isinstance(r,str) else r
os.makedirs(sys.argv[2],exist_ok=True); json.dump(r['audits'],open(sys.argv[3],"w"),indent=1,ensure_ascii=False)
for x in r['done']:
  i=x['id']; json.dump({"audit_not_correct":[a for a in r['audits'] if a['place']==i and a['verdict']!='correct'],"writer_flags":x['wrote']['flags'],"checker_flags":x['checked']['flags'],"checker_weakest":x['checked']['weakest']},open(f"{sys.argv[2]}/{i}.json","w"),indent=1,ensure_ascii=False)
print(json.dumps([x['id'] for x in r['done']]), r['missing'])
