import {describe, expect, it, vi} from 'vitest';
import type {SupabaseClient} from '@supabase/supabase-js';
import {HoviyatUsersManager} from '../hoviyat/usersManager';
import {SERVICE_PEER_ID} from '@appManagers/constants';
const recentStateMock=vi.hoisted(()=>{
  const state:any={recentSearch:[],recentlyClosedChats:[]};
  const dispatch=vi.fn(async(method:string,args:any[])=>{
    if(method==='pushToState') state[String(args[0])]=args[1];
  });
  return {state,dispatch,read:()=>state};
});
vi.mock('../hoviyat/stateStore',()=>({
  dispatchHoviyatStateManager:recentStateMock.dispatch,
  readHoviyatState:recentStateMock.read
}));



const SELF_UUID = '00000000-0000-4000-8000-000000000001';
const OTHER_UUID = '00000000-0000-4000-8000-000000000002';

function makeClient(presenceFailure = false) {
  let selfUsername='self_test';
  const rpc = vi.fn(async (name: string, args: any): Promise<any> => {
    if(name === 'search_profile_by_username') {
      return {data:[{
        id:OTHER_UUID, username:'sadra_test', display_name:'Sadra Test',
        photo_url:null, bio:'', verified:false, online:true
      }], error:null};
    }
    if(name === 'resolve_hoviyat_peer_ids') {
      return {data:(args.p_entity_ids as string[]).map((id:string)=>({
        entity_uuid:id, peer_id:id === SELF_UUID ? 17 : 42
      })), error:null};
    }
    if(name === 'set_my_hoviyat_online_status') return presenceFailure ? {data:null,error:{message:'presence unavailable'}} : {data:[{online:args.p_online,last_seen_at:new Date().toISOString()}],error:null};
    if(name === 'get_hoviyat_peer_users') {
      return {data:(args.p_peer_ids as number[]).filter((id:number)=>id===17||id===42).map((id:number)=>({
        peer_id:id,
        entity_uuid:id === 17 ? SELF_UUID : OTHER_UUID,
        username:id === 17 ? selfUsername : 'sadra_test',
        display_name:id === 17 ? 'Self Test' : 'Sadra Test',
        photo_url:null as string|null,
        bio:'',
        verified:id === 42,
        online:id === 42,
        last_seen_at:id === 42 ? new Date().toISOString() : null,
        is_contact:id === 42,
        is_self:id === 17
      } as any)), error:null};
    }
    return {data:null,error:{message:'Unexpected RPC: '+name}};
  });

  const from = vi.fn((table:string) => {
    const chain:any = {
      select:vi.fn(() => chain),
      eq:vi.fn(async () => table === 'hoviyat_contacts'
        ? {data:[{contact_id:OTHER_UUID}],error:null}
        : {data:[],error:null})
    };
    return chain;
  });

  const client:any = {
    auth:{getUser:vi.fn(async () => ({data:{user:{id:SELF_UUID}},error:null}))},
    rpc,
    from
  };
  return {client:client as SupabaseClient, rpc, from, setSelfUsername:(value:string)=>{selfUsername=value;}};
}

describe('HOVIYAT Supabase user-manager bridge', () => {
  it('persists recent search and recently closed peer ids in the account-scoped HOVIYAT state',async()=>{
    recentStateMock.state.recentSearch=[42,17];
    recentStateMock.state.recentlyClosedChats=[];
    recentStateMock.dispatch.mockClear();
    const {client}=makeClient();
    const manager=new HoviyatUsersManager(client);

    await manager.pushRecentSearch(42);
    expect(recentStateMock.state.recentSearch).toEqual([42,17]);

    await manager.pushRecentSearch({_: 'peerChannel',channel_id:9});
    expect(recentStateMock.state.recentSearch).toEqual([-9,42,17]);

    await manager.removeRecentSearch(42);
    expect(recentStateMock.state.recentSearch).toEqual([-9,17]);

    await manager.pushRecentlyClosedChat({_: 'peerChat',chat_id:12});
    expect(recentStateMock.state.recentlyClosedChats).toEqual([-12]);

    await manager.clearRecentSearch();
    expect(recentStateMock.state.recentSearch).toEqual([]);
    expect(recentStateMock.dispatch).toHaveBeenLastCalledWith('pushToState',['recentSearch',[]]);
  });

  it('provides a native HOVIYAT support peer for the system dialog without a remote profile row',async()=>{
    const {client,rpc}=makeClient();
    const manager=new HoviyatUsersManager(client);

    const direct=await manager.getUser(SERVICE_PEER_ID);
    const listed=await manager.getApiUsers([SERVICE_PEER_ID]);

    expect(direct).toMatchObject({
      _: 'user',
      id: SERVICE_PEER_ID,
      first_name: 'هویت',
      username: 'HOVIYAT',
      pFlags: {verified:true,support:true}
    });
    expect(listed).toHaveLength(1);
    expect(listed[0]).toBe(direct);
    expect(rpc).not.toHaveBeenCalledWith('get_hoviyat_peer_users',expect.objectContaining({
      p_peer_ids:[SERVICE_PEER_ID]
    }));
  });

  it('splits the stored display name into editable first-name and last-name fields',async()=>{
    const {client}=makeClient();
    const manager=new HoviyatUsersManager(client);
    const self=await manager.getSelf();
    expect(self.first_name).toBe('Self');
    expect(self.last_name).toBe('Test');
  });

  it('caps recent peer lists at twenty unique entries',async()=>{
    recentStateMock.state.recentSearch=Array.from({length:20},(_,index)=>index+1);
    const {client}=makeClient();
    const manager=new HoviyatUsersManager(client);
    await manager.pushRecentSearch(999);
    expect(recentStateMock.state.recentSearch).toHaveLength(20);
    expect(recentStateMock.state.recentSearch[0]).toBe(999);
    expect(recentStateMock.state.recentSearch).not.toContain(20);
  });

  it('checks usernames through the privacy-safe exact lookup and rejects reserved handles',async()=>{
    const {client,rpc}=makeClient();
    const base=rpc.getMockImplementation();
    rpc.mockImplementation(async(name:string,args:any)=>{
      if(name==='search_profile_by_username') return {data:[],error:null};
      return base ? await base(name,args) : {data:null,error:{message:'Unexpected RPC '+name}};
    });
    const manager=new HoviyatUsersManager(client);
    expect(await manager.checkUsername('@New_Name')).toBe(true);
    expect(await manager.checkUsername('admin')).toBe(false);
    expect(await manager.checkUsername('ab')).toBe(false);
    expect(rpc).toHaveBeenCalledWith('search_profile_by_username',{p_username:'new_name'});
  });

  it('updates only the current profile username and refreshes the local peer model',async()=>{
    const {client,rpc,setSelfUsername}=makeClient();
    const base=rpc.getMockImplementation();
    rpc.mockImplementation(async(name:string,args:any)=>{
      if(name==='search_profile_by_username') return {data:[],error:null};
      return base ? await base(name,args) : {data:null,error:{message:'Unexpected RPC '+name}};
    });
    const profileQuery:any={
      update:vi.fn((payload:any)=>{setSelfUsername(payload.username||'');return profileQuery;}),
      eq:vi.fn(()=>profileQuery),
      select:vi.fn(()=>profileQuery),
      maybeSingle:vi.fn(async()=>({data:{id:SELF_UUID,username:'new_name'},error:null}))
    };
    (client as any).from=vi.fn((table:string)=>{
      if(table!=='profiles') throw new Error('Unexpected table '+table);
      return profileQuery;
    });
    const manager=new HoviyatUsersManager(client);
    await manager.updateUsername('New_Name');

    expect(profileQuery.update).toHaveBeenCalledWith({username:'new_name'});
    expect(profileQuery.eq).toHaveBeenCalledWith('id',SELF_UUID);
    expect((await manager.getSelf()).username).toBe('new_name');
  });

  it('searches contacts locally and only resolves an explicit public @username remotely',async()=>{
    const {client,rpc}=makeClient();
    const base=rpc.getMockImplementation();
    rpc.mockImplementation(async(name:string,args:any)=>{
      if(name==='search_profile_by_username') return {data:[{
        id:OTHER_UUID,username:'sadra_test',display_name:'Sadra Test',
        photo_url:null,bio:'',verified:false,online:false
      }],error:null};
      return base ? await base(name,args) : {data:null,error:{message:'Unexpected RPC '+name}};
    });
    const contactQuery:any={
      select:vi.fn(()=>contactQuery),
      eq:vi.fn(async()=>({data:[],error:null}))
    };
    (client as any).from=vi.fn((table:string)=>{
      if(table!=='hoviyat_contacts') throw new Error('Unexpected table '+table);
      return contactQuery;
    });
    const manager=new HoviyatUsersManager(client);
    await expect(manager.searchContacts('@sadra_test',10)).resolves.toEqual({
      my_results:[],results:[42]
    });
    await expect(manager.searchContacts('sadra_test',10)).resolves.toEqual({
      my_results:[],results:[]
    });
  });

  it('resolves the signed-in Supabase UUID to a stable Web K peer id', async () => {
    const {client} = makeClient();
    const manager = new HoviyatUsersManager(client);
    const self = await manager.getSelf();

    expect(self.id).toBe(17);
    expect(self.pFlags.self).toBe(true);
    expect(self._).toBe('user');
  });

  it('updates only the signed-in user presence through the HOVIYAT RPC', async () => {
    const {client,rpc}=makeClient();
    const manager=new HoviyatUsersManager(client);
    await manager.updateMyOnlineStatus(false);
    expect(rpc).toHaveBeenCalledWith('set_my_hoviyat_online_status',{p_online:true});
    expect((await manager.getUser(17))?.status?._).toBe('userStatusOnline');

    await manager.updateMyOnlineStatus(true);
    expect(rpc).toHaveBeenLastCalledWith('set_my_hoviyat_online_status',{p_online:false});
    expect((await manager.getUser(17))?.status?._).toBe('userStatusOffline');
  });

  it('does not block the messenger when optional presence persistence is unavailable', async () => {
    const {client}=makeClient(true);
    const manager=new HoviyatUsersManager(client);
    await expect(manager.updateMyOnlineStatus(false)).resolves.toBeUndefined();
    expect((await manager.getUser(17))?.status?._).not.toBe('userStatusOnline');
  });

  it('resolves an exact username through the server-authorized HOVIYAT RPCs', async () => {
    const {client, rpc} = makeClient();
    const manager = new HoviyatUsersManager(client);
    const user = await manager.resolveUserByUsername('@SADRA_TEST');

    expect(user?.id).toBe(42);
    expect(user?.username).toBe('sadra_test');
    expect(rpc).toHaveBeenCalledWith('search_profile_by_username',{p_username:'sadra_test'});
    expect(rpc).toHaveBeenCalledWith('resolve_hoviyat_peer_ids',{
      p_entity_type:'user',p_entity_ids:[OTHER_UUID]
    });
  });

  it('loads peer models in batches and does not fabricate a user for an unknown peer', async () => {
    const {client, rpc} = makeClient();
    const manager = new HoviyatUsersManager(client);
    const users = await manager.getApiUsers([42]);
    expect(users.map(user => user.id)).toEqual([42]);
    expect((await manager.getUser(9999))).toBeUndefined();
    expect(rpc).toHaveBeenCalledWith('get_hoviyat_peer_users',{p_peer_ids:[42]});
  });

  it('returns only the authenticated user’s contact ids from the RLS-backed table', async () => {
    const {client} = makeClient();
    const manager = new HoviyatUsersManager(client);
    const contacts = await manager.getContacts();
    expect(contacts).toEqual([42]);
    expect(await manager.isContact(42)).toBe(true);
  });

  it('keeps Telegram bot semantics disabled for HOVIYAT user identities', async () => {
    const {client} = makeClient();
    const manager = new HoviyatUsersManager(client);
    expect(await manager.isBot(42)).toBe(false);
    expect(await manager.isRegularUser(42)).toBe(true);
  });

  it('loads blocked users from the account-scoped backend and maps stable peer ids', async()=>{
    const rpc=vi.fn(async(name:string,args:any)=>{
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:OTHER_UUID,peer_id:42}],error:null};
      if(name==='get_hoviyat_peer_users') return {data:[{
        peer_id:42,entity_uuid:OTHER_UUID,username:'sadra_test',display_name:'Sadra Test',
        photo_url:null,bio:'',verified:false,online:false,last_seen_at:null,is_contact:false,is_self:false
      }],error:null};
      return {data:null,error:{message:'Unexpected RPC '+name}};
    });
    const query:any={
      select:vi.fn(()=>query),
      eq:vi.fn(()=>query),
      order:vi.fn(()=>query),
      range:vi.fn(async()=>({data:[{blocked_id:OTHER_UUID}],count:1,error:null}))
    };
    const client:any={
      auth:{getUser:vi.fn(async()=>({data:{user:{id:SELF_UUID}},error:null}))},
      rpc,
      from:vi.fn((table:string)=>{
        if(table!=='blocked_users') throw new Error('Unexpected table '+table);
        return query;
      })
    };
    const manager=new HoviyatUsersManager(client as SupabaseClient);
    const result=await manager.getBlocked(0,20,false);
    expect(result).toEqual({count:1,peerIds:[42]});
    expect(query.eq).toHaveBeenCalledWith('blocker_id',SELF_UUID);
    expect(query.eq).toHaveBeenCalledWith('is_blocked',true);
  });

  it('uses the server-authorized block RPC and rejects the service peer', async()=>{
    const events:Array<[string,unknown]>=[];
    const rpc=vi.fn(async(name:string,args:any)=>{
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:SELF_UUID,peer_id:17}],error:null};
      if(name==='get_hoviyat_peer_users') return {data:(args.p_peer_ids as number[]).filter((id:number)=>id===17||id===42).map((id:number)=>({
        peer_id:id,entity_uuid:id===17?SELF_UUID:OTHER_UUID,username:id===17?'self_test':'sadra_test',
        display_name:id===17?'Self Test':'Sadra Test',photo_url:null as string|null,bio:'',verified:false,
        online:false,last_seen_at:null as string|null,is_contact:false,is_self:id===17
      })),error:null};
      if(name==='set_my_user_block') return {data:true,error:null};
      return {data:null,error:{message:'Unexpected RPC '+name}};
    });
    const client:any={
      auth:{getUser:vi.fn(async()=>({data:{user:{id:SELF_UUID}},error:null}))},
      rpc,
      from:vi.fn(()=>{throw new Error('Internal peer identity table must never be queried by the client');})
    };
    const manager=new HoviyatUsersManager(client as SupabaseClient);
    await manager.toggleBlock(42,true);
    expect(rpc).toHaveBeenCalledWith('get_hoviyat_peer_users',{p_peer_ids:[17]});
    expect(rpc).toHaveBeenCalledWith('get_hoviyat_peer_users',{p_peer_ids:[42]});
    expect(rpc).toHaveBeenCalledWith('set_my_user_block',{
      p_target_user:OTHER_UUID,p_blocked:true,p_block_my_stories_from:null
    });
    await expect(manager.toggleBlock(0,true)).rejects.toThrow('HOVIYAT_INVALID_BLOCK_TARGET');
  });
});
