import { supabase } from './supabase';
import type { ServerRole } from '../types';

// Users
export async function getProfile(userId: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();

  if (error) throw error;
  return data;
}

export async function searchUsers(query: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .or(`username.ilike.%${query}%,name.ilike.%${query}%`)
    .limit(20);

  if (error) throw error;
  return data;
}

// Friends
export async function getFriends(userId: string) {
  try {
    // Get friendships where user is requester
    const { data: asRequester, error: requesterError } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status, created_at')
      .eq('requester_id', userId)
      .eq('status', 'accepted');

    if (requesterError) throw requesterError;
    
    // Get friendships where user is addressee
    const { data: asAddressee, error: addresseeError } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status, created_at')
      .eq('addressee_id', userId)
      .eq('status', 'accepted');

    if (addresseeError) throw addresseeError;
    
    const allFriendships = [...(asRequester || []), ...(asAddressee || [])];
    
    if (allFriendships.length === 0) return [];
    
    // Get the friend profiles
    const friendIds = allFriendships.map(f => 
      f.requester_id === userId ? f.addressee_id : f.requester_id
    );
    
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, username, name, avatar, banner, bio, accent_color, status, status_text, settings')
      .in('id', friendIds);
      
    if (profileError) throw profileError;
    
    return profiles || [];
  } catch (error) {
    console.error('getFriends error:', error);
    return [];
  }
}

export async function getPendingFriends(userId: string) {
  try {
    // Get received pending requests (incoming)
    const { data: received, error: receivedError } = await supabase
      .from('friendships')
      .select('requester_id, status, created_at')
      .eq('addressee_id', userId)
      .eq('status', 'pending');

    if (receivedError) {
      console.error('getPendingFriends received error:', receivedError);
      return [];
    }
    
    // Get sent pending requests (outgoing)
    const { data: sent, error: sentError } = await supabase
      .from('friendships')
      .select('addressee_id, status, created_at')
      .eq('requester_id', userId)
      .eq('status', 'pending');

    if (sentError) {
      console.error('getPendingFriends sent error:', sentError);
      return [];
    }
    
    const result: any[] = [];
    
    // Process incoming requests
    if (received && received.length > 0) {
      const requesterIds = received.map(f => f.requester_id).filter(Boolean);
      
      if (requesterIds.length > 0) {
        const { data: profiles, error: profileError } = await supabase
          .from('profiles')
          .select('id, username, name, avatar, status, status_text, accent_color')
          .in('id', requesterIds);
          
        if (!profileError && profiles) {
          result.push(...profiles.map(profile => {
            const request = received.find(f => f.requester_id === profile.id);
            return {
              ...profile,
              direction: 'incoming',
              status: request?.status,
              requestSince: request?.created_at,
            };
          }));
        }
      }
    }
    
    // Process outgoing requests
    if (sent && sent.length > 0) {
      const addresseeIds = sent.map(f => f.addressee_id).filter(Boolean);
      
      if (addresseeIds.length > 0) {
        const { data: profiles, error: profileError } = await supabase
          .from('profiles')
          .select('id, username, name, avatar, status, status_text, accent_color')
          .in('id', addresseeIds);
          
        if (!profileError && profiles) {
          result.push(...profiles.map(profile => {
            const request = sent.find(f => f.addressee_id === profile.id);
            return {
              ...profile,
              direction: 'outgoing',
              status: request?.status,
              requestSince: request?.created_at,
            };
          }));
        }
      }
    }
    
    return result;
  } catch (error) {
    console.error('getPendingFriends catch error:', error);
    return [];
  }
}

export async function getBlockedUsers(userId: string) {
  // For now, return empty array - blocking can be implemented later
  return [];
}

export async function sendFriendRequest(requesterId: string, addresseeId: string) {
  const { data, error } = await supabase
    .from('friendships')
    .insert({
      requester_id: requesterId,
      addressee_id: addresseeId,
      status: 'pending',
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function acceptFriendRequest(friendshipId: string) {
  const { data, error } = await supabase
    .from('friendships')
    .update({ status: 'accepted' })
    .eq('id', friendshipId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function declineFriendRequest(friendshipId: string) {
  const { error } = await supabase
    .from('friendships')
    .delete()
    .eq('id', friendshipId);

  if (error) throw error;
}

export async function removeFriend(userId: string, friendId: string) {
  try {
    // Try both possible friendships
    const { error: error1 } = await supabase
      .from('friendships')
      .delete()
      .eq('requester_id', userId)
      .eq('addressee_id', friendId);

    const { error: error2 } = await supabase
      .from('friendships')
      .delete()
      .eq('requester_id', friendId)
      .eq('addressee_id', userId);

    // If both fail, throw error
    if (error1 && error2) {
      throw error1;
    }
  } catch (error) {
    console.error('removeFriend error:', error);
    throw error;
  }
}

export async function blockUser(userId: string, blockedId: string) {
  // Implement blocking later
  return;
}

export async function unblockUser(userId: string, blockedId: string) {
  // Implement unblocking later
  return;
}

// Messages
export async function sendMessage(message: {
  author_id: string;
  content: string;
  dm_recipient_id?: string;
  channel_id?: string;
  group_dm_id?: string;
  reply_to_id?: string;
  embed?: any;
}) {
  const { data, error } = await supabase
    .from('messages')
    .insert(message)
    .select('*')
    .single();

  if (error) throw error;
  
  // Convert snake_case to camelCase
  return {
    ...data,
    authorId: data.author_id,
    replyToId: data.reply_to_id,
    dmRecipientId: data.dm_recipient_id,
    channelId: data.channel_id,
    groupDmId: data.group_dm_id,
    embed: data.embed, // Keep embed as-is
  };
}

export async function getMessages(params: {
  dm_recipient_id?: string;
  channel_id?: string;
  group_dm_id?: string;
}) {
  let query = supabase
    .from('messages')
    .select('*')
    .order('created_at', { ascending: true });

  if (params.dm_recipient_id) {
    query = query.or(`author_id.eq.${params.dm_recipient_id},dm_recipient_id.eq.${params.dm_recipient_id}`);
  }
  if (params.channel_id) {
    query = query.eq('channel_id', params.channel_id);
  }
  if (params.group_dm_id) {
    query = query.eq('group_dm_id', params.group_dm_id);
  }

  const { data, error } = await query;
  if (error) throw error;
  
  // Convert snake_case to camelCase
  return data.map((msg: any) => ({
    ...msg,
    authorId: msg.author_id,
    replyToId: msg.reply_to_id,
    dmRecipientId: msg.dm_recipient_id,
    channelId: msg.channel_id,
    groupDmId: msg.group_dm_id,
    embed: msg.embed, // Keep embed as-is (already JSONB)
  }));
}

export async function editMessage(messageId: string, content: string) {
  const { data, error } = await supabase
    .from('messages')
    .update({ 
      content,
      edited_at: new Date().toISOString(),
    })
    .eq('id', messageId)
    .select('*')
    .single();

  if (error) throw error;
  
  // Convert snake_case to camelCase
  return {
    ...data,
    authorId: data.author_id,
    replyToId: data.reply_to_id,
    dmRecipientId: data.dm_recipient_id,
    channelId: data.channel_id,
    groupDmId: data.group_dm_id,
    embed: data.embed, // Keep embed as-is
  };
}

export async function deleteMessage(messageId: string) {
  const { error } = await supabase
    .from('messages')
    .delete()
    .eq('id', messageId);

  if (error) throw error;
}

export async function toggleReaction(messageId: string, userId: string, emoji: string) {
  // Check if reaction exists
  const { data: existing, error: checkError } = await supabase
    .from('message_reactions')
    .select('*')
    .eq('message_id', messageId)
    .eq('user_id', userId)
    .eq('emoji', emoji)
    .single();

  if (checkError && checkError.code !== 'PGRST116') {
    throw checkError;
  }

  if (existing) {
    // Remove reaction
    const { error } = await supabase
      .from('message_reactions')
      .delete()
      .eq('id', existing.id);
    if (error) throw error;
  } else {
    // Add reaction
    const { error } = await supabase
      .from('message_reactions')
      .insert({
        message_id: messageId,
        user_id: userId,
        emoji,
      });
    if (error) throw error;
  }

  // Get all reactions for this message
  const { data: reactions, error: reactionsError } = await supabase
    .from('message_reactions')
    .select('*')
    .eq('message_id', messageId);

  if (reactionsError) throw reactionsError;
  return reactions || [];
}

export async function getMessageReactions(messageId: string) {
  const { data, error } = await supabase
    .from('message_reactions')
    .select('*')
    .eq('message_id', messageId);

  if (error) throw error;
  return data || [];
}

// Pins
export async function getPinnedMessages(chatId: string) {
  const [scope, scopeKey] = chatId.split('-');
  
  const { data, error } = await supabase
    .from('pinned_messages')
    .select('message_id')
    .eq('scope', scope)
    .eq('scope_key', scopeKey)
    .order('pinned_at', { ascending: false });

  if (error) throw error;
  return data.map((item: any) => item.message_id);
}

export async function pinMessage(chatId: string, messageId: string, userId: string) {
  const [scope, scopeKey] = chatId.split('-');
  
  const { error } = await supabase
    .from('pinned_messages')
    .insert({
      scope,
      scope_key: scopeKey,
      message_id: messageId,
      pinned_by: userId,
    });

  if (error) throw error;
  
  return await getPinnedMessages(chatId);
}

export async function unpinMessage(chatId: string, messageId: string) {
  const [scope, scopeKey] = chatId.split('-');
  
  const { error } = await supabase
    .from('pinned_messages')
    .delete()
    .eq('scope', scope)
    .eq('scope_key', scopeKey)
    .eq('message_id', messageId);

  if (error) throw error;
  
  return await getPinnedMessages(chatId);
}

// Servers
export async function createServer(name: string, ownerId: string) {
  const inviteCode = generateInviteCode();
  
  const { data, error } = await supabase
    .from('servers')
    .insert({
      name,
      owner_id: ownerId,
      invite_code: inviteCode,
    })
    .select()
    .single();

  if (error) {
    console.error('Server creation error:', error);
    throw error;
  }
  
  // Add owner as member with owner role
  const { error: memberError } = await supabase.from('server_members').insert({
    server_id: data.id,
    user_id: ownerId,
    role: 'owner',
  });
  
  if (memberError) {
    console.error('Member addition error:', memberError);
    throw memberError;
  }
  
  // Create default text channel
  const { error: channelError } = await supabase.from('channels').insert({
    server_id: data.id,
    name: 'genel',
    type: 'text',
  });
  
  if (channelError) {
    console.error('Default channel creation error:', channelError);
    throw channelError;
  }
  
  return { ...data, myRole: 'owner' as const };
}

export async function getServers(userId: string) {
  console.log('Fetching servers for user:', userId);
  const { data, error } = await supabase
    .from('server_members')
    .select('servers!inner(*), role')
    .eq('user_id', userId);

  if (error) {
    console.error('Error fetching servers:', error);
    throw error;
  }
  
  console.log('Servers fetched:', data);
  const servers = data.map((item: any) => ({
    ...item.servers,
    inviteCode: item.servers.invite_code,
    myRole: item.role,
  }));
  console.log('Mapped servers:', servers);
  return servers;
}

export async function getServerChannels(serverId: string) {
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .eq('server_id', serverId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return data;
}

export async function createChannel(serverId: string, name: string) {
  const { data, error } = await supabase
    .from('channels')
    .insert({
      server_id: serverId,
      name,
      type: 'text',
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function getServerMembers(serverId: string) {
  const { data, error } = await supabase
    .from('server_members')
    .select('user_id, role, profiles!inner(id, username, name, avatar, status, status_text, accent_color)')
    .eq('server_id', serverId);

  if (error) throw error;
  
  return data.map((item: any) => ({
    ...item.profiles,
    role: item.role,
  }));
}

export async function updateServerMemberRole(serverId: string, userId: string, role: ServerRole) {
  const { error } = await supabase
    .from('server_members')
    .update({ role })
    .eq('server_id', serverId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function updateGroupMemberRole(groupId: string, userId: string, role: ServerRole) {
  const { error } = await supabase
    .from('group_dm_members')
    .update({ role })
    .eq('group_id', groupId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function leaveServer(serverId: string, userId: string) {
  const { error } = await supabase
    .from('server_members')
    .delete()
    .eq('server_id', serverId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function updateServerSettings(serverId: string, settings: {
  name?: string;
  icon?: string;
  banner?: string;
  description?: string;
  invite_code?: string;
}) {
  const { data, error } = await supabase
    .from('servers')
    .update(settings)
    .eq('id', serverId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// Group DMs
export async function createGroupDm(name: string, createdBy: string, memberIds: string[]) {
  const { data: group, error: groupError } = await supabase
    .from('group_dms')
    .insert({
      name,
      created_by: createdBy,
    })
    .select()
    .single();

  if (groupError) throw groupError;

  // Add members including creator (creator gets owner role)
  const allMemberIds = [createdBy, ...memberIds];
  const members = allMemberIds.map(userId => ({
    group_id: group.id,
    user_id: userId,
    role: userId === createdBy ? 'owner' : 'member',
  }));

  const { error: membersError } = await supabase
    .from('group_dm_members')
    .insert(members);

  if (membersError) throw membersError;

  return { ...group, myRole: 'owner' as const };
}

export async function getGroupDms(userId: string) {
  const { data, error } = await supabase
    .from('group_dm_members')
    .select('group_dms(*)')
    .eq('user_id', userId);

  if (error) throw error;
  
  // Get group members for each group
  const groups = data.map((item: any) => item.group_dms);
  
  for (const group of groups) {
    const { data: members, error: membersError } = await supabase
      .from('group_dm_members')
      .select('user_id, role')
      .eq('group_id', group.id);
      
    if (!membersError && members) {
      group.members = members;
    }
  }
  
  return groups;
}

export async function getDmPartners(userId: string) {
  try {
    // Get friendships where user is requester
    const { data: asRequester, error: requesterError } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status')
      .eq('requester_id', userId)
      .eq('status', 'accepted');

    if (requesterError) throw requesterError;
    
    // Get friendships where user is addressee
    const { data: asAddressee, error: addresseeError } = await supabase
      .from('friendships')
      .select('requester_id, addressee_id, status')
      .eq('addressee_id', userId)
      .eq('status', 'accepted');

    if (addresseeError) throw addresseeError;
    
    const allFriendships = [...(asRequester || []), ...(asAddressee || [])];
    
    if (allFriendships.length === 0) return [];
    
    // Get the partner IDs
    const partnerIds = allFriendships.map(f => 
      f.requester_id === userId ? f.addressee_id : f.requester_id
    );
    
    // Get the partner profiles
    const { data: profiles, error: profileError } = await supabase
      .from('profiles')
      .select('id, username, name, avatar, status, status_text, accent_color')
      .in('id', partnerIds);
      
    if (profileError) throw profileError;
    
    return profiles || [];
  } catch (error) {
    console.error('getDmPartners error:', error);
    return [];
  }
}

export async function createDmContact(userId: string, contactId: string) {
  // Create friendship entry
  const { error } = await supabase
    .from('friendships')
    .insert({
      requester_id: userId,
      addressee_id: contactId,
      status: 'accepted',
    });

  if (error) throw error;
}

export async function getMessageRequests(userId: string) {
  const { data, error } = await supabase
    .from('message_requests')
    .select('*, sender:sender_id(id, username, name, avatar, status, status_text, accent_color)')
    .eq('recipient_id', userId)
    .eq('status', 'pending');

  if (error) throw error;
  
  return data.map((item: any) => ({
    ...item,
    sender: item.sender,
  }));
}

export async function acceptMessageRequest(requestId: string) {
  const { data, error } = await supabase
    .from('message_requests')
    .update({ status: 'accepted' })
    .eq('id', requestId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function declineMessageRequest(requestId: string) {
  const { error } = await supabase
    .from('message_requests')
    .delete()
    .eq('id', requestId);

  if (error) throw error;
}

export async function updateGroupDmName(groupId: string, userId: string, name: string) {
  const { data, error } = await supabase
    .from('group_dms')
    .update({ name })
    .eq('id', groupId)
    .eq('created_by', userId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

// Helper function
function generateInviteCode() {
  return Math.random().toString(36).substring(2, 10).toUpperCase();
}