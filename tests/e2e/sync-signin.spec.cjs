'use strict';
/* Cloud sync sign-in with a one-time code typed into Settings (no reliance on opening an email link in the same
   browser). Supabase's auth endpoints are stubbed here: nothing is sent and no account is touched. */
const {test,expect}=require('@playwright/test');
const {openApp}=require('../helpers/page.cjs');
// the music beta keeps cloud sync off (js/sync/config.js, docs/MUSIC_MODE.md): sign-in is tested on the main and beta sites
test.skip(true,'cloud sync is off on the music beta');

const USER={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'student@example.com',
  app_metadata:{provider:'email'},user_metadata:{},created_at:'2026-11-29T00:00:00Z'};

async function stubAuth(page,{good='123456'}={}){
  const calls={otp:[],verify:[]};
  await page.route('**/auth/v1/otp*',async r=>{calls.otp.push(JSON.parse(r.request().postData()||'{}'));await r.fulfill({status:200,contentType:'application/json',body:'{}'})});
  await page.route('**/auth/v1/verify*',async r=>{
    const b=JSON.parse(r.request().postData()||'{}');calls.verify.push(b);
    if(b.token!==good)return r.fulfill({status:403,contentType:'application/json',body:JSON.stringify({code:403,error_code:'otp_expired',msg:'Token has expired or is invalid'})});
    const now=Math.floor(Date.now()/1000);
    await r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({access_token:'test-access',token_type:'bearer',expires_in:3600,expires_at:now+3600,refresh_token:'test-refresh',user:USER})});
  });
  await page.route('**/auth/v1/user*',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(USER)}));
  return calls;
}

test('sign in to cloud sync with a code from the email',async({page})=>{
  const calls=await stubAuth(page);
  await openApp(page);
  await page.locator('#btnSettings').click();
  await page.locator('#tab-sync').click();
  await page.locator('#syLoad').click();
  await page.locator('#syEmail').fill('student@example.com');
  await page.locator('#sySend').click();
  await expect(page.locator('#syncBox')).toContainText('We emailed a sign-in code to student@example.com');
  expect(calls.otp[0].email).toBe('student@example.com');
  // the code field is ready for the keyboard's one-time-code autofill
  await expect(page.locator('#syCode')).toHaveAttribute('autocomplete','one-time-code');
  await expect(page.locator('#syResend')).toBeDisabled(); // one code a minute
  // a wrong code is refused with a clear message, then the right one signs in
  await page.locator('#syCode').fill('999999');await page.locator('#syVerify').click();
  await expect(page.locator('#syMsg')).toContainText('didn’t work');
  await page.locator('#syCode').fill('12 34 56');await page.locator('#syVerify').click();
  await expect(page.locator('#syncBox')).toContainText('Signed in as student@example.com');
  expect(calls.verify.at(-1)).toMatchObject({email:'student@example.com',token:'123456'});
  await expect(page.locator('#syOn')).toBeVisible(); // next step: turn sync on
});

test('a reload while waiting keeps the code screen, and you can switch email',async({page})=>{
  await stubAuth(page);
  await openApp(page);
  await page.locator('#btnSettings').click();await page.locator('#tab-sync').click();await page.locator('#syLoad').click();
  await page.locator('#syEmail').fill('student@example.com');await page.locator('#sySend').click();
  await expect(page.locator('#syCode')).toBeVisible();
  await page.reload();await page.waitForFunction(()=>typeof openSettings==='function');
  await page.locator('#btnSettings').click();
  if(await page.locator('#syLoad').isVisible())await page.locator('#syLoad').click();
  await expect(page.locator('#syncBox')).toContainText('student@example.com');
  await page.locator('#syOther').click();
  await expect(page.locator('#syEmail')).toBeVisible();
});
