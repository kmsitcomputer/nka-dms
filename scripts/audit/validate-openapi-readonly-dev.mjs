import fs from 'node:fs';
import yaml from 'js-yaml';
const spec=yaml.load(fs.readFileSync(new URL('../../contracts/openapi/nka-api-v1.yaml',import.meta.url),'utf8'));
const base=process.env.NKA_DEV_API_URL||'http://127.0.0.1:19080/api/v1';
const username=process.env.NKA_DEV_USERNAME, password=process.env.NKA_DEV_PASSWORD;
const operationFilter=process.env.NKA_DEV_PATH_FILTER||'';
if(!username||!password) throw new Error('Set NKA_DEV_USERNAME and NKA_DEV_PASSWORD in the environment.');
const login=await fetch(`${base}/auth/login`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({username,password})});
if(!login.ok) throw new Error(`DEV login failed (${login.status}); no response body saved.`);
const session=await login.json(); const token=session?.data?.accessToken;
if(!token) throw new Error('DEV login returned no access token.');
const meResponse=await fetch(`${base}/auth/me`,{headers:{authorization:`Bearer ${token}`}});
const me=meResponse.ok?await meResponse.json():null;
const roleCode=me?.data?.roleCode||'unknown';
const origin=new URL(base).origin;
const safeGet=async path=>fetch(`${base}${path}`,{headers:{authorization:`Bearer ${token}`}});
let productId='',branchId='';
for(const [path,key] of [['/products','productId'],['/branches','branchId']]){try{const r=await safeGet(path);if(r.ok){const b=await r.json();const row=Array.isArray(b?.data)?b.data[0]:null;if(row?.id){if(key==='productId')productId=row.id;else branchId=row.id;}}}catch{}}
const pointer=(ref)=>ref.split('/').slice(1).map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~')).reduce((v,k)=>v?.[k],spec);
function valid(schema,value,path,errors,depth=0){
 if(!schema||depth>30)return;
 if(schema.$ref){const target=pointer(schema.$ref);if(!target){errors.push(`${path}: unresolved ${schema.$ref}`);return;}return valid(target,value,path,errors,depth+1)}
 if(schema.oneOf){const matches=schema.oneOf.map(s=>{const e=[];valid(s,value,path,e,depth+1);return e.length===0}).filter(Boolean).length;if(matches!==1)errors.push(`${path}: oneOf expected 1 match, got ${matches}`);return}
 if(schema.anyOf){const ok=schema.anyOf.some(s=>{const e=[];valid(s,value,path,e,depth+1);return e.length===0});if(!ok)errors.push(`${path}: no anyOf branch matched`);return}
 const types=Array.isArray(schema.type)?schema.type:[schema.type];
 if(types.filter(Boolean).length){const match=types.some(t=>t==='null'?value===null:t==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):t==='array'?Array.isArray(value):t==='integer'?Number.isInteger(value):t==='number'?typeof value==='number':t==='string'?typeof value==='string':t==='boolean'?typeof value==='boolean':true);if(!match){errors.push(`${path}: expected ${types.join('|')}, got ${value===null?'null':Array.isArray(value)?'array':typeof value}`);return}}
 if(schema.enum&&!schema.enum.some(x=>x===value))errors.push(`${path}: value not in enum`);
 if(typeof value==='string'&&schema.pattern&&!new RegExp(schema.pattern).test(value))errors.push(`${path}: string does not match pattern`);
 if(Array.isArray(value)&&schema.items)value.forEach((v,i)=>valid(schema.items,v,`${path}[${i}]`,errors,depth+1));
 if(value&&typeof value==='object'&&!Array.isArray(value)){
  for(const key of schema.required||[])if(!(key in value))errors.push(`${path}: missing required ${key}`);
  for(const [key,sub] of Object.entries(schema.properties||{}))if(key in value)valid(sub,value[key],`${path}.${key}`,errors,depth+1);
  if(schema.additionalProperties===false)for(const key of Object.keys(value))if(!(key in (schema.properties||{})))errors.push(`${path}: unexpected property ${key}`);
 }
}
const results=[];
for(const [path,item]of Object.entries(spec.paths)){
 if(operationFilter&&!path.includes(operationFilter))continue;
 if(path.includes('{'))continue;
 const op=item.get;if(!op)continue;
 const success=op.responses?.['200']||op.responses?.[200];if(!success)continue;
 const content=success.content||{};const media=content['application/json']||content['application/*+json'];if(!media?.schema)continue;
 const params=new URLSearchParams(); let missing=[];
 for(const p of op.parameters||[]){if(p.in!=='query')continue;let value=p.name==='productId'?productId:p.name==='branchId'?branchId:['from','fromDate'].includes(p.name)?'2026-12-01':['to','toDate'].includes(p.name)?'2026-12-12':undefined;if(value)params.set(p.name,value);else if(p.required)missing.push(p.name)}
 if(missing.length){results.push({method:'GET',path,status:'required_query_unavailable',checked:false,missing});continue}
 const server=op.servers?.[0]?.url||spec.servers?.[0]?.url||'/';
 const requestBase=server==='/'?origin:server.startsWith('http')?server:new URL(server,origin).toString().replace(/\/$/,'');
 const target=`${requestBase}${path}${params.size?'?'+params.toString():''}`;
 let response;
 try{response=await fetch(target,{headers:{authorization:`Bearer ${token}`}})}catch(e){results.push({method:'GET',path,status:'network_error'});continue}
 if(response.status!==200){results.push({method:'GET',path,status:response.status,checked:false});continue}
 const body=await response.json(), errors=[];valid(media.schema,body,`GET ${path}`,errors);
 results.push({method:'GET',path,status:200,checked:true,valid:errors.length===0,errors});
}
const report={checkedAt:new Date().toISOString(),environment:'DEV localhost API, authenticated read-only GET calls',identity:username,roleCode,operationFilter:operationFilter||null,credentialValuesStored:false,productionTouched:false,successfulPayloadChecks:results.filter(x=>x.checked).length,passed:results.filter(x=>x.checked&&x.valid).length,failed:results.filter(x=>x.checked&&!x.valid).length,notChecked:results.filter(x=>!x.checked).length,results};
try{const logout=await fetch(`${base}/auth/logout`,{method:'POST',headers:{authorization:`Bearer ${token}`}});report.sessionLoggedOut=logout.status===204}catch{report.sessionLoggedOut=false}
console.log(JSON.stringify(report,null,2));
if(report.failed)process.exitCode=1;
