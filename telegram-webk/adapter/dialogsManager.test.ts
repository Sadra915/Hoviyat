import {beforeEach,describe,expect,it,vi} from 'vitest';

const backend=vi.hoisted(()=>({state:{filtersArr:[] as any[],pinnedOrders:{} as Record<string,number[]>,unreadMarks:{} as Record<string,boolean>},dispatchState:vi.fn(async()=>undefined)}));
const dialogEvents=vi.hoisted(()=>({dispatchEvent:vi.fn()}));
vi.mock('./stateStore',()=>({readHoviyatState:()=>backend.state,dispatchHoviyatStateManager:backend.dispatchState}));
vi.mock('@lib/rootScope',()=>({default:{dispatchEvent:dialogEvents.dispatchEvent}}));

import {HoviyatDialogsManager} from './dialogsManager';

describe('HOVIYAT dialog folders and pin order',()=>{
  let manager:HoviyatDialogsManager;
  beforeEach(()=>{
    dialogEvents.dispatchEvent.mockClear();
    backend.dispatchState.mockClear();
    backend.state={
      filtersArr:[{
        _:'dialogFilter',id:2,localId:2,
        title:{_:'textWithEntities',text:'Friends',entities:[]},
        pFlags:{contacts:true},
        includePeerIds:[],excludePeerIds:[],pinnedPeerIds:[-7,42]
      }],
      pinnedOrders:{0:[-9,42]},
      unreadMarks:{}
    };
    manager=new HoviyatDialogsManager({} as any,{isBot:(id:number)=>id===99,isContact:(id:number)=>id===42} as any);
    const internals=manager as any;
    internals.dialogs=new Map([
      [42,{_:'dialog',peerId:42,folder_id:0,unread_count:2,index_0:100}],
      [99,{_:'dialog',peerId:99,folder_id:0,unread_count:0,index_0:300}],
      [-7,{_:'dialog',peerId:-7,folder_id:0,unread_count:1,index_0:200}],
      [-9,{_:'dialog',peerId:-9,folder_id:0,unread_count:0,index_0:400}]
    ]);
    internals.chats=new Map([
      [7,{_:'chat',id:7,pFlags:{}}],
      [9,{_:'channel',id:9,pFlags:{broadcast:true}}]
    ]);
  });

  it('refreshes the mounted Web K dialog list after the asynchronous HOVIYAT first-load completes',async()=>{
    const internals=manager as any;
    internals.loaded=false;
    internals.loading=undefined;
    internals.loadFromSupabase=vi.fn(async()=>{internals.loaded=true;});
    const expectedUpdates=manager.getAllDialogs().map(dialog=>[
      dialog.peerId,{dialog,topics:[] as any[]}
    ]);

    await manager.fillConversations();

    expect(dialogEvents.dispatchEvent).toHaveBeenCalledWith('dialogs_multiupdate',expectedUpdates);
    expect(expectedUpdates.length).toBeGreaterThan(0);
    expect(internals.loaded).toBe(true);
  });

  it('persists and broadcasts an account-scoped manual unread marker',async()=>{
    const dialog=manager.getDialogOnly(42)!;

    await manager.setManualUnreadMark(42,true);

    expect(backend.dispatchState).toHaveBeenCalledWith('setByKey',[
      'unreadMarks',{42:true}
    ]);
    expect(manager.getDialogOnly(42)?.pFlags.unread_mark).toBe(true);
    expect(dialogEvents.dispatchEvent).toHaveBeenCalledWith('dialog_unread',{
      peerId:42,dialog:expect.objectContaining({pFlags:{unread_mark:true}})
    });
    expect(manager.getDialogOnly(42)?.unread_count).toBe(2);
  });

  it('clears only the requested manual unread marker and restores stored flags after reload',async()=>{
    backend.state.unreadMarks={'42':true,'-7':true};
    const internals=manager as any;
    expect(internals.dialogUnreadFlags(42)).toEqual({unread_mark:true});
    await manager.setManualUnreadMark(42,false);
    expect(backend.dispatchState).toHaveBeenCalledWith('setByKey',[
      'unreadMarks',{'-7':true}
    ]);
    expect(manager.getDialogOnly(42)?.pFlags.unread_mark).toBeUndefined();
  });

  it('recognizes Forum capability for groups with the native Forum flag',()=>{
    const internals=manager as any;
    internals.chats.set(202,{_:'chat',id:202,pFlags:{forum:true}});
    expect(manager.isForum(202)).toBe(true);
  });

  it('loads Forum topics through the HOVIYAT RPC and maps native topic identities',async()=>{
    const internals=manager as any;
    const rpc=vi.fn(async()=>({
      data:[
        {topic_uuid:'topic-general',topic_id:1,title:'عمومی',icon_color:0,top_message:8,unread_count:2,date:1700000000,closed:false,hidden:false,pinned:false,is_general:true,unread_mark:false},
        {topic_uuid:'topic-help',topic_id:77,title:'پشتیبانی',icon_color:4,top_message:88,unread_count:0,date:1700000100,closed:false,hidden:false,pinned:true,is_general:false,unread_mark:false}
      ],
      error:null
    }));
    internals.supabase={rpc};
    internals.chats.set(202,{_:'chat',id:202,pFlags:{forum:true}});
    internals.entityUuidByPeerId.set(202,'group-uuid');
    internals.dialogs.set(-202,{_:'dialog',peerId:-202,folder_id:0,unread_count:0,index_0:300});

    const topics=await manager.getForumTopics(-202);

    expect(rpc).toHaveBeenCalledWith('hoviyat_get_forum_topics',{
      p_group_id:'group-uuid',p_limit:500
    });
    expect(topics.map((topic:any)=>topic.id)).toEqual([1,77]);
    expect(manager.getForumTopic(-202,77)).toMatchObject({
      _:'forumTopic',id:77,title:'پشتیبانی',hoviyat_topic_uuid:'topic-help'
    });
    expect(manager.getAnyDialog(-202,77)).toBe(manager.getForumTopic(-202,77));
  });

  it('caches Forum topics, filters hidden topics, and orders pinned topics first',async()=>{
    const internals=manager as any;
    const rpc=vi.fn(async()=>({
      data:[
        {topic_uuid:'general',topic_id:1,title:'عمومی',top_message:8,unread_count:0,date:1700000200,closed:false,hidden:false,pinned:false,is_general:true},
        {topic_uuid:'old',topic_id:44,title:'آرشیو',top_message:44,unread_count:1,date:1700000000,closed:false,hidden:true,pinned:false,is_general:false},
        {topic_uuid:'pinned',topic_id:88,title:'مهم',top_message:99,unread_count:0,date:1700000100,closed:false,hidden:false,pinned:true,is_general:false}
      ],
      error:null
    }));
    internals.supabase={rpc};
    internals.chats.set(202,{_:'chat',id:202,pFlags:{forum:true}});
    internals.entityUuidByPeerId.set(202,'group-uuid');

    await manager.getForumTopics(-202);
    await manager.getForumTopics(-202);

    expect(rpc).toHaveBeenCalledTimes(1);
    expect(manager.getFolderDialogs(-202).map((topic:any)=>topic.id)).toEqual([88,1]);
    expect(manager.getForumTopicsCache(-202).index.search('مهم')).toEqual(new Set([88]));
    expect(manager.isDialogsLoaded(-202)).toBe(true);
  });

  it('treats the current user peer as a first-class Saved Messages conversation',()=>{
    const internals=manager as any;
    internals.currentUid='self-uuid';
    internals.currentSelfPeerId=17;
    internals.entityUuidByPeerId.set(17,'self-uuid');

    expect(manager.getConversationInfo(17)).toEqual({kind:'saved',entityUuid:'self-uuid'});
    expect(manager.isDialogMember(17)).toBe(true);
  });

  it('returns cached dialogs and resolves saved parent dialogs without inventing topic rows',()=>{
    const internals=manager as any;
    const savedDialog={_:'dialog',peerId:17,folder_id:0,unread_count:0,index_0:500};
    internals.currentUid='self-uuid';
    internals.currentSelfPeerId=17;
    internals.entityUuidByPeerId.set(17,'self-uuid');
    internals.dialogs.set(17,savedDialog);

    expect(manager.getAnyDialog(17,123)).toBe(savedDialog);
    expect(manager.getAnyDialog(42,123)).toBeUndefined();
    expect(manager.getCachedDialogs()).toContain(savedDialog);
  });

  it('returns account-scoped pinned orders from filter state and persisted order state',()=>{
    expect(manager.getPinnedOrders()).toEqual({
      0:[-9,42],
      2:[-7,42]
    });
  });

  it('uses the account filter definition instead of showing every dialog in a custom folder',()=>{
    expect(manager.getFolderDialogs(2).map(dialog=>dialog.peerId)).toEqual([-7,42]);
  });

  it('orders pinned dialogs first and preserves the exact pin order',()=>{
    expect(manager.getPinnedOrderForFilter(0)).toEqual([-9,42]);
    expect(manager.getFolderDialogs(0).map(dialog=>dialog.peerId).slice(0,2)).toEqual([-9,42]);
    expect(manager.isDialogPinned(-9,0)).toBe(true);
    expect(manager.isDialogPinned(-7,0)).toBe(false);
    expect(manager.isDialogPinned(-7,2)).toBe(true);
  });

  it('calculates folder unread counts from only the dialogs in that folder',()=>{
    const result=manager.getFolder(2);
    expect(result.count).toBe(2);
    expect(result.unreadMessagesCount).toBe(3);
    expect(manager.getFolderUnreadCount(2)).toEqual({
      unreadUnmutedCount:2,unreadCount:2,unreadMentionsCount:0
    });
  });

  it('honours granular Supabase administrator rights instead of treating every admin as all-powerful',()=>{
    const internals=manager as any;
    internals.currentUid='admin-uuid';
    internals.membersByChatId.set(7,new Set(['owner-uuid','admin-uuid']));
    internals.adminsByChatId.set(7,new Set(['admin-uuid']));
    internals.ownersByChatId.set(7,'owner-uuid');
    internals.adminRightsByChatId.set(7,{change_info:true,invite_users:true,change_permissions:false,ban_users:false});

    expect(manager.hasRights(7,'change_info')).toBe(true);
    expect(manager.hasRights(7,'invite_users')).toBe(true);
    expect(manager.hasRights(7,'change_permissions')).toBe(false);
    expect(manager.hasRights(7,'ban_users')).toBe(false);
  });
});
