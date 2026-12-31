import {hoviyatSupabase} from './supabaseClient';

let heartbeatStarted=false;

function deviceId():string {
  const key='hoviyat_device_id';
  try {
    let value=localStorage.getItem(key);
    if(value&&/^[a-zA-Z0-9._:-]{12,128}$/.test(value)) return value;
    value=crypto.randomUUID();
    localStorage.setItem(key,value);
    return value;
  } catch {
    return crypto.randomUUID();
  }
}

async function syncHoviyatDeviceSession():Promise<string> {
  const ua=navigator.userAgent||'';
  const platform=/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iOS':/Windows/i.test(ua)?'Windows':/Mac OS/i.test(ua)?'macOS':'Web';
  const {data,error}=await hoviyatSupabase.rpc('sync_hoviyat_device_session',{
    p_device_id:deviceId(),
    p_device_label:platform==='Android'?'هویت · Android':platform==='iOS'?'هویت · iOS':'هویت · '+platform,
    p_platform:platform,
    p_system_version:ua.slice(0,64),
    p_app_version:'HOVIYAT Messenger'
  });
  if(error) throw error;
  if(typeof data!=='string') throw new Error('HOVIYAT_SESSION_SYNC_FAILED');
  (window as any).__hoviyatSessionId=data;
  return data;
}

async function recordHoviyatLoginEvent():Promise<void> {
  const {data,error}=await hoviyatSupabase.auth.getSession();
  if(error) throw error;
  if(!data.session) throw new Error('HOVIYAT_AUTH_SESSION_MISSING');
  const result=await hoviyatSupabase.rpc('record_hoviyat_login_event');
  if(result.error) throw result.error;
}

function startHoviyatSessionHeartbeat():void {
  if(heartbeatStarted) return;
  heartbeatStarted=true;
  let running=false;
  const tick=async()=>{
    if(running) return;
    running=true;
    try {
      await syncHoviyatDeviceSession();
    } catch(error) {
      console.warn('[HOVIYAT] session heartbeat failed:',error instanceof Error?error.message:String(error));
    } finally {
      running=false;
    }
  };
  window.setInterval(()=>{void tick();},30000);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible') void tick();
  });
}

function normalizeLoginPhone(value:string):string {
  const digits:Record<string,string>={'۰':'0','۱':'1','۲':'2','۳':'3','۴':'4','۵':'5','۶':'6','۷':'7','۸':'8','۹':'9','٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9'};
  let phone=value.replace(/[۰-۹٠-٩]/g,digit=>digits[digit]||digit).trim().replace(/[\s().-]/g,'');
  if(phone.startsWith('00')) phone='+'+phone.slice(2);
  if(!/^\+[1-9]\d{7,14}$/.test(phone)) throw new Error('شماره را همراه کد کشور وارد کن؛ نمونه: +98912XXXXXXX');
  return phone;
}

async function phoneLoginEmail(phone:string):Promise<string> {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode('HOVIYAT_PHONE_LOGIN_V1:'+phone));
  const hash=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  return 'p'+hash+'@login.hoviyat.invalid';
}

// Previous HOVIYAT releases used this private alias format. Keep it as a
// sign-in fallback so existing phone accounts remain recoverable after upgrades.
async function legacyPhoneLoginEmail(phone:string):Promise<string> {
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(phone));
  const hash=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,'0')).join('');
  return hash+'@accounts.hoviyat.invalid';
}

function showHoviyatPhoneAuthScreen(initialMode:'login'|'signup'|'link'='login'):Promise<void> {
  return new Promise((resolve)=>{
    document.getElementById('hoviyat-phone-auth')?.remove();
    const root=document.createElement('main');
    root.id='hoviyat-phone-auth';
    root.dir='rtl';
    root.style.cssText='position:fixed;inset:0;z-index:2147483646;display:grid;place-items:center;overflow:auto;padding:24px;box-sizing:border-box;background:radial-gradient(ellipse at 50% 0%,#303b59 0%,#171827 58%,#10131f 100%);color:#fff;font-family:system-ui,Tahoma,sans-serif';
    const card=document.createElement('section');
    card.style.cssText='width:min(100%,420px);box-sizing:border-box;padding:28px 24px;border:1px solid #ffffff1a;border-radius:26px;background:#202638;box-shadow:0 24px 80px #0008';
    const logo=document.createElement('div');
    logo.textContent='ه';
    logo.style.cssText='display:grid;place-items:center;width:68px;height:68px;margin:0 auto 16px;border-radius:22px;background:linear-gradient(135deg,#ff9a42,#e85a13);font-size:48px;font-weight:900';
    const heading=document.createElement('h1');
    heading.textContent='به هویت خوش آمدی';
    heading.style.cssText='margin:0 0 8px;text-align:center;font-size:25px';
    const intro=document.createElement('p');
    intro.textContent='با شماره تلفن و رمز عبور وارد شو یا حساب جدید بساز.';
    intro.style.cssText='margin:0 0 22px;text-align:center;color:#c9c1bb;line-height:1.8;font-size:14px';
    const form=document.createElement('form');
    form.style.cssText='display:grid;gap:12px';
    const makeField=(labelText:string,type:string,placeholder:string,autocomplete:HTMLInputElement['autocomplete'])=>{
      const wrap=document.createElement('label');
      wrap.style.cssText='display:grid;gap:7px;color:#e8e1db;font-size:13px';
      const label=document.createElement('span');label.textContent=labelText;
      const input=document.createElement('input');
      input.type=type;input.placeholder=placeholder;input.autocomplete=autocomplete;
      input.style.cssText='width:100%;box-sizing:border-box;padding:14px 13px;border:1px solid #51463f;border-radius:13px;background:#171513;color:#fff;font:inherit;outline:none;direction:ltr;text-align:left';
      wrap.append(label,input);return {wrap,input};
    };
    const phone=makeField('شماره تلفن با کد کشور','tel','+98912XXXXXXX','tel');
    const username=makeField('نام کاربری','text','مثلاً sadra_915','username');
    const displayName=makeField('نام نمایشی','text','نامی که دیگران می‌بینند','name');
    const password=makeField('رمز عبور','password','حداقل ۱۰ نویسه','new-password');
    const status=document.createElement('p');
    status.setAttribute('role','status');
    status.style.cssText='min-height:22px;margin:0;color:#ffb27b;font-size:13px;line-height:1.7';
    const submit=document.createElement('button');
    submit.type='submit';submit.textContent='ورود';
    submit.style.cssText='border:0;border-radius:14px;padding:14px;background:#f47721;color:#fff;font-size:16px;font-weight:700;cursor:pointer';
    const switcher=document.createElement('button');
    switcher.type='button';switcher.textContent='حساب جدید می‌خواهم';
    switcher.style.cssText='border:0;background:transparent;color:#ffad70;padding:10px;font:inherit;cursor:pointer';
    const note=document.createElement('p');
    note.textContent='شماره تلفن شناسه ورود است؛ در این نسخه کد تأیید پیامکی ارسال نمی‌شود.';
    note.style.cssText='margin:4px 0 0;color:#9e958e;font-size:11px;line-height:1.8;text-align:center';
    let mode:'login'|'signup'|'link'=initialMode;
    const renderMode=()=>{
      const signup=mode==='signup';
      const link=mode==='link';
      const needsProfile=signup||link;
      heading.textContent=link?'اتصال شماره به حساب قبلی':signup?'ساخت حساب هویت':'به هویت خوش آمدی';
      intro.textContent=link
        ?'حساب فعلی و شناسه‌ات حفظ می‌شود؛ شماره و رمز را برای فعال‌کردن ورود دائمی وارد کن.'
        :signup?'مشخصاتت را وارد کن تا حساب هویت ساخته شود.':'با شماره تلفن و رمز عبور وارد حساب هویت شو.';
      username.wrap.style.display=needsProfile?'grid':'none';
      displayName.wrap.style.display=needsProfile?'grid':'none';
      username.input.required=needsProfile;displayName.input.required=false;
      submit.textContent=link?'اتصال و ادامه':signup?'ساخت حساب':'ورود';
      switcher.textContent=link?'ورود به حساب دیگر':signup?'قبلاً حساب ساخته‌ام؛ ورود':'حساب جدید می‌خواهم';
      password.input.autocomplete=signup||link?'new-password':'current-password';
      note.textContent=link
        ?'این فرایند حساب فعلی و گفتگوهای آن را نگه می‌دارد. پیامک ارسال نمی‌شود و شماره در این نسخه تأییدشده محسوب نمی‌شود.'
        :'شماره تلفن شناسه ورود است؛ در این نسخه کد تأیید پیامکی ارسال نمی‌شود.';
      status.textContent='';
    };
    switcher.addEventListener('click',()=>{
      mode=mode==='login'?'signup':'login';
      renderMode();
    });
    form.addEventListener('submit',async(event)=>{
      event.preventDefault();
      if(submit.disabled)return;
      submit.disabled=true;submit.style.opacity='.65';status.textContent='در حال برقراری ارتباط امن با هویت…';
      try{
        const normalizedPhone=normalizeLoginPhone(phone.input.value);
        if(password.input.value.length<10||password.input.value.length>128) throw new Error('رمز عبور باید حداقل ۱۰ و حداکثر ۱۲۸ نویسه باشد.');
        if(mode==='link'){
          const handle=username.input.value.trim().replace(/^@/,'').toLowerCase();
          if(!/^[a-z0-9_]{3,20}$/.test(handle)) throw new Error('نام کاربری باید ۳ تا ۲۰ نویسه انگلیسی، عدد یا _ باشد.');
          const {data,error}=await hoviyatSupabase.functions.invoke('hoviyat-auth',{
            body:{action:'link_device',phone:normalizedPhone,password:password.input.value,username:handle,displayName:displayName.input.value.trim()}
          });
          if(error) throw error;
          if(!data?.access_token||!data?.refresh_token) throw new Error(data?.message||'نشست حساب قبلی دریافت نشد.');
          const {error:setError}=await hoviyatSupabase.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
          if(setError) throw setError;
        }else if(mode==='signup'){
          const handle=username.input.value.trim().replace(/^@/,'').toLowerCase();
          if(!/^[a-z0-9_]{3,20}$/.test(handle)) throw new Error('نام کاربری باید ۳ تا ۲۰ نویسه انگلیسی، عدد یا _ باشد.');
          const {data,error}=await hoviyatSupabase.functions.invoke('hoviyat-auth',{
            body:{action:'signup',phone:normalizedPhone,password:password.input.value,username:handle,displayName:displayName.input.value.trim()}
          });
          if(error) throw error;
          if(!data?.access_token||!data?.refresh_token) throw new Error(data?.message||'نشست حساب جدید دریافت نشد.');
          const {error:setError}=await hoviyatSupabase.auth.setSession({access_token:data.access_token,refresh_token:data.refresh_token});
          if(setError) throw setError;
        }else{
          const email=await phoneLoginEmail(normalizedPhone);
          const primary=await hoviyatSupabase.auth.signInWithPassword({email,password:password.input.value});
          if(primary.error) {
            const legacyEmail=await legacyPhoneLoginEmail(normalizedPhone);
            const legacy=await hoviyatSupabase.auth.signInWithPassword({email:legacyEmail,password:password.input.value});
            if(legacy.error) throw new Error('ورود انجام نشد؛ شماره و رمز عبور را بررسی کن.');
          }
        }
        root.remove();resolve();
      }catch(error){
        console.error('[HOVIYAT_PHONE_AUTH_FAILED]',error);
        let message=error instanceof Error?error.message:'ورود یا ثبت‌نام انجام نشد. دوباره تلاش کن.';
        let responsePayload:any;
        const context=(error as any)?.context;
        if(context&&typeof context.clone==='function') {
          try { responsePayload=await context.clone().json(); } catch {}
        }
        const code=String(responsePayload?.error||responsePayload?.code||'');
        const serverMessage=typeof responsePayload?.message==='string'?responsePayload.message:'';
        const wasLinkMode=mode==='link';
        if((mode==='signup'||wasLinkMode)&&Number(context?.status||0)===409) {
          // A deterministic phone alias can already exist after a previous signup
          // attempt. The Edge Function returns a generic conflict; safely try the
          // same credentials against Supabase Auth so a legitimate retry can finish.
          try {
            const retryPhone=normalizeLoginPhone(phone.input.value);
            const retryEmail=await phoneLoginEmail(retryPhone);
            const {error:retryLoginError}=await hoviyatSupabase.auth.signInWithPassword({
              email:retryEmail,
              password:password.input.value
            });
            if(!retryLoginError) {
              root.remove();
              resolve();
              return;
            }
          } catch(retryError) {
            console.warn('[HOVIYAT_DUPLICATE_SIGNUP_LOGIN_RETRY_FAILED]',retryError);
          }
          mode='login';
          renderMode();
          message=wasLinkMode
            ?'اتصال حساب کامل نشد. حساب قبلی حذف نشده؛ شماره را بررسی کن یا بعداً دوباره تلاش کن.'
            :'این شماره قبلاً حساب هویت دارد. رمز عبور واردشده برای ورود تأیید نشد؛ حالت ورود فعال شد. شماره و رمز صحیح حساب قبلی را وارد کن.';
        } else if(serverMessage) {
          message=serverMessage;
        } else if(code==='SIGNUP_RATE_LIMITED') {
          message='تعداد تلاش‌های ثبت‌نام زیاد شده؛ کمی بعد دوباره امتحان کن.';
        } else if(code==='AUTH_SERVICE_CONFIGURATION_MISSING'||code==='RATE_LIMIT_SERVICE_UNAVAILABLE'||code==='SIGNUP_RATE_CHECK_UNAVAILABLE') {
          message='سرویس ثبت‌نام موقتاً در دسترس نیست. کمی بعد دوباره تلاش کن.';
        } else if(context?.status) {
          message='درخواست ورود/ثبت‌نام با خطای سرور ('+context.status+') رد شد. جزئیات فنی در گزارش ثبت شده است.';
        }
        status.textContent=message;
      }finally{
        submit.disabled=false;submit.style.opacity='1';
      }
    });
    form.append(phone.wrap,username.wrap,displayName.wrap,password.wrap,status,submit,switcher,note);
    card.append(logo,heading,intro,form);root.append(card);document.body.append(root);
    hoviyatMarkBootStage('phone-auth-screen-mounted');
    renderMode();
  });
}

async function hasPhoneLoginIdentifier():Promise<boolean> {
  const {data,error}=await hoviyatSupabase.rpc('get_my_phone_login_identifier');
  if(error) throw error;
  const rows=Array.isArray(data)?data:[];
  return rows.some((row:any)=>typeof row?.phone==='string'&&row.phone.trim().length>0);
}

async function ensureHoviyatPhoneIdentity():Promise<void> {
  const {data:existing,error:sessionError}=await hoviyatSupabase.auth.getSession();
  if(sessionError) throw sessionError;

  // Upgrade a legacy device-only account in place. The Edge Function verifies
  // the existing bearer token and changes its login identifier without replacing
  // the user's UUID, chats, messages, profile or memberships.
  if(existing.session?.user) {
    const {data:authData,error:authError}=await hoviyatSupabase.auth.getUser();
    if(authError) throw authError;
    const user=authData.user;
    const email=String(user?.email||'').toLowerCase();
    const isLegacyDevice=Boolean(user)
      && user?.app_metadata?.hoviyat_identity_mode==='device'
      && /^device-[0-9a-f-]{36}@device\.hoviyat\.invalid$/i.test(email);
    if(isLegacyDevice) {
      await showHoviyatPhoneAuthScreen('link');
    } else if(await hasPhoneLoginIdentifier()) {
      return;
    } else {
      await showHoviyatPhoneAuthScreen('signup');
    }
  } else {
    await showHoviyatPhoneAuthScreen('login');
  }
  const {data,error}=await hoviyatSupabase.auth.getSession();
  if(error) throw error;
  if(!data.session?.user) throw new Error('HOVIYAT_AUTH_SESSION_MISSING');
  if(!await hasPhoneLoginIdentifier()) {
    throw new Error('HOVIYAT_PHONE_LOGIN_IDENTIFIER_MISSING');
  }
}

function showHoviyatBootstrapError(error:unknown):void {
  console.error('[HOVIYAT] Startup bootstrap failed:',error);
  if(typeof document==='undefined'||!document.body) return;
  document.getElementById('hoviyat-bootstrap-error')?.remove();

  const panel=document.createElement('section');
  panel.id='hoviyat-bootstrap-error';
  panel.setAttribute('role','alert');
  panel.style.cssText='position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;background:#171827;color:#fff;font-family:system-ui,sans-serif;text-align:center;box-sizing:border-box';

  const card=document.createElement('div');
  card.style.cssText='width:min(100%,420px);padding:26px 22px;border-radius:20px;background:#fff;color:#202124;box-shadow:0 12px 40px #0003';

  const title=document.createElement('h2');
  title.textContent='راه‌اندازی هویت کامل نشد';
  title.style.cssText='margin:0 0 12px;font-size:20px';

  const detail=document.createElement('p');
  detail.textContent=error instanceof Error?error.message:String(error);
  detail.style.cssText='margin:0 0 20px;direction:rtl;overflow-wrap:anywhere;font-size:14px;line-height:1.8';

  const retry=document.createElement('button');
  retry.type='button';
  retry.textContent='تلاش دوباره';
  retry.style.cssText='border:0;border-radius:12px;padding:12px 24px;background:#f47721;color:#fff;font-size:15px;font-weight:600';
  retry.addEventListener('click',()=>window.location.reload());

  card.append(title,detail,retry);
  panel.append(card);
  document.body.append(panel);
}

function hoviyatMarkBootStage(stage:string):void {
  (window as any).__hoviyatBootStage=stage;
  console.info('[HOVIYAT_BOOT]',stage);
  window.dispatchEvent(new CustomEvent('hoviyat:boot-stage',{detail:stage}));
}

async function hoviyatWithTimeout<T>(operation:Promise<T>,stage:string,timeoutMs:number):Promise<T> {
  let timer:number|undefined;
  try {
    return await Promise.race([
      operation,
      new Promise<T>((_,reject)=>{
        timer=window.setTimeout(()=>reject(new Error('HOVIYAT_STARTUP_TIMEOUT:'+stage+':'+timeoutMs+'ms')),timeoutMs);
      })
    ]);
  } finally {
    if(timer!==undefined) window.clearTimeout(timer);
  }
}

export async function ensureHoviyatAuthenticated():Promise<boolean> {
  document.title='هویت';
  try {
    hoviyatMarkBootStage('auth-session-check');
    await hoviyatWithTimeout(ensureHoviyatPhoneIdentity(),'phone-auth',180000);
    hoviyatMarkBootStage('auth-session-ready');
    // Session inventory and audit logging must never strand a valid signed-in
    // user on an empty page. They remain active and are retried by the heartbeat.
    try {
      await hoviyatWithTimeout(syncHoviyatDeviceSession(),'device-session-sync',12000);
      hoviyatMarkBootStage('device-session-ready');
    } catch(error) {
      console.warn('[HOVIYAT] device session registration degraded; UI mount continues:',error);
      hoviyatMarkBootStage('device-session-degraded');
    }
    try {
      await hoviyatWithTimeout(recordHoviyatLoginEvent(),'login-event',12000);
      hoviyatMarkBootStage('login-event-ready');
    } catch(error) {
      console.warn('[HOVIYAT] login audit event unavailable; UI mount continues:',error);
      hoviyatMarkBootStage('login-event-degraded');
    }
    try {
      const {initializeDeviceSecurity}=await import('./deviceSecurity');
      const securityState=await hoviyatWithTimeout(initializeDeviceSecurity(),'device-security',7000);
      if(securityState.warning) console.warn('[HOVIYAT] screenshot shield initialized fail-closed:',securityState.warning);
      hoviyatMarkBootStage('device-security-ready');
    } catch(error) {
      // A security-plugin initialization issue is visible in diagnostics, but
      // does not invalidate the authenticated session or block the chat UI.
      console.error('[HOVIYAT] device security initialization failed:',error);
      hoviyatMarkBootStage('device-security-degraded');
    }
    hoviyatMarkBootStage('auth-ready');
    startHoviyatSessionHeartbeat();
    return true;
  } catch(error) {
    hoviyatMarkBootStage('auth-bootstrap-failed');
    showHoviyatBootstrapError(error);
    return false;
  }
}
