import {describe,expect,it,vi} from 'vitest';
import {HoviyatChatsManager} from './chatsManager';

const GROUP_UUID='00000000-0000-4000-8000-000000000101';
const CHANNEL_UUID='00000000-0000-4000-8000-000000000202';

function makeBackend() {
  const rpc=vi.fn(async(name:string,args:any)=>({data:{ok:true,name,args},error:null}));
  const insertedChannels:any[]=[];
  const channelQuery:any={
    insert:vi.fn((row:any)=>{insertedChannels.push(row);return channelQuery;}),
    select:vi.fn(()=>channelQuery),
    single:vi.fn(async()=>({data:{id:CHANNEL_UUID},error:null}))
  };
  const supabase:any={
    rpc,
    auth:{getUser:vi.fn(async()=>({data:{user:{id:'00000000-0000-4000-8000-000000000001'}},error:null}))},
    from:vi.fn((table:string)=>{
      if(table!=='channels') throw new Error('Unexpected table '+table);
      return channelQuery;
    })
  };
  const chats:Record<number,any>={
    [-101]:{_:'channel',id:101,username:'public_channel',pFlags:{broadcast:true}},
    [-202]:{_:'chat',id:202,title:'Discussion group',pFlags:{}}
  };
  const dialogs:any={
    getConversationInfo:vi.fn((peerId:number)=>{
      if(peerId===-101) return {kind:'channel',entityUuid:CHANNEL_UUID};
      if(peerId===-202) return {kind:'group',entityUuid:GROUP_UUID};
      return undefined;
    }),
    refreshFromSupabase:vi.fn(async()=>undefined),
    getChat:vi.fn((peerId:number)=>chats[peerId]),
    getAllDialogs:vi.fn(()=>[
      {_:'dialog',peerId:-202},
      {_:'dialog',peerId:-101},
      {_:'dialog',peerId:-303}
    ]),
    isDialogMember:vi.fn((peerId:number)=>peerId===-202||peerId===-101),
    hasRights:vi.fn(()=>true),
    isChannel:vi.fn((peerId:number)=>peerId===-101),
    isBroadcast:vi.fn((peerId:number)=>peerId===-101),
    isForum:vi.fn(()=>false),
    isMegagroup:vi.fn(()=>false),
    isInChat:vi.fn(()=>true),
  };
  return {supabase,rpc,dialogs,insertedChannels,channelQuery};
}

describe('HOVIYAT native group/channel management adapter',()=>{
  it('creates a HOVIYAT group through the authorized create_group RPC and resolves its native peer id',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    rpc.mockImplementation(async(name:string,args:any):Promise<any>=>{
      if(name==='create_group') return {data:{id:GROUP_UUID},error:null};
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:GROUP_UUID,peer_id:202}],error:null};
      return {data:{ok:true,name,args},error:null};
    });
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await expect(manager.createChat('New HOVIYAT group')).resolves.toEqual({
      chatId:202,missingInvitees:[]
    });
    expect(rpc).toHaveBeenCalledWith('create_group',{
      p_name:'New HOVIYAT group',p_member_ids:[]
    });
    expect(dialogs.refreshFromSupabase).toHaveBeenCalledTimes(1);
  });

  it('creates a broadcast HOVIYAT channel using the owner-scoped channels insert and resolves its peer id',async()=>{
    const {supabase,rpc,dialogs,insertedChannels,channelQuery}=makeBackend();
    rpc.mockImplementation(async(name:string,args:any):Promise<any>=>{
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:CHANNEL_UUID,peer_id:101}],error:null};
      return {data:{ok:true,name,args},error:null};
    });
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await expect(manager.createChannel({
      title:'HOVIYAT News',about:'Official updates',broadcast:true,is_public:true,username:'hoviyat_news'
    })).resolves.toBe(101);
    expect(supabase.auth.getUser).toHaveBeenCalledTimes(1);
    expect(insertedChannels).toEqual([{
      name:'HOVIYAT News',description:'Official updates',
      owner_id:'00000000-0000-4000-8000-000000000001',
      admins:['00000000-0000-4000-8000-000000000001'],
      subscribers:['00000000-0000-4000-8000-000000000001'],
      is_public:true,username:'hoviyat_news'
    }]);
    expect(channelQuery.select).toHaveBeenCalledWith('id');
    expect(dialogs.refreshFromSupabase).toHaveBeenCalledTimes(1);
  });

  it('persists group and channel settings through the authorization RPC and refreshes the native dialogs',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await manager.editTitle(-101,'HOVIYAT Channel');
    await manager.toggleSlowMode(-202,30);

    expect(rpc).toHaveBeenNthCalledWith(1,'hoviyat_update_chat_settings',{
      p_chat_type:'channel',p_chat_id:CHANNEL_UUID,p_settings:{title:'HOVIYAT Channel'}
    });
    expect(rpc).toHaveBeenNthCalledWith(2,'hoviyat_update_chat_settings',{
      p_chat_type:'group',p_chat_id:GROUP_UUID,p_settings:{slow_mode_seconds:30}
    });
    expect(dialogs.refreshFromSupabase).toHaveBeenCalledTimes(2);
  });

  it('returns the actual user objects added by group/channel member invitation',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const targetUuid='00000000-0000-4000-8000-000000000303';
    const users:any={
      getHoviyatUserUuid:vi.fn(async()=>targetUuid),
      getApiUsers:vi.fn(async(ids:number[])=>ids.map(id=>({id,first_name:'Added'})))
    };
    (rpc as any).mockImplementation(async(name:string,args:any):Promise<any>=>{
      if(name==='hoviyat_add_chat_members') return {data:{ok:true,added_user_ids:[targetUuid],added_count:1},error:null};
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:targetUuid,peer_id:303}],error:null};
      return {data:{ok:true,name,args},error:null};
    });
    const manager=new HoviyatChatsManager(supabase,dialogs,users);
    const added=await manager.inviteToChannel(-101,[55]);
    expect(rpc).toHaveBeenCalledWith('hoviyat_add_chat_members',{
      p_chat_type:'channel',p_chat_id:CHANNEL_UUID,p_user_ids:[targetUuid]
    });
    expect(rpc).toHaveBeenCalledWith('resolve_hoviyat_peer_ids',{
      p_entity_type:'user',p_entity_ids:[targetUuid]
    });
    expect(users.getApiUsers).toHaveBeenCalledWith([303]);
    expect(added).toEqual([{id:303,first_name:'Added'}]);
  });

  it('sets and unlinks the existing channel-to-discussion-group relationship',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await manager.setDiscussionGroup(-101,-202);
    await manager.setDiscussionGroup(-202,undefined);

    expect(rpc).toHaveBeenNthCalledWith(1,'hoviyat_set_discussion_group',{
      p_chat_type:'channel',p_chat_id:CHANNEL_UUID,p_linked_id:GROUP_UUID
    });
    expect(rpc).toHaveBeenNthCalledWith(2,'hoviyat_set_discussion_group',{
      p_chat_type:'group',p_chat_id:GROUP_UUID,p_linked_id:null
    });
    expect(dialogs.refreshFromSupabase).toHaveBeenCalledTimes(2);
  });

  it('persists the Do Not Restrict Boosters threshold using the dedicated server RPC',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await manager.setBoostsToUnblockRestrictions(-101,12);

    expect(rpc).toHaveBeenCalledWith('hoviyat_set_chat_boost_restriction_threshold',{
      p_chat_type:'channel',p_chat_id:CHANNEL_UUID,p_boosts:12
    });
    expect(dialogs.refreshFromSupabase).toHaveBeenCalledTimes(1);
  });

  it('lists only existing member discussion groups with change-info rights',()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    const groups=manager.getGroupsForDiscussion();

    expect(groups.map((chat:any)=>chat.title)).toEqual(['Discussion group']);
    expect(dialogs.hasRights).toHaveBeenCalledWith(202,'change_info');
  });

  it('resolves public channel state from its persisted username',()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    expect(manager.isPublic(-101)).toBe(true);
    expect(manager.isPublic(-202)).toBe(false);
  });

  it('lifts default send restrictions only when the current user has enough active boosts',()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    const chat=dialogs.getChat(-202);
    chat.boosts_unrestrict=3;
    chat.boosts_applied=2;
    chat.hoviyat_restricted_actions=[];
    expect(manager.canBoostsLiftRestriction(-202,'send_messages')).toBe(true);
    expect(manager.isRestrictionLiftedByBoosts(-202,'send_messages')).toBe(false);
    chat.boosts_applied=3;
    expect(manager.isRestrictionLiftedByBoosts(-202,'send_messages')).toBe(true);
    chat.hoviyat_restricted_actions=['send_messages'];
    expect(manager.canBoostsLiftRestriction(-202,'send_messages')).toBe(false);
  });

  it('creates a Forum group only after creating the group and enabling its Topics infrastructure',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    rpc.mockImplementation(async(name:string,args:any):Promise<any>=>{
      if(name==='create_group') return {data:{id:GROUP_UUID},error:null};
      if(name==='resolve_hoviyat_peer_ids') return {data:[{entity_uuid:GROUP_UUID,peer_id:202}],error:null};
      if(name==='hoviyat_enable_forum') return {data:true,error:null};
      return {data:{ok:true,name,args},error:null};
    });
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await expect(manager.createChannel({
      title:'HOVIYAT Forum',megagroup:true,broadcast:false,forum:true
    })).resolves.toBe(202);
    expect(rpc).toHaveBeenCalledWith('create_group',{
      p_name:'HOVIYAT Forum',p_member_ids:[]
    });
    expect(rpc).toHaveBeenCalledWith('hoviyat_enable_forum',{
      p_group_id:GROUP_UUID,p_enabled:true
    });
  });

  it('enables Forum Topics and persists the view-as-messages preference',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    dialogs.isForum.mockReturnValue(true);
    rpc.mockImplementation(async(name:string,args:any):Promise<any>=>{
      if(name==='hoviyat_enable_forum') return {data:true,error:null};
      return {data:{ok:true,name,args},error:null};
    });
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await manager.toggleForum(-202,true);
    await manager.toggleViewForumAsMessages(-202,true);
    expect(rpc).toHaveBeenCalledWith('hoviyat_enable_forum',{
      p_group_id:GROUP_UUID,p_enabled:true
    });
    expect(rpc).toHaveBeenCalledWith('hoviyat_update_chat_settings',{
      p_chat_type:'group',p_chat_id:GROUP_UUID,
      p_settings:{view_forum_as_messages:true}
    });
  });

  it('does not silently accept unsupported guard-bot automation',async()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    await expect(manager.toggleJoinRequest(-101,true,{guardBotId:42})).rejects.toThrow('HOVIYAT_GUARD_BOT_AUTOMATION_NOT_AVAILABLE');
  });
  it('checks group/channel usernames through the native availability RPC',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);

    await expect(manager.checkUsername(-101,' @New_Channel ')).resolves.toBe(true);
    expect(rpc).toHaveBeenCalledWith('hoviyat_check_chat_username',{
      p_chat_type:'channel',p_chat_id:CHANNEL_UUID,p_username:'new_channel'
    });
  });

  it('resolves an already-loaded channel without making a Telegram API request',async()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    await expect(manager.resolveChannel(-101)).resolves.toBe(dialogs.getChat(-101));
  });

  it('returns the persisted paid-message Stars amount for a channel',()=>{
    const {supabase,dialogs}=makeBackend();
    dialogs.getChat(-101).paid_messages_stars=24;
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    expect(manager.getStarsAmount(-101)).toBe(24);
  });

  it('treats native HOVIYAT groups as already migrated and rejects channel conversion',async()=>{
    const {supabase,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    await expect(manager.migrateChat(-202)).resolves.toBe(202);
    await expect(manager.migrateChat(-101)).rejects.toThrow('HOVIYAT_EXPECTED_GROUP');
  });

  it('loads group administration logs through the RLS-enforced HOVIYAT RPC',async()=>{
    const {supabase,rpc,dialogs}=makeBackend();
    const manager=new HoviyatChatsManager(supabase,dialogs,{} as any);
    await expect(manager.getAdminLogs({chatId:-202,limit:50})).resolves.toEqual({items:[]});
    expect(rpc).toHaveBeenCalledWith('hoviyat_get_chat_admin_logs',{
      p_chat_type:'group',p_chat_id:GROUP_UUID,p_offset_id:null,p_limit:50,
      p_search:'',p_flags:{},p_admin_ids:null
    });
  });

});
