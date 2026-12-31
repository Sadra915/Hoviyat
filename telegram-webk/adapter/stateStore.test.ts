import {beforeEach,describe,expect,it,vi} from 'vitest';

const fixtures=vi.hoisted(()=>{
  const state={
    userId:'hoviyat-state-test-user-1',
    rows:[] as any[],
    settings:{
      theme:'system',
      themes:[
        {name:'night',settings:[{
          base_theme:{_:'baseThemeNight'},
          accent_color:0x8774E1,
          message_colors:[0x8774E1]
        }]},
        {name:'day',settings:[{
          base_theme:{_:'baseThemeDay'},
          accent_color:0x2D7ED5,
          message_colors:[0x2D7ED5]
        }]}
      ]
    }
  };
  return {
    state,
    getUser:vi.fn(async()=>({data:{user:{id:state.userId}},error:null})),
    from:vi.fn((_table:string)=>({
      select:(_columns:string)=>({
        eq:async(_column:string,_value:string):Promise<{data:any[];error:null}>=>({data:state.rows,error:null})
      })
    }))
  };
});

vi.mock('@config/state',()=>({
  STATE_INIT:{authState:{_:'authStateSignedOut'}},
  COMMON_STATE_INIT:{settings:fixtures.state.settings}
}));
vi.mock('@stores/appState',()=>({setAppStateSilent:vi.fn()}));
vi.mock('@stores/appSettings',()=>({setAppSettingsSilent:vi.fn()}));
vi.mock('./supabaseClient',()=>({
  hoviyatSupabase:{
    auth:{getUser:fixtures.getUser},
    from:(table:string)=>fixtures.from(table)
  }
}));

import {loadHoviyatState,readHoviyatSettings,seedHoviyatState} from './stateStore';

describe('HOVIYAT default theme branding',()=>{
  beforeEach(()=>{
    fixtures.state.userId='hoviyat-state-test-user-'+Math.random().toString(36).slice(2);
    fixtures.state.rows=[];
    fixtures.getUser.mockClear();
    fixtures.from.mockClear();
  });

  it('uses orange for untouched upstream day/night accents in a fresh state',()=>{
    seedHoviyatState(42);
    const settings=readHoviyatSettings() as any;
    for(const theme of settings.themes) {
      for(const variant of theme.settings) {
        expect(variant.accent_color).toBe(0xf47721);
        expect(variant.message_colors).toEqual([0xf47721]);
      }
    }
  });

  it('rebrands stored upstream defaults but preserves a user-customized accent',async()=>{
    const saved=structuredClone(fixtures.state.settings);
    saved.themes[1].settings[0].accent_color=0x12AB34;
    saved.themes[1].settings[0].message_colors=[0x12AB34];
    fixtures.state.rows=[{state_key:'settings',value:saved}];

    await loadHoviyatState(42);

    const settings=readHoviyatSettings() as any;
    expect(settings.themes[0].settings[0].accent_color).toBe(0xf47721);
    expect(settings.themes[0].settings[0].message_colors).toEqual([0xf47721]);
    expect(settings.themes[1].settings[0].accent_color).toBe(0x12AB34);
    expect(settings.themes[1].settings[0].message_colors).toEqual([0x12AB34]);
  });
});
