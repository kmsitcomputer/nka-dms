#!/usr/bin/env python3
"""Generate a source-static menu/navigation and API-call-site trace from the UI inventory."""
import csv, pathlib, re
ROOT=pathlib.Path(__file__).resolve().parents[2]
DOC=ROOT/'doc/13-AUDIT-VERIFICATION'
MENU=DOC/'UI-MENU-SOURCE-MAP.csv'
OUT=DOC/'FUNCTIONAL-UI-ACTION-TRACE.csv'
with MENU.open(encoding='utf-8-sig',newline='') as f: menus=list(csv.DictReader(f))
route_component={}
app=ROOT/'apps/web/src/App.tsx'
for n,line in enumerate(app.read_text().splitlines(),1):
 m=re.search(r'<Route\s+path="([^"]+)"',line)
 comps=[x for x in re.findall(r'<([A-Z][A-Za-z0-9_]*)\b',line) if x!='Navigate']
 if m and comps: route_component[m.group(1)]=(comps[-1],f'apps/web/src/App.tsx:{n}')

def source_for(row):
 platform=row['Platform']; name=row['Screen component/source']; route=row['Route']
 if platform=='Android+iOS':
  p=ROOT/name
  nav=ROOT/'apps/mobile/app/(tabs)/more.tsx'
  needle=f'route: \"{route}\"'
  lines=nav.read_text(errors='replace').splitlines() if nav.exists() else []
  hit=next((i for i,line in enumerate(lines,1) if needle in line),None)
  if not hit:
   layout=ROOT/'apps/mobile/app/(tabs)/_layout.tsx'
   lines=layout.read_text(errors='replace').splitlines() if layout.exists() else []
   hit=next((i for i,line in enumerate(lines,1) if f'name=\"{route.rsplit("/",1)[-1]}\"' in line),None)
   nav=layout
  return (p if p.exists() else None, f'{nav.relative_to(ROOT)}:{hit}' if hit else f'{nav.relative_to(ROOT)} route {route} (line unresolved)')
 if name=='Navigate':
  resolved=route_component.get(route)
  if resolved: name=resolved[0]
  else: return (None,route_component.get(route,(None,'apps/web/src/App.tsx route unresolved'))[1])
 matches=list((ROOT/'apps/web/src/pages').glob(name+'.tsx'))
 return (matches[0] if matches else None,route_component.get(route,(name,'apps/web/src/App.tsx route reference'))[1])

# Extract mount middleware and seeded role grants from authoritative source files.
mounts=[]
server=ROOT/'apps/api/internal/server/server.go'
for n,line in enumerate(server.read_text().splitlines(),1):
 m=re.search(r'(?:priv|api)\.Mount\("([^"]+)",\s*(.*)\)',line)
 if not m: continue
 prefix=m.group(1); expr=m.group(2)
 groups=[]
 for g in re.findall(r'\[\]string\{([^}]*)\}',expr):
  groups.append(re.findall(r'"([^"]+)"',g))
 denied=re.findall(r'denyRoles\([^\n]*?,\s*"([A-Z_]+)"',expr)
 if 'permissionMethods(' in expr and len(groups)>=2:
  rule={'kind':'permissionMethods','read':groups[0],'write':groups[1],'denied':denied,'ref':f'apps/api/internal/server/server.go:{n}'}
 elif 'syncPermissionMethods(' in expr:
  rule={'kind':'syncPermissionMethods','read':['customer.read','sales.read','sales.own','inventory.read','biop.read','mitra.order','sync.resolve'],'write':['customer.write','sales.write','inventory.write','biop.write','mitra.order','sync.resolve'],'denied':denied,'ref':f'apps/api/internal/server/server.go:{n}'}
 elif 'manifestPermissionMethods(' in expr:
  rule={'kind':'manifestPermissionMethods','read':[],'write':[],'denied':denied,'ref':f'apps/api/internal/server/server.go:{n}'}
 else:
  rule={'kind':'authenticated; handler-specific','read':[],'write':[],'denied':denied,'ref':f'apps/api/internal/server/server.go:{n}'}
 mounts.append((prefix,rule))
role_grants={}
with (DOC/'ACTION-LEVEL-PERMISSION-REGISTRY.md').open() as f:
 for line in f:
  if line.startswith('| ') and line.count('|')>=3:
   cells=[x.strip() for x in line.strip().strip('|').split('|')]
   if len(cells)>=2 and cells[0] in {'CENTRAL','BRANCH_OWNER','BRANCH_ADMIN','WAREHOUSE','SALES','SALES_RETAIL','PARTNER'}:
    role_grants[cells[0]]=set(re.findall(r'`([^`]+)`',cells[1]))
role_grants['CENTRAL']={'*'}

def permission_for(path,method,role):
 p=path.split('?',1)[0]
 if not p.startswith('/api/v1/'): return ('outside canonical API; inspect caller', '', 'NOT_APPLICABLE')
 sub=p[len('/api/v1'):]
 candidates=[x for x in mounts if sub==x[0] or sub.startswith(x[0].rstrip('/')+'/')]
 if not candidates: return ('no direct Mount matched; handler-specific', 'apps/api/internal/server/server.go route inventory', 'UNKNOWN')
 prefix,rule=max(candidates,key=lambda x:len(x[0]))
 m=method.upper(); required=rule['read'] if m in ('GET','HEAD') else rule['write']
 denied=role in rule['denied']
 if rule['kind']=='permissionMethods':
  trace=f"{m}: any({','.join(required)})" if required else f'{m}: no mapped permission'
 elif rule['kind']=='syncPermissionMethods':
  trace=f"{m}: OR({','.join(required)})"
 elif rule['kind']=='manifestPermissionMethods':
  trace='custom manifest permission middleware; inspect handler and middleware source'
 else: trace='authenticated mount without permissionMethods; handler-specific'
 grants=role_grants.get(role,set())
 grant='DENIED_BY_MOUNT' if denied else ('GRANTED' if '*' in grants or any(x in grants for x in required) else 'NO_SEEDED_GRANT') if required else 'HANDLER_SPECIFIC'
 return (trace,rule['ref'],grant)


def call_expression_end(text, open_paren):
 depth=0; quote=None; escaped=False
 for i in range(open_paren,len(text)):
  ch=text[i]
  if quote:
   if escaped: escaped=False
   elif ch=='\\': escaped=True
   elif ch==quote: quote=None
   continue
  if ch in ('"', "'", '`'):
   quote=ch
  elif ch=='(': depth+=1
  elif ch==')':
   depth-=1
   if depth==0: return i
 return len(text)

def operation_calls(text, include_generic=False):
 out=[]
 patterns=[('apiFetch',r'apiFetch(?:\s*<[^>\n]*>)?\s*\(\s*(["\'`])([^"\'`\n]+)\1'),('fetch',r'(?<![A-Za-z0-9_])fetch\s*\(\s*(["\'`])([^"\'`\n]+)\1')]
 for callname,pattern in patterns:
  for m in re.finditer(pattern,text):
   raw=m.group(2).replace('\n',' ').strip()
   endpoint_match=re.search(r'/api/v1/[^"\'`\s]*',raw)
   if not endpoint_match: continue
   endpoint=endpoint_match.group(0)
   # Convert JavaScript template placeholders to OpenAPI-style path params.
   endpoint=re.sub(r'\$\{[^}]+\}', '{id}', endpoint)
   line=text.count('\n',0,m.start())+1
   open_paren=text.find('(',m.start(),m.end())
   close_paren=call_expression_end(text,open_paren)
   tail=text[m.end():close_paren]
   mm=re.search(r'\bmethod\s*:\s*["\']([A-Z]+)["\']',tail)
   method=mm.group(1) if mm else 'GET'
   out.append((method,endpoint,line))
 return out

# Parse exported, non-generic shared API helpers so callers are traceable to their canonical HTTP operation.
helper_sources=[ROOT/'apps/web/src/lib/api.ts',ROOT/'apps/mobile/src/api.ts']
helper_operations={}
for hp in helper_sources:
 htext=hp.read_text(errors='replace')
 starts=list(re.finditer(r'export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\b',htext))
 for i,hm in enumerate(starts):
  name=hm.group(1); end=starts[i+1].start() if i+1<len(starts) else len(htext)
  segment=htext[hm.start():end]
  ops=operation_calls(segment)
  if ops: helper_operations[name]=[(method,path,f'{hp.relative_to(ROOT)}:{htext.count(chr(10),0,hm.start())+1}') for method,path,_ in ops]
 for alias,target in re.findall(r'export\s+const\s+(\w+)\s*=\s*(\w+)\s*;',htext):
  if target in helper_operations: helper_operations[alias]=helper_operations[target]


rows=[]; unresolved=[]
for menu in menus:
 src,navref=source_for(menu)
 rows.append({**{k:menu[k] for k in ('Platform','Role','Menu label','Route')},'Action':'Open menu destination','HTTP method':'','API operation':'','Permission':'role route/guard (inspect cited route source)','API middleware source':'','Seeded role grant':'not_applicable_navigation','Source':navref,'Shared API helper source':'','Evidence scope':'Static source trace only; does not prove runtime or visual acceptance'})
 if not src:
  unresolved.append((menu['Platform'],menu['Role'],menu['Route'],menu['Screen component/source']))
  continue
 text=src.read_text(errors='replace')
 # Direct API client and fetch call sites in the screen.
 for method,endpoint,line in operation_calls(text):
  permission,mount_ref,grant=permission_for(endpoint,method,menu['Role'])
  rows.append({**{k:menu[k] for k in ('Platform','Role','Menu label','Route')},'Action':'Observed direct API call site (control association not inferred)','HTTP method':method,'API operation':endpoint,'Permission':permission,'API middleware source':mount_ref,'Seeded role grant':grant,'Source':f'{src.relative_to(ROOT)}:{line}','Shared API helper source':'','Evidence scope':'Static source trace only; runtime/UI control association and handler-level scope are separate checks'})
 # Trace imported shared API helper calls back to the endpoint definition they invoke.
 for im in re.finditer(r'import\s*\{([^}]+)\}\s*from\s*["\']([^"\']+)["\']',text,re.S):
  module=im.group(2)
  if not (module.endswith('/api') or module.endswith('/api.ts')): continue
  for raw in im.group(1).split(','):
   spec=raw.strip().removeprefix('type ').strip()
   if not spec: continue
   parts=re.split(r'\s+as\s+',spec); exported=parts[0].strip(); local=parts[-1].strip()
   if exported not in helper_operations: continue
   for call in re.finditer(rf'\b{re.escape(local)}\s*\(',text):
    caller_line=text.count('\n',0,call.start())+1
    for method,endpoint,helper_ref in helper_operations[exported]:
     permission,mount_ref,grant=permission_for(endpoint,method,menu['Role'])
     rows.append({**{k:menu[k] for k in ('Platform','Role','Menu label','Route')},'Action':f'Observed indirect API helper call ({exported}; control association not inferred)','HTTP method':method,'API operation':endpoint,'Permission':permission,'API middleware source':mount_ref,'Seeded role grant':grant,'Source':f'{src.relative_to(ROOT)}:{caller_line}','Shared API helper source':helper_ref,'Evidence scope':'Static caller-to-shared-helper trace only; runtime/UI control association and handler scope are separate checks'})
with OUT.open('w',encoding='utf-8-sig',newline='') as f:
 fields=['Platform','Role','Menu label','Route','Action','HTTP method','API operation','Permission','API middleware source','Seeded role grant','Source','Shared API helper source','Evidence scope']
 w=csv.DictWriter(f,fieldnames=fields);w.writeheader();w.writerows(rows)
print(f'menus={len(menus)} trace_rows={len(rows)} unresolved_screens={len(unresolved)} api_callsite_rows={sum(bool(r["API operation"]) for r in rows)}')
for x in unresolved[:20]: print('UNRESOLVED',*x)
