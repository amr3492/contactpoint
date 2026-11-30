const express=require('express');
const bcrypt=require('bcryptjs');
const jwt=require('jsonwebtoken');
const crypto=require('node:crypto');
const helmet=require('helmet');
const {rateLimit}=require('express-rate-limit');
function createApp(db,{secret=process.env.JWT_SECRET||crypto.randomBytes(48).toString('hex'),setupToken=process.env.SETUP_TOKEN}={}){
 const app=express();app.set('trust proxy',1);app.use(helmet());app.use(express.json({limit:'200kb'}));
 const bad=(res,error,status=400)=>res.status(status).json({error});
 const wrap=fn=>async(req,res,next)=>{try{await fn(req,res);}catch(e){next(e);}};
 const write=fn=>wrap(async(req,res)=>{const out=await db.atomic(()=>fn(req));res.status(out?.status||200).json(out?.data??{ok:true});});
 const fail=(message,status=400)=>{throw Object.assign(new Error(message),{status});};
 const audit=async(actor,action,detail)=>db.prepare('INSERT INTO audit(actor_id,action,detail) VALUES(?,?,?)').run(actor,action,detail);
 app.use('/api/auth',rateLimit({windowMs:900000,limit:30,standardHeaders:'draft-7',legacyHeaders:false}));
 app.use('/api/setup',rateLimit({windowMs:900000,limit:10,standardHeaders:'draft-7',legacyHeaders:false}));
 app.get('/api/health',(req,res)=>res.json({ok:true,service:'contactpoint',version:1}));
 app.get('/api/setup',wrap(async(req,res)=>res.json({required:!(await db.prepare('SELECT id FROM users LIMIT 1').get())})));
 app.post('/api/setup',write(async req=>{
  if(await db.prepare('SELECT id FROM users LIMIT 1').get())fail('Already configured',409);
  const b=req.body||{},a=Buffer.from(String(b.setup_token||'')),z=Buffer.from(String(setupToken||''));
  if(!setupToken||a.length!==z.length||!crypto.timingSafeEqual(a,z))fail('Valid setup token required',403);
  const email=typeof b.email==='string'&&b.email.trim()?b.email.trim().toLowerCase():null;
  const username=String(b.username||(email?email.split('@')[0]:'')).trim().toLowerCase();
  if(email&&!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email))fail('Enter a valid email');
  if(!/^[a-z0-9_.-]{3,40}$/.test(username)||typeof b.name!=='string'||!b.name.trim()||typeof b.password!=='string'||b.password.length<10)fail('Name, an email and a password of at least 10 characters required');
  await db.prepare('INSERT INTO users(username,email,name,password_hash) VALUES(?,?,?,?)').run(username,email,b.name.trim(),await bcrypt.hash(b.password,12));
  return {status:201,data:{ok:true}};
 }));
 app.post('/api/auth/login',wrap(async(req,res)=>{
  const id=String(req.body.email||req.body.username||'').trim().toLowerCase();
  const u=await db.prepare('SELECT * FROM users WHERE lower(email)=? OR lower(username)=?').get(id,id);
  if(!u||typeof req.body.password!=='string'||!await bcrypt.compare(req.body.password,u.password_hash))return bad(res,'Wrong email or password',401);
  res.json({token:jwt.sign({sub:u.id},secret,{expiresIn:'8h'}),user:{id:u.id,name:u.name,username:u.username,email:u.email||null}});
 }));
 app.use('/api',async(req,res,next)=>{try{const h=req.headers.authorization||'';if(!h.startsWith('Bearer '))return bad(res,'Sign in required',401);const p=jwt.verify(h.slice(7),secret);const u=await db.prepare('SELECT id,name FROM users WHERE id=?').get(p.sub);if(!u)return bad(res,'Sign in required',401);req.user=u;next();}catch{return bad(res,'Session expired. Sign in again.',401);}});
 app.get('/api/contacts',wrap(async(req,res)=>res.json(await db.prepare(`SELECT c.*,
 (SELECT COUNT(*) FROM invoices i WHERE i.customer_external_id=c.external_id AND i.type='sale' AND i.status='completed') purchases,
 (SELECT COALESCE(SUM(CASE WHEN i.type='return' THEN -i.total ELSE i.total END),0) FROM invoices i WHERE i.customer_external_id=c.external_id AND i.status='completed') net_total,
 (SELECT MAX(created_at) FROM invoices i WHERE i.customer_external_id=c.external_id) last_purchase,
 (SELECT COUNT(*) FROM tasks t WHERE t.contact_id=c.id AND t.done=0) open_tasks
 FROM contacts c WHERE c.deleted=0 ORDER BY c.name`).all())));
 app.post('/api/contacts',write(async req=>{
  const b=req.body||{};if(typeof b.name!=='string'||!b.name.trim()||b.name.length>150)fail('Add a name up to 150 characters');
  const r=await db.prepare('INSERT INTO contacts(name,phone,email) VALUES(?,?,?)').run(b.name.trim(),String(b.phone||'').slice(0,40)||null,String(b.email||'').slice(0,150)||null);
  await audit(req.user.id,'contact_created',String(r.lastInsertRowid));return {status:201,data:{id:r.lastInsertRowid}};
 }));
 app.patch('/api/contacts/:id',write(async req=>{
  const c=await db.prepare('SELECT * FROM contacts WHERE id=? AND deleted=0').get(Number(req.params.id));if(!c)fail('Contact not found',404);
  const b=req.body||{};if(!['lead','qualified','customer','inactive'].includes(b.stage)||typeof b.tags!=='string'||b.tags.length>300)fail('Choose a stage and tags up to 300 characters');
  await db.prepare('UPDATE contacts SET stage=?,tags=?,updated_at=CURRENT_TIMESTAMP WHERE id=?').run(b.stage,b.tags,c.id);await audit(req.user.id,'contact_updated',JSON.stringify({id:c.id,before:{stage:c.stage,tags:c.tags},after:b}));
 }));
 app.get('/api/contacts/:id',wrap(async(req,res)=>{
  const id=Number(req.params.id),contact=await db.prepare('SELECT * FROM contacts WHERE id=? AND deleted=0').get(id);if(!contact)return bad(res,'Contact not found',404);
  res.json({contact,notes:await db.prepare('SELECT n.*,u.name actor FROM notes n JOIN users u ON u.id=n.actor_id WHERE contact_id=? ORDER BY n.id DESC').all(id),tasks:await db.prepare('SELECT * FROM tasks WHERE contact_id=? ORDER BY done,due_at').all(id),invoices:contact.external_id?await db.prepare('SELECT id,type,status,total,created_at FROM invoices WHERE customer_external_id=? ORDER BY created_at DESC LIMIT 200').all(contact.external_id):[]});
 }));
 app.post('/api/contacts/:id/notes',write(async req=>{
  const id=Number(req.params.id),body=req.body?.body;if(!await db.prepare('SELECT id FROM contacts WHERE id=? AND deleted=0').get(id))fail('Contact not found',404);
  if(typeof body!=='string'||!body.trim()||body.length>2000)fail('Write a note up to 2000 characters');
  await db.prepare('INSERT INTO notes(contact_id,actor_id,body) VALUES(?,?,?)').run(id,req.user.id,body.trim());await audit(req.user.id,'note_added',String(id));
 }));
 app.post('/api/contacts/:id/tasks',write(async req=>{
  const id=Number(req.params.id),b=req.body||{};if(!await db.prepare('SELECT id FROM contacts WHERE id=? AND deleted=0').get(id))fail('Contact not found',404);
  if(typeof b.title!=='string'||!b.title.trim()||b.title.length>200||!/^\d{4}-\d{2}-\d{2}$/.test(b.due_at||'')||Number.isNaN(Date.parse(b.due_at)))fail('Add a task and due date');
  await db.prepare('INSERT INTO tasks(contact_id,title,due_at) VALUES(?,?,?)').run(id,b.title.trim(),b.due_at);await audit(req.user.id,'task_added',String(id));
 }));
 app.patch('/api/tasks/:id',write(async req=>{
  if(typeof req.body.done!=='boolean')fail('Choose a task state');const r=await db.prepare('UPDATE tasks SET done=? WHERE id=?').run(req.body.done?1:0,Number(req.params.id));if(!r.changes)fail('Task not found',404);
 }));
 app.get('/api/connection',(req,res)=>res.json({state:'disconnected',source:'Tillpoint',scopes:['export:customers','export:sales'],detail:'Connection is not configured. No source data is being copied. Existing Tillpoint CRM remains in service.'}));
 app.get('/api/backup',wrap(async(req,res)=>{const data={};for(const t of ['contacts','invoices','notes','tasks','audit'])data[t]=await db.prepare(`SELECT * FROM ${t}`).all();res.json({version:1,exported_at:new Date().toISOString(),data,credential_backup:false});}));
 app.use('/api',(req,res)=>bad(res,'Not found',404));
 app.use((e,req,res,next)=>{if(!e.status)console.error(e);bad(res,e.status?e.message:'Server error',e.status||500);});return app;
}
module.exports={createApp};
