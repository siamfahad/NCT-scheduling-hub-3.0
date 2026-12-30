import { NextResponse } from 'next/server';
import { database, transaction } from '@/lib/db';
import { randomBytes, randomUUID, createHash, scryptSync, timingSafeEqual } from 'node:crypto';
import {readSheet} from 'read-excel-file/node';
import Papa from 'papaparse';
import { processCsvData, processExcelData } from '@/lib/staff-import';
export const runtime='nodejs';
export const dynamic='force-dynamic';
const cookie='nct_session';
const json=(data,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'no-store'}});
const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
const digest=s=>createHash('sha256').update(s).digest('hex');
const hash=p=>{const salt=randomBytes(16).toString('hex');return salt+':'+scryptSync(p,salt,64).toString('hex');};
const valid=(p,h)=>{try{const [s,v]=h.split(':');return timingSafeEqual(scryptSync(p,s,64),Buffer.from(v,'hex'));}catch{return false;}};
const string=(x,n=200)=>String(x??'').trim().slice(0,n);
const publicUser=u=>({id:u.account_id??u.id,username:u.username,email:u.email,role:u.role,mode:u.mode});
async function session(req){
 const token=req.cookies.get(cookie)?.value;if(!token)return null;
 const {rows}=await database().query(`SELECT s.workspace_id,s.account_id,w.mode,COALESCE(a.username,'Demo administrator') username,COALESCE(a.email,'demo@nct.example') email,COALESCE(a.role,1) role FROM nct_sessions s JOIN nct_workspaces w ON w.id=s.workspace_id LEFT JOIN nct_accounts a ON a.id=s.account_id WHERE s.token_hash=$1 AND s.expires_at>now() AND (w.expires_at IS NULL OR w.expires_at>now()) AND (w.mode='demo' OR a.id IS NOT NULL)`,[digest(token)]);
 return rows[0]??null;
}
async function issue(w,id,res,mode){
 const token=randomBytes(32).toString('hex'),ttl=mode==='demo'?24*3600:8*3600;
 await database().query('INSERT INTO nct_sessions(token_hash,workspace_id,account_id,expires_at) VALUES($1,$2,$3,now()+$4*interval \'1 second\')',[digest(token),w,id,ttl]);
 res.cookies.set(cookie,token,{httpOnly:true,secure:process.env.NODE_ENV==='production',sameSite:'lax',path:'/',maxAge:ttl});return res;
}
async function limit(key,max,seconds){
 const {rows}=await database().query(`INSERT INTO nct_attempts VALUES($1,1,now()+$2*interval '1 second') ON CONFLICT(key) DO UPDATE SET count=CASE WHEN nct_attempts.expires_at<now() THEN 1 ELSE nct_attempts.count+1 END,expires_at=CASE WHEN nct_attempts.expires_at<now() THEN EXCLUDED.expires_at ELSE nct_attempts.expires_at END RETURNING count`,[digest(key),seconds]);
 if(rows[0].count>max) fail('Too many requests. Try again later.',429);
}
const records=async(w,k,c=database())=>(await c.query('SELECT id,data FROM nct_records WHERE workspace_id=$1 AND kind=$2 ORDER BY id',[w,k])).rows.map(r=>({...r.data,id:r.id}));
async function add(w,k,data,c=database()){
 if(JSON.stringify(data).length>12000)fail('Record too large');
 const {rows}=await c.query("INSERT INTO nct_records(workspace_id,kind,data) SELECT $1,$2,$3::jsonb WHERE $1='production' OR (SELECT COALESCE(sum(octet_length(data::text)),0) FROM nct_records WHERE workspace_id=$1)<1000000 RETURNING id",[w,k,JSON.stringify(data)]);if(!rows.length)fail('Demo data quota reached');return rows[0].id;
}
async function update(w,k,id,data){const r=await database().query('UPDATE nct_records SET data=data||$4::jsonb WHERE workspace_id=$1 AND kind=$2 AND id=$3',[w,k,id,JSON.stringify(data)]);if(!r.rowCount)fail('Record not found',404);}
async function remove(w,k,id){await database().query('DELETE FROM nct_records WHERE workspace_id=$1 AND kind=$2 AND id=$3',[w,k,id]);}
const today=new Date().toISOString().slice(0,10);
const seeds={
 schedule:[{code:'WD101',room_no:'Lab 201',start_date:today,end_date:today,days:'Monday',instructor_email_id:'alex@nct.example',course_name:'Web Development',program:'Software Development',section:'A',instructor:'Alex Morgan',email:'alex@nct.example',instructor_email:'alex@nct.example',classroom:'Lab 201',room:'Lab 201',day:'Monday',start_time:'09:00',end_time:'11:00',schedule_term:'Sample term'},{code:'DB202',room_no:'Lab 202',start_date:today,end_date:today,days:'Tuesday',instructor_email_id:'jamie@nct.example',course_name:'Database Systems',program:'Software Development',section:'B',instructor:'Jamie Lee',email:'jamie@nct.example',instructor_email:'jamie@nct.example',classroom:'Lab 202',room:'Lab 202',day:'Tuesday',start_time:'13:00',end_time:'15:00',schedule_term:'Sample term'}],
 instructors:[{name:'Alex Morgan',email:'alex@nct.example',department:'Technology',schedule_term:'Sample term'},{name:'Jamie Lee',email:'jamie@nct.example',department:'Technology',schedule_term:'Sample term'}],
 classrooms:[{classroom:'Lab 201',capacity:30,building:'Main',type:'Computer lab'},{classroom:'Lab 202',capacity:24,building:'Main',type:'Computer lab'}],
 announcements:[{title:'Welcome to the scheduling workspace',description:'Explore the sample term, room requests, and import tools. All records are fictional.',dateCreated:new Date().toISOString()}],
 roombook:[{fullName:'Alex Morgan',email:'alex@nct.example',department:'Technology',purpose:'Workshop',date:new Date().toISOString().slice(0,10),startTime:'10:00',endTime:'12:00',capacity:20,status:2,remarks:''}],
 staff:[{week:1,team:'Operations',day:'MON',start_date:today+'T09:00:00Z',end_date:today+'T17:00:00Z',name:'Taylor Brooks'}],
 events:[{title:'Sample staff meeting',start_time:today+'T10:00:00',end_time:today+'T11:00:00',color:'#3b82f6',calendar_type:'My To Do Events',location:'In Person: Lab 201'}],
 inventory:[{stationery:[{id:1,name:'Pens',quantity:15,reorder_level:20}],merchandise:[{id:1,name:'Mug',quantity:5,price:'9.99'}]}]
};
const safeData=b=>{if(!b||Array.isArray(b)||typeof b!=='object')fail('Invalid record');const o={};for(const [k,v] of Object.entries(b)){if(k==='id'||['__proto__','constructor','prototype'].includes(k))continue;if(k.length>80||typeof v==='object'&&v!==null)continue;o[k]=typeof v==='string'?v.slice(0,4000):v;}return o;};
const termData=(rows,kind)=>({data:[rows],columnsData:[[...new Set(['id',...Object.keys(seeds[kind]?.[0]??{}),...rows.flatMap(Object.keys)])].map(COLUMN_NAME=>({COLUMN_NAME}))],terms:[...new Set(rows.map(r=>r.schedule_term).filter(Boolean))]});
const integer=v=>{const n=Number(v);if(!Number.isSafeInteger(n)||n<1)fail('Invalid id');return n;};
async function handle(req,{params}){
 try{
 const {path}=await params;const [kind,sub,action]=path;const method=req.method;const q=req.nextUrl.searchParams;
 if(method!=='GET'&&req.headers.get('origin')&&new URL(req.headers.get('origin')).host!==req.headers.get('host'))fail('Invalid origin',403);
 const ip=req.headers.get('x-forwarded-for')?.split(',')[0]||'local';const db=database();
 if(kind==='demo'&&method==='POST'&&!sub){
  const existing=await session(req);if(existing?.mode==='demo')return json(publicUser(existing));
  await limit('demo:'+ip,8,3600);
  const w=randomUUID();
  await transaction(async c=>{
   await c.query("DELETE FROM nct_workspaces WHERE mode='demo' AND expires_at<now()");
   await c.query('DELETE FROM nct_attempts WHERE expires_at<now()');
   const count=await c.query("SELECT count(*)::int n FROM nct_workspaces WHERE mode='demo'");if(count.rows[0].n>=50)fail('Demo capacity reached. Try again later.',503);
   await c.query("INSERT INTO nct_workspaces VALUES($1,'demo',now()+interval '24 hours')",[w]);
   for(const [k,rows] of Object.entries(seeds))for(const r of rows)await add(w,k,r,c);
   await c.query("INSERT INTO nct_accounts(workspace_id,username,email,password_hash,role) VALUES($1,'Sample instructor','alex@nct.example','disabled',2)",[w]);
  });
  return issue(w,null,json({mode:'demo',role:1}),'demo');
 }
 if(kind==='login'&&method==='POST'){
  const b=await req.json();const email=string(b.email).toLowerCase(),p=string(b.password,256);await limit('login:'+ip,12,900);await limit('account:'+email,12,900);
  const {rows}=await db.query("SELECT * FROM nct_accounts WHERE workspace_id='production' AND email=$1",[email]);
  const a=rows[0];if(!a||!valid(p,a.password_hash))fail('Incorrect email or password',401);
  return issue('production',a.id,json(publicUser({...a,mode:'production'})),'production');
 }
 if(kind==='logout'&&method==='POST'){const t=req.cookies.get(cookie)?.value;if(t)await db.query('DELETE FROM nct_sessions WHERE token_hash=$1',[digest(t)]);const r=json({success:true});r.cookies.delete(cookie);return r;}
 if(kind==='users'&&sub==='changePassword'&&method==='POST'){
  const b=await req.json();let e=string(b.resetEmail).toLowerCase();await limit('reset:'+ip,5,3600);
  if((await db.query("SELECT 1 FROM nct_accounts WHERE workspace_id='production' AND email=$1",[e])).rowCount)await add('production','reset',{email:e});
  return json({success:true});
 }
 const u=await session(req);if(!u)fail('Sign in or start a demo first',401);
 const w=u.workspace_id,admin=u.role===1,requireAdmin=()=>{if(!admin)fail('Administrator required',403);};
 if(kind==='session'&&method==='GET')return json(publicUser(u));
 if(method!=='GET')await limit('write:'+w,200,3600);
 if(['schedule','instructors','classrooms'].includes(kind)){
  if(kind==='schedule'&&sub==='instructor'&&method==='GET'){const email=admin?string(q.get('email')):u.email;const rows=(await records(w,kind)).filter(r=>String(r.instructor_email_id??r.instructor_email??r.email??'').toLowerCase()===email.toLowerCase());return json({data:[rows],columns:termData(rows,kind).columnsData});}
  if(kind!=='classrooms'||method!=='GET')requireAdmin();
  if(method==='GET')return json(termData(await records(w,kind),kind));
  if(method==='POST')await add(w,kind,safeData(await req.json()));
  else if(method==='PUT')await update(w,kind,integer(q.get('id')),safeData(await req.json()));
  else if(method==='DELETE'){if(q.get('id'))await remove(w,kind,integer(q.get('id')));else if(q.get('selectedTerm'))await db.query("DELETE FROM nct_records WHERE workspace_id=$1 AND kind=$2 AND data->>'schedule_term'=$3",[w,kind,q.get('selectedTerm')]);else if(kind==='classrooms'&&q.get('deleteAll')==='true')await db.query('DELETE FROM nct_records WHERE workspace_id=$1 AND kind=$2',[w,kind]);else fail('Missing selection');}
  else fail('Method not allowed',405);return json({success:true});
 }
 if(kind==='infoCount'){requireAdmin();return json({Instructors:(await records(w,'instructors')).length,Classes:(await records(w,'classrooms')).length,ResetRequests:(await records(w,'reset')).length});}
 if(kind==='announcements'){if(method==='GET')return json({data:[await records(w,kind)]});requireAdmin();if(method==='POST'){const b=await req.json();await add(w,kind,{title:string(b.title),description:string(b.description,4000),dateCreated:new Date().toISOString()});}else if(method==='DELETE'){const b=await req.json();await remove(w,kind,integer(b.id));}else fail('Method not allowed',405);return json({success:true});}
 if(kind==='roombook'){if(method==='GET'){const rows=await records(w,kind);return json([admin&&!sub?rows:rows.filter(r=>r.email===u.email)]);}const b=await req.json();if(method==='POST'){const r=safeData(b);if(!r.date||!r.startTime||!r.endTime||r.startTime>=r.endTime||!r.purpose||Number(r.capacity)<1)fail('A valid date, time range, capacity and purpose are required');await add(w,kind,{...r,fullName:u.username,email:u.email,status:2,remarks:''});}else if(method==='PATCH'){requireAdmin();if(![0,1,2].includes(Number(b.status)))fail('Invalid status');await update(w,kind,integer(q.get('id')),{status:Number(b.status),remarks:string(b.selectedRemarks)});}else fail('Method not allowed',405);return json({success:true});}
 if(kind==='users'){
  if(sub==='changePassword'&&method==='PATCH'){if(u.mode==='demo')fail('Demo has no password');const b=await req.json(),p=string(b.newPassword,256);if(p.length<12)fail('Use at least 12 characters');const a=(await db.query('SELECT password_hash FROM nct_accounts WHERE workspace_id=$1 AND id=$2',[w,u.account_id])).rows[0];if(!valid(string(b.currentPassword,256),a.password_hash))fail('Incorrect current password',403);await db.query('UPDATE nct_accounts SET password_hash=$3 WHERE workspace_id=$1 AND id=$2',[w,u.account_id,hash(p)]);return json({success:true});}
  requireAdmin();
  if(sub==='resetPassword'){if(method==='GET')return json(await records(w,'reset'));if(method==='DELETE'){await remove(w,'reset',integer(q.get('id')));return json({success:true});}}
  if(method==='GET')return json([(await db.query('SELECT id,username,email,role FROM nct_accounts WHERE workspace_id=$1 ORDER BY id',[w])).rows]);
  const id=q.get('id')?integer(q.get('id')):null;
  if(method==='DELETE'){if(id===u.account_id)fail('Cannot remove your own account');await db.query('DELETE FROM nct_accounts WHERE workspace_id=$1 AND id=$2',[w,id]);return json({success:true});}
  const b=await req.json(),name=string(b.username),email=string(b.email).toLowerCase(),p=string(b.password,256),role=Number(b.role);
  if(!name||!/^\S+@\S+\.\S+$/.test(email)||![1,2,3].includes(role)||((method==='POST'||p)&&p.length<12))fail('Valid name, email, role and password (12+ characters) required');
  if(method==='POST')await db.query('INSERT INTO nct_accounts(workspace_id,username,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',[w,name,email,hash(p),role]);
  else if(method==='PUT'){if(id===u.account_id&&role!==1)fail('Cannot demote your own account');await db.query('UPDATE nct_accounts SET username=$3,email=$4,role=$5,password_hash=COALESCE($6,password_hash) WHERE workspace_id=$1 AND id=$2',[w,id,name,email,role,p?hash(p):null]);}else fail('Method not allowed',405);return json({success:true});
 }
 if(kind==='academicFiles'){
  if(sub==='download'&&method==='GET'){const f=(await db.query('SELECT * FROM nct_files WHERE workspace_id=$1 AND name=$2',[w,q.get('name')])).rows[0];if(!f)fail('File not found',404);return new Response(f.content,{headers:{'Content-Type':'application/octet-stream','Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(f.name),'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}});}
  if(method==='GET')return json((await db.query('SELECT name,type FROM nct_files WHERE workspace_id=$1 ORDER BY name',[w])).rows);
  requireAdmin();if(method==='DELETE'){const b=await req.json();await db.query('DELETE FROM nct_files WHERE workspace_id=$1 AND name=$2',[w,b.name]);return json({success:true});}
 }
 if(kind==='upload'){
  if(sub==='staff'&&method==='GET'){requireAdmin();return json(await records(w,'staff'));}
  requireAdmin();if(method!=='POST')fail('Method not allowed',405);
  const form=await req.formData(),file=form.get('file');if(!file||typeof file==='string'||file.size>1000000)fail('Choose a file under 1 MB');
  const name=string(file.name,150),buf=Buffer.from(await file.arrayBuffer());
  if(sub==='academicFiles'){if(!/\.(pdf|docx?|xlsx?|csv|txt)$/i.test(name))fail('Unsupported file type');await transaction(async c=>{await c.query('SELECT id FROM nct_workspaces WHERE id=$1 FOR UPDATE',[w]);const s=await c.query('SELECT COALESCE(sum(octet_length(content)),0)::int n FROM nct_files WHERE workspace_id=$1 AND name<>$2',[w,name]);if(s.rows[0].n+buf.length>(u.mode==='demo'?1000000:10000000))fail('Workspace file quota reached');await c.query('INSERT INTO nct_files VALUES($1,$2,$3,$4) ON CONFLICT(workspace_id,name) DO UPDATE SET content=EXCLUDED.content,type=EXCLUDED.type',[w,name,name.split('.').pop().toLowerCase(),buf]);});return json({success:true});}
  if(!['schedule','instructors','classrooms','staff'].includes(sub)||!/\.(xlsx|csv)$/i.test(name))fail('Choose an XLSX or CSV spreadsheet');
  let matrix;
  if(/\.csv$/i.test(name)){const parsed=Papa.parse(buf.toString('utf8'),{skipEmptyLines:'greedy'});if(parsed.errors.length)fail('Invalid CSV');matrix=parsed.data;}
  else {
   // Reject excessive expansion before parsing an uploaded ZIP-based spreadsheet.
   let eocd=-1;for(let i=buf.length-22;i>=Math.max(0,buf.length-65557);i--)if(buf.readUInt32LE(i)===0x06054b50){eocd=i;break;}
   if(eocd<0)fail('Invalid XLSX file');
   const entries=buf.readUInt16LE(eocd+10);let at=buf.readUInt32LE(eocd+16),expanded=0;
   if(entries>500)fail('Spreadsheet contains too many archive entries');
   for(let i=0;i<entries;i++){if(at+46>buf.length||buf.readUInt32LE(at)!==0x02014b50)fail('Invalid XLSX archive');expanded+=buf.readUInt32LE(at+24);if(expanded>12000000)fail('Spreadsheet expands beyond the upload limit');at+=46+buf.readUInt16LE(at+28)+buf.readUInt16LE(at+30)+buf.readUInt16LE(at+32);}
   matrix=await readSheet(buf);
  }
  if(!matrix.length||matrix.length>501||matrix[0].length>80)fail('Spreadsheet must contain up to 500 rows and 80 columns');
  const headers=matrix[0].map(x=>String(x??'').trim());
  let rows=matrix.slice(1).filter(r=>r.some(v=>v!==null&&v!=='')).map(row=>Object.fromEntries(headers.map((h,i)=>[h,row[i]??''])));
  if(sub==='staff')rows=/\.csv$/i.test(name)?processCsvData(rows):processExcelData(matrix);
  else rows=rows.map(row=>{const data={};for(const [raw,v] of Object.entries(row)){const k=raw.trim().toLowerCase().replace(/[^a-z0-9]+/g,'_').replace(/^_|_$/g,'');if(!k||['id','__proto__','constructor','prototype'].includes(k))continue;let val=v;if(v instanceof Date)val=/time/.test(k)?v.toISOString().slice(11,16):v.toISOString().slice(0,10);else if(typeof v==='number'&&/time/.test(k)&&v>=0&&v<1){const m=Math.round(v*1440)%1440;val=String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');}else if(typeof v==='number'&&/date/.test(k)&&v>60&&v<100000)val=new Date((v-25569)*86400000).toISOString().slice(0,10);data[k]=val;}if(sub!=='classrooms')data.schedule_term=name.replace(/\.(xlsx|csv)$/i,'');return safeData(data);});
  if(!rows.length||rows.length>500)fail('Spreadsheet must contain 1–500 valid rows');
  await transaction(async c=>{await c.query('SELECT id FROM nct_workspaces WHERE id=$1 FOR UPDATE',[w]);if(['classrooms','staff'].includes(sub))await c.query('DELETE FROM nct_records WHERE workspace_id=$1 AND kind=$2',[w,sub]);const n=(await c.query('SELECT count(*)::int n FROM nct_records WHERE workspace_id=$1 AND kind=$2',[w,sub])).rows[0].n;if(n+rows.length>2000)fail('Record quota reached');if(u.mode==='demo'&&(await c.query('SELECT COALESCE(sum(octet_length(data::text)),0)::int n FROM nct_records WHERE workspace_id=$1',[w])).rows[0].n+JSON.stringify(rows).length>1000000)fail('Demo data quota reached');if(rows.some(r=>JSON.stringify(r).length>12000)||JSON.stringify(rows).length>500000)fail('Spreadsheet contains too much text');await c.query('INSERT INTO nct_records(workspace_id,kind,data) SELECT $1,$2,value FROM jsonb_array_elements($3::jsonb)',[w,sub,JSON.stringify(rows)]);});return json({success:true,imported:rows.length});
 }
 if(kind==='events'){requireAdmin();if(action==='share')fail('Email delivery is not configured',501);if(method==='GET')return json(await records(w,kind));if(method==='DELETE'){await remove(w,kind,integer(sub));return json({success:true});}const b=safeData(await req.json());if(method==='POST')return json({id:await add(w,kind,b)});if(method==='PUT'){await update(w,kind,integer(sub),b);return json({success:true});}}
 if(kind==='subscribe')fail('Automatic email reminders are not configured',501);
 if(kind==='inventory'){if(method==='GET'){const a=(await records(w,kind))[0];return json(a??{stationery:[],merchandise:[]});}if(method==='PUT'){const b=await req.json();if(!Array.isArray(b.stationery)||!Array.isArray(b.merchandise)||JSON.stringify(b).length>12000)fail('Invalid inventory');await transaction(async c=>{await c.query('SELECT id FROM nct_workspaces WHERE id=$1 FOR UPDATE',[w]);await c.query('DELETE FROM nct_records WHERE workspace_id=$1 AND kind=$2',[w,kind]);await add(w,kind,{stationery:b.stationery,merchandise:b.merchandise},c);});return json({success:true});}}
 fail('Not found',404);
 }catch(e){if(!e.status&&e.code!=='23505')console.error('API failure',e.code??e.name);return json({error:e.status?e.message:e.code==='23505'?'This record already exists':'Request could not be completed'},e.status??(e.code==='23505'?409:500));}
}
export {handle as GET,handle as POST,handle as PUT,handle as PATCH,handle as DELETE};
