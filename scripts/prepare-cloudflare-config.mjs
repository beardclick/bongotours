import { readFile,writeFile } from 'node:fs/promises';

const source=new URL('../dist/server/wrangler.json',import.meta.url);
const target=new URL('../dist/server/wrangler.cloudflare.json',import.meta.url);
const config=JSON.parse(await readFile(source,'utf8'));
delete config.legacy_env;
config.name='bongo-outdoors-staging';
// Pin the production account: never provision resources in the CLI's unrelated default account.
config.account_id='808b542eb17d1d79c992d8e85164cd26';
config.d1_databases=[{binding:'DB',database_name:'bongo-outdoors-staging',database_id:'c7b4070b-77f0-4e3c-869f-a37eb84270ce'}];
config.r2_buckets=[{binding:'FILES',bucket_name:'bongo-outdoors-staging-files'}];
config.vars={
  ...(config.vars??{}),
  SUPABASE_URL:'https://ysymfuonqcndxuvidlfa.supabase.co',
  SITE_URL:'https://bongoutdoors.com',
  PAYPAL_MODE:'live',
  TURNSTILE_SITE_KEY:'0x4AAAAAAEdcBoTNLErnUbDy',
  MAIL_FROM:'Bongo Outdoors <reservas@bongoutdoors.com>',
  NEXT_PUBLIC_GA_ID:'G-8WQ9FBYXE7',
  NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION:'googlef60a0889e0d7b206',
  YAPPY_MODE:'production',
  YAPPY_MERCHANT_ID:'3a700b8b-da33-49cd-9907-590619be8f08',
};
await writeFile(target,`${JSON.stringify(config,null,2)}\n`);
console.log('Configuración de Cloudflare preparada.');
