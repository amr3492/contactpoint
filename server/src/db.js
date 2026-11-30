const {createClient}=require('@libsql/client');
const {AsyncLocalStorage}=require('node:async_hooks');
async function openDb(file){
 const client=createClient({url:file===':memory:'?'file::memory:':file?`file:${file}`:process.env.TURSO_DATABASE_URL||'file:contactpoint.db',authToken:process.env.TURSO_AUTH_TOKEN});
 await client.executeMultiple(`
 CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,username TEXT NOT NULL UNIQUE,email TEXT,name TEXT NOT NULL,password_hash TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS contacts(id INTEGER PRIMARY KEY,external_id TEXT UNIQUE,name TEXT NOT NULL,phone TEXT,email TEXT,stage TEXT NOT NULL DEFAULT 'lead',tags TEXT NOT NULL DEFAULT '',deleted INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS invoices(id TEXT PRIMARY KEY,customer_external_id TEXT,type TEXT NOT NULL,status TEXT NOT NULL,total INTEGER NOT NULL,tax INTEGER,discount INTEGER,created_at TEXT NOT NULL,payload TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS notes(id INTEGER PRIMARY KEY,contact_id INTEGER NOT NULL REFERENCES contacts(id),actor_id INTEGER NOT NULL REFERENCES users(id),body TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS tasks(id INTEGER PRIMARY KEY,contact_id INTEGER NOT NULL REFERENCES contacts(id),title TEXT NOT NULL,due_at TEXT NOT NULL,done INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor_id INTEGER,action TEXT NOT NULL,detail TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
 CREATE INDEX IF NOT EXISTS invoices_customer ON invoices(customer_external_id);
 `);
 try{await client.execute('ALTER TABLE users ADD COLUMN email TEXT');}catch(e){/* column already there */}
 if(process.env.ADMIN_EMAIL){try{await client.execute({sql:'UPDATE users SET email=? WHERE email IS NULL AND id=(SELECT MIN(id) FROM users)',args:[process.env.ADMIN_EMAIL]});}catch(e){}}
 const context=new AsyncLocalStorage();let tail=Promise.resolve();const execute=(sql,args)=>(context.getStore()||client).execute({sql,args});
 return {prepare(sql){return {get:async(...args)=>(await execute(sql,args)).rows[0],all:async(...args)=>(await execute(sql,args)).rows,run:async(...args)=>{const r=await execute(sql,args);return {lastInsertRowid:Number(r.lastInsertRowid),changes:r.rowsAffected};}};},atomic(fn){const work=tail.then(async()=>{const tx=await client.transaction('write');try{const r=await context.run(tx,fn);await tx.commit();return r;}catch(e){await tx.rollback();throw e;}finally{tx.close();}});tail=work.catch(()=>{});return work;},close:()=>client.close()};
}
module.exports={openDb};
