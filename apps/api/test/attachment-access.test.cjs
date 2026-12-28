// Run after the API build. Uses temporary storage, synthetic users and a fake Prisma provider.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { ConfigService } = require('@nestjs/config');
const { JwtService } = require('@nestjs/jwt');
const dist = '../dist/apps/api/src/';
const { AttachmentController } = require(dist+'modules/conversations/attachment.controller');
const { PrismaService } = require(dist+'modules/prisma/prisma.service');
const { JwtStrategy } = require(dist+'modules/auth/jwt.strategy');
const { TenantContextMiddleware } = require(dist+'common/middleware/tenant-context.middleware');

test('attachment access over HTTP (no external services)', async t => {
  const prev = process.cwd();
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'inbox-fixture-'));
  const jwt = new JwtService({secret: randomBytes(32).toString('hex')});
  const secret = randomBytes(32).toString('hex');
  const config = new ConfigService({JWT_SECRET: secret});
  const url = '/uploads/whatsapp/alpha/whatsapp_alpha_100';
  const users = Object.fromEntries([['owner','BUSINESS_OWNER','alpha'],['agent','AGENT','alpha'],['other','BUSINESS_OWNER','beta'],['admin','AGENCY_ADMIN',null],['unknown','ADMIN','alpha']].map(([id,role,businessId])=>[id,{id,role,businessId,isActive:true}]));
  const db = {user:{findUnique: async ({where})=>users[where.id]}, message:{findFirst:async ({where})=>
    where.id==='photo' && where.conversationId==='chat' && where.businessId==='alpha' && where.conversation?.businessId==='alpha' ? {mediaUrl:url}:null}};
  class FixtureModule {}
  Module({controllers:[AttachmentController],providers:[JwtStrategy,{provide:ConfigService,useValue:config},{provide:PrismaService,useValue:db}]})(FixtureModule);
  let app;
  try {
    process.chdir(dir);
    await fs.mkdir(path.dirname(path.join(dir,url)),{recursive:true});
    await fs.writeFile(path.join(dir,url),'synthetic fixture');
    app = await NestFactory.create(FixtureModule,{logger:false});
    const middleware = new TenantContextMiddleware(jwt, config);
    app.use(middleware.use.bind(middleware));
    app.setGlobalPrefix('api');
    await app.listen(0,'127.0.0.1');
    const base=await app.getUrl();
    const endpoint='/api/conversations/chat/messages/photo/attachment';
    const get=(id, tenant, route=endpoint)=>fetch(base+route,{headers:{...(id?{Authorization:'Bearer '+jwt.sign({sub:id,role:users[id].role,businessId:users[id].businessId},{secret})}:{}),...(tenant?{'X-Business-ID':tenant}:{})}});
    await t.test('signed out: 401',async()=>assert.equal((await get()).status,401));
    await t.test('other tenant: no message disclosure (404)',async()=>assert.equal((await get('other')).status,404));
    await t.test('unknown role: 403',async()=>assert.equal((await get('unknown')).status,403));
    await t.test('agency admin without selected tenant: 403',async()=>assert.equal((await get('admin')).status,403));
    for (const id of ['owner','agent','admin']) await t.test(`${id}: authorized fixture and private cache policy`,async()=>{
      const res=await get(id,'alpha');assert.equal(res.status,200);assert.equal(res.headers.get('cache-control'),'private, no-store');assert.equal(await res.text(),'synthetic fixture');
    });
    await t.test('wrong conversation: 404',async()=>assert.equal((await get('agent',null,endpoint.replace('/chat/','/different/'))).status,404));
  } finally {try {await app?.close();} finally {process.chdir(prev);await fs.rm(dir,{recursive:true,force:true});}}
});
