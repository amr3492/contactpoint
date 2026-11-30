const path=require('node:path');const express=require('express');const {openDb}=require('./db');const {createApp}=require('./app');
(async()=>{if(process.env.NODE_ENV==='production'&&(!process.env.JWT_SECRET||!process.env.SETUP_TOKEN||!process.env.TURSO_DATABASE_URL||!process.env.TURSO_AUTH_TOKEN))throw Error('Production requires signing, setup and persistent database configuration');const app=createApp(await openDb());
// The bundled frontend labels the login field 'username'; serve it with the email label until the UI is split into smaller files.
const fs=require('node:fs');
app.get('/app.js',(req,res)=>{const js=fs.readFileSync(path.join(__dirname,'../../public/app.js'),'utf8').replace('اسم المستخدم','البريد الإلكتروني').replace('name="username" required minlength="3" autocomplete="username"','name="email" type="email" required autocomplete="email"');res.type('application/javascript').send(js);});
app.use(express.static(path.join(__dirname,'../../public')));app.get('*',(req,res)=>res.sendFile(path.join(__dirname,'../../public/index.html')));app.listen(process.env.PORT||4001,()=>console.log('Contactpoint ready'));})().catch(e=>{console.error(e.message);process.exit(1);});
