import test from "node:test";
import assert from "node:assert/strict";
import {apiRequestUrl,isolatedConfig as realConfig,loopback,psqlSpec} from "../g02/isolated-preflight.mjs";
const isolatedConfig=(config)=>realConfig(config,[]); // pure policy test; real runner uses process.execArgv
const cfg={
 G02_ISOLATED:"I_CONFIRM_DISPOSABLE_SYNTHETIC",
 G02_API_URL:"http://127.0.0.1:54321",
 G02_DB_URL:"postgresql://postgres:synthetic@127.0.0.1:54322/postgres",
 G02_MAILPIT_URL:"http://127.0.0.1:54324",
 G02_MARKER:"00000000-0000-4000-8000-000000000123",
 G02_ANON_KEY:"SYNTHETIC_ONLY"
};
test("explicit numeric loopback only",()=>{
 assert.equal(isolatedConfig(cfg).api,cfg.G02_API_URL);
 assert.equal(isolatedConfig({...cfg,G02_API_URL:"http://[::1]:54321"}).api,"http://[::1]:54321");
 for(const bad of ["http://example.invalid:54321","http://localhost:54321","http://127.0.0.1","http://127.0.0.1:54321@remote.invalid:123"]){
  assert.throws(()=>isolatedConfig({...cfg,G02_API_URL:bad}));
 }
});
test("confirmation, marker and API origin must be valid",()=>{
 for(const patch of [{G02_ISOLATED:""},{G02_MARKER:"-".repeat(36)},{G02_ANON_KEY:""},{G02_API_URL:"http://127.0.0.1:54321/path"},{G02_API_URL:"http://127.0.0.1:54321/?x=y"},{G02_API_URL:"http://u:p@127.0.0.1:54321"},{G02_MAILPIT_URL:"http://example.invalid:54324"}]){
  assert.throws(()=>isolatedConfig({...cfg,...patch}));
 }
});
test("libpq query or fragment cannot override loopback",()=>{
 for(const suffix of ["?host=example.invalid","?hostaddr=203.0.113.1","?service=outside","?dbname=host%3Dexample.invalid","#x"]){
  assert.throws(()=>psqlSpec(cfg.G02_DB_URL+suffix));
 }
});
test("database name cannot be interpreted as another connection string",()=>{
 for(const path of ["/host=example.invalid","/postgresql%3A%2F%2Fexample.invalid","/db%20host%3Dexample.invalid","/"]){
  assert.throws(()=>psqlSpec("postgresql://postgres:synthetic@127.0.0.1:54322"+path));
 }
 assert.throws(()=>psqlSpec("postgresql://postgres:synthetic@example.invalid:54322/postgres"));
});
test("psql target explicit; inherited libpq overrides removed; password not in argv",()=>{
 const spec=psqlSpec(cfg.G02_DB_URL,{PGHOSTADDR:"203.0.113.1",PGHOST:"remote.invalid",PGSERVICE:"other",PGSERVICEFILE:"other",PGDATABASE:"remote",PGUSER:"remote",PGOPTIONS:"external",PGPASSWORD:"bad",PSQLRC:"external",PATH:"/bin"});
 assert.deepEqual(spec.args.slice(-8),["-h","127.0.0.1","-p","54322","-U","postgres","-d","postgres"]);
 assert.equal(spec.args.includes("synthetic"),false);
 assert.equal(spec.env.PGPASSWORD,"synthetic");
 for(const key of ["PGHOSTADDR","PGHOST","PGSERVICE","PGSERVICEFILE","PGDATABASE","PGUSER","PSQLRC"])assert.equal(spec.env[key],undefined,key);
 assert.equal(spec.env.PGOPTIONS,"-c statement_timeout=20000 -c standard_conforming_strings=on");
 assert.equal(spec.env.PGSSLMODE,"disable");
});
test("HTTP wrapper restricts origin and credentials",()=>{
 assert.equal(apiRequestUrl(cfg.G02_API_URL+"/auth/v1/verify?token=x",cfg.G02_API_URL).pathname,"/auth/v1/verify");
 for(const bad of ["http://127.0.0.1:54324/path","http://example.invalid:54321","http://u:p@127.0.0.1:54321/path","http://127.0.0.1:54321/path#x"])assert.throws(()=>apiRequestUrl(bad,cfg.G02_API_URL));
 // A local portal redirect is checked separately, not fetched by this script.
 assert.equal(loopback("local portal","http://127.0.0.1:5173/path?x=y",["http:"]).port,"5173");
});
test("environment-proxy activation rejected",()=>{
 assert.throws(()=>isolatedConfig({...cfg,NODE_USE_ENV_PROXY:"1"}));
 assert.throws(()=>isolatedConfig({...cfg,NODE_OPTIONS:"--use-env-proxy"}));
 assert.throws(()=>realConfig(cfg,["--use-env-proxy"]));
});
