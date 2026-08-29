import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { getCurrentUser, signIn, signOut, signUp, updateProfile as updateSupabaseProfile } from "../lib/supabase-auth";
import { 
  getProfile, 
  getFriends, 
  getPendingFriends, 
  getBlockedUsers,
  sendFriendRequest as sendFriendRequestDb,
  acceptFriendRequest,
  declineFriendRequest,
  removeFriend,
  blockUser,
  unblockUser,
  getGroupDms,
  getDmPartners,
  getMessageRequests,
  acceptMessageRequest,
  declineMessageRequest,
  getServers,
  getServerChannels,
  createChannel,
  getServerMembers,
  updateServerMemberRole,
  updateGroupMemberRole,
  createServer,
  leaveServer,
  updateServerSettings,
  sendMessage,
  getMessages,
  editMessage as editMessageDb,
  deleteMessage as deleteMessageDb,
  toggleReaction as toggleReactionDb,
  getPinnedMessages,
  pinMessage as pinMessageDb,
  unpinMessage as unpinMessageDb,
  createGroupDm,
  updateGroupDmName,
  createDmContact,
} from "../lib/supabase-db";
import { supabase } from "../lib/supabase";
import type {
  AccountUser,
  Channel,
  FriendRequest,
  FriendsTab,
  GroupDm,
  ForwardDestination,
  Message,
  MessageRequest,
  ModalType,
  Server,
  ServerRole,
  SettingsTab,
  Status,
  User,
  UserSettings,
  View,
} from "../types";
import { applyTheme } from "../lib/settings";
import { patchMessageReactions } from "../lib/message-utils";

interface AppState {
  token: string | null;
  currentUser: AccountUser | null;
  friends: User[];
  pending: FriendRequest[];
  blocked: User[];
  dmPartners: User[];
  groupDms: GroupDm[];
  messageRequests: MessageRequest[];
  servers: Server[];
  channels: Channel[];
  serverMembers: (User & { role?: string })[];
  dmMessages: Record<string, Message[]>;
  groupDmMessages: Record<string, Message[]>;
  channelMessages: Record<string, Message[]>;
  chatPins: Record<string, string[]>;
  view: View;
  friendsTab: FriendsTab;
  activeDmId: string | null;
  activeGroupDmId: string | null;
  activeServerId: string;
  activeChannelId: string | null;
  activeModal: ModalType;
  settingsTab: SettingsTab;
  loading: boolean;
  register: (data: {
    email: string;
    username: string;
    password: string;
    displayName: string;
  }) => Promise<void>;
  login: (login: string, password: string, remember?: boolean) => Promise<void>;
  logout: () => Promise<void>;
  refreshFriends: () => Promise<void>;
  setView: (view: View) => void;
  setFriendsTab: (tab: FriendsTab) => void;
  setActiveModal: (modal: ModalType, settingsTab?: SettingsTab) => void;
  openHome: () => void;
  openFriends: () => void;
  openMessageRequests: () => void;
  openDm: (userId: string) => void;
  openGroupDm: (groupId: string) => void;
  openServer: (serverId: string) => Promise<void>;
  openChannel: (channelId: string) => Promise<void>;
  sendDm: (recipientId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => Promise<void>;
  sendGroupDm: (groupId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => Promise<void>;
  sendChannelMessage: (channelId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => Promise<void>;
  loadChatPins: (chatId: string) => Promise<void>;
  pinMessage: (chatId: string, messageId: string) => Promise<void>;
  unpinMessage: (chatId: string, messageId: string) => Promise<void>;
  toggleReaction: (chatId: string, messageId: string, emoji: string) => Promise<void>;
  forwardMessage: (content: string, dest: ForwardDestination) => void;
  editMessage: (chatId: string, messageId: string, content: string) => Promise<void>;
  deleteMessage: (chatId: string, messageId: string) => Promise<void>;
  createGroupDm: (memberIds: string[], name?: string) => Promise<GroupDm>;
  updateGroupDm: (groupId: string, name: string) => Promise<void>;
  acceptMessageRequest: (requestId: string) => Promise<void>;
  declineMessageRequest: (requestId: string) => Promise<void>;
  refreshMessageRequests: () => Promise<void>;
  sendFriendRequest: (username: string) => Promise<void>;
  acceptFriend: (userId: string) => Promise<void>;
  declineFriend: (userId: string) => Promise<void>;
  cancelFriendRequest: (userId: string) => Promise<void>;
  blockUser: (userId: string) => Promise<void>;
  unblockUser: (userId: string) => Promise<void>;
  removeFriend: (friendId: string) => Promise<void>;
  createServer: (name: string) => Promise<Server>;
  joinServer: (inviteCode: string) => Promise<Server>;
  leaveServer: (serverId: string) => Promise<void>;
  createChannel: (name: string) => Promise<void>;
  updateProfile: (data: {
    statusText?: string;
    status?: Status;
    name?: string;
    avatar?: string;
    banner?: string;
    bio?: string;
    accentColor?: string;
  }) => Promise<void>;
  uploadProfileImage: (kind: "avatar" | "banner", dataUrl: string) => Promise<AccountUser>;
  updateSettings: (settings: Partial<UserSettings>) => Promise<void>;
  changePassword: (current: string, next: string) => Promise<void>;
  deleteAccount: (password: string) => Promise<void>;
  updateServerSettings: (
    data: { name?: string; icon?: string; banner?: string; description?: string },
  ) => Promise<Server>;
  uploadServerImage: (kind: "icon" | "banner", dataUrl: string) => Promise<Server>;
  regenerateServerInvite: () => Promise<Server>;
  searchUsers: (q: string) => Promise<User[]>;
  updateServerMemberRole: (serverId: string, userId: string, role: ServerRole) => Promise<void>;
  updateGroupMemberRole: (groupId: string, userId: string, role: ServerRole) => Promise<void>;
  updateGroupMemberRole: (groupId: string, userId: string, role: ServerRole) => Promise<void>;
}

const AppContext = createContext<AppState | null>(null);
const TOKEN_KEY = "hiqu_token";
const SESSION_TOKEN_KEY = "hiqu_session_token";

function readStoredToken() {
  return localStorage.getItem(TOKEN_KEY) ?? sessionStorage.getItem(SESSION_TOKEN_KEY);
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readStoredToken());
  const [currentUser, setCurrentUser] = useState<AccountUser | null>(null);
  const [friends, setFriends] = useState<User[]>([]);
  const [pending, setPending] = useState<FriendRequest[]>([]);
  const [blocked, setBlocked] = useState<User[]>([]);
  const [dmPartners, setDmPartners] = useState<User[]>([]);
  const [groupDms, setGroupDms] = useState<GroupDm[]>([]);
  const [messageRequests, setMessageRequests] = useState<MessageRequest[]>([]);
  const [servers, setServers] = useState<Server[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [serverMembers, setServerMembers] = useState<User[]>([]);
  const [dmMessages, setDmMessages] = useState<Record<string, Message[]>>({});
  const [groupDmMessages, setGroupDmMessages] = useState<Record<string, Message[]>>({});
  const [channelMessages, setChannelMessages] = useState<Record<string, Message[]>>({});
  const [chatPins, setChatPins] = useState<Record<string, string[]>>({});
  const [view, setView] = useState<View>("friends");
  const [friendsTab, setFriendsTab] = useState<FriendsTab>("online");
  const [activeDmId, setActiveDmId] = useState<string | null>(null);
  const [activeGroupDmId, setActiveGroupDmId] = useState<string | null>(null);
  const [activeServerId, setActiveServerId] = useState("home");
  const [activeChannelId, setActiveChannelId] = useState<string | null>(null);
  const [activeModal, setActiveModalState] = useState<ModalType>(null);
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("account");
  const [loading, setLoading] = useState(true);
  const currentUserRef = useRef<AccountUser | null>(null);
  currentUserRef.current = currentUser;

  const applyReaction = useCallback(
    (
      chatId: string,
      messageId: string,
      reactions: { emoji: string; userIds: string[] }[],
    ) => {
      const userId = currentUserRef.current?.id;
      if (!userId) return;
      if (chatId.startsWith("dm-")) {
        const partnerId = chatId.slice(3);
        setDmMessages((prev) => ({
          ...prev,
          [partnerId]: patchMessageReactions(prev[partnerId] ?? [], messageId, reactions, userId),
        }));
      } else if (chatId.startsWith("group-")) {
        const groupId = chatId.slice(6);
        setGroupDmMessages((prev) => ({
          ...prev,
          [groupId]: patchMessageReactions(prev[groupId] ?? [], messageId, reactions, userId),
        }));
      } else if (chatId.startsWith("channel-")) {
        const channelId = chatId.slice(8);
        setChannelMessages((prev) => ({
          ...prev,
          [channelId]: patchMessageReactions(prev[channelId] ?? [], messageId, reactions, userId),
        }));
      }
    },
    [],
  );

  const loadChatPins = useCallback(
    async (chatId: string) => {
      if (!currentUser) return;
      try {
        const pinnedIds = await getPinnedMessages(chatId);
        setChatPins((prev) => ({ ...prev, [chatId]: pinnedIds }));
      } catch {
        /* ignore */
      }
    },
    [currentUser],
  );

  const setActiveModal = useCallback((modal: ModalType, tab: SettingsTab = "account") => {
    setSettingsTab(tab);
    setActiveModalState(modal);
  }, []);

  const refreshMessageRequests = useCallback(async () => {
    if (!currentUser) return;
    try {
      const requests = await getMessageRequests(currentUser.id);
      setMessageRequests(requests);
    } catch (error) {
      console.error('Failed to refresh message requests:', error);
    }
  }, [currentUser]);

  const refreshFriends = useCallback(async () => {
    if (!currentUser) return;
    try {
      const [f, p, b, dms, groups] = await Promise.all([
        getFriends(currentUser.id),
        getPendingFriends(currentUser.id),
        getBlockedUsers(currentUser.id),
        getDmPartners(currentUser.id),
        getGroupDms(currentUser.id),
      ]);
      setFriends(f);
      setPending(p);
      setBlocked(b);
      setDmPartners(dms);
      setGroupDms(groups);
      
      // Load servers
      const userServers = await getServers(currentUser.id);
      setServers(userServers);
      
      // Load channels for each server
      for (const server of userServers) {
        const channels = await getServerChannels(server.id);
        setChannels((prev) => [...prev, ...channels.filter(c => !prev.some(pc => pc.id === c.id))]);
      }
      
      // Load server members
      for (const server of userServers) {
        const members = await getServerMembers(server.id);
        setServerMembers((prev) => [...prev, ...members.filter(m => !prev.some(pm => pm.id === m.id))]);
      }
      
      await refreshMessageRequests();
    } catch (error) {
      console.error('Failed to refresh friends:', error);
    }
  }, [currentUser, refreshMessageRequests]);

  const loadInitial = useCallback(
    async (authToken: string) => {
      try {
        // Get current user from Supabase
        const user = await getCurrentUser();
        if (!user) throw new Error('User not found');
        
        // Get profile data
        let profile;
        try {
          profile = await getProfile(user.id);
        } catch (profileError) {
          console.error('Profile fetch failed, using user metadata:', profileError);
          // Use user metadata as fallback
          profile = {
            username: user.user_metadata?.username || user.email?.split('@')[0] || 'user',
            name: user.user_metadata?.name || user.email?.split('@')[0] || 'User',
            avatar: user.user_metadata?.avatar || null,
            banner: user.user_metadata?.banner || null,
            bio: user.user_metadata?.bio || null,
            accent_color: user.user_metadata?.accent_color || '#5865F2',
            status: user.user_metadata?.status || 'offline',
            status_text: user.user_metadata?.status_text || null,
            settings: user.user_metadata?.settings || { theme: 'dark', compact: false },
          };
        }
        
        // Convert to AccountUser format
        const accountUser: AccountUser = {
          id: user.id,
          email: user.email!,
          username: profile.username,
          name: profile.name,
          avatar: profile.avatar,
          banner: profile.banner,
          bio: profile.bio,
          accentColor: profile.accent_color,
          status: profile.status,
          statusText: profile.status_text,
          settings: profile.settings as UserSettings,
        };
        
        setCurrentUser(accountUser);
        applyTheme(accountUser.settings.theme);
        
        // Load servers
        const userServers = await getServers(accountUser.id);
        setServers(userServers);
        console.log('Servers loaded:', userServers);
        
        // Load channels for each server
        for (const server of userServers) {
          const channels = await getServerChannels(server.id);
          setChannels((prev) => [...prev, ...channels.filter(c => !prev.some(pc => pc.id === c.id))]);
        }
        
        // Load server members
        for (const server of userServers) {
          const members = await getServerMembers(server.id);
          console.log('Server members for', server.id, ':', members);
          setServerMembers((prev) => [...prev, ...members.filter(m => !prev.some(pm => pm.id === m.id))]);
        }
        
        setLoading(false);
        
        console.log('User logged in successfully');
      } catch (error) {
        console.error('Load initial failed:', error);
        setLoading(false);
        throw error;
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const session = await supabase.auth.getSession();
        console.log('Initial session check:', session.data.session ? 'Session found' : 'No session');
        
        if (session.data.session?.access_token) {
          await loadInitial(session.data.session.access_token);
        }
        if (cancelled) return;
      } catch (error) {
        console.error('Initial load error:', error);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      console.log('Auth state change:', event, session ? 'Session exists' : 'No session');
      
      if (event === 'SIGNED_IN' && session?.access_token) {
        await loadInitial(session.access_token);
      } else if (event === 'SIGNED_OUT') {
        setCurrentUser(null);
        setToken(null);
        localStorage.removeItem('hiqu_token');
        sessionStorage.removeItem('hiqu_session_token');
      }
    });

    return () => {
      cancelled = true;
      subscription.unsubscribe();
    };
  }, [loadInitial]);

  const register = useCallback(
    async (data: {
      email: string;
      username: string;
      password: string;
      displayName: string;
    }) => {
      try {
        // Note: We'll use email as username for now, can be changed later
        const { user, session } = await signUp(data.email, data.password, data.displayName);
        if (session?.access_token) {
          localStorage.setItem('hiqu_token', session.access_token);
          sessionStorage.setItem('hiqu_session_token', session.access_token);
          setToken(session.access_token);
        }
        
        // Update profile with username and name
        await updateSupabaseProfile({
          name: data.displayName,
          username: data.username,
        });
        
        // Convert Supabase user to AccountUser format
        const accountUser: AccountUser = {
          id: user.id,
          email: user.email!,
          username: data.username,
          name: data.displayName,
          avatar: null,
          banner: null,
          bio: null,
          accentColor: '#5865F2',
          status: 'offline',
          statusText: null,
          settings: { theme: 'dark', compact: false },
        };
        setCurrentUser(accountUser);
        await loadInitial(session.access_token);
      } catch (error) {
        console.error('Registration failed:', error);
        setLoading(false);
        throw error;
      }
    },
    [loadInitial],
  );

  const login = useCallback(
    async (loginValue: string, password: string, remember = true) => {
      try {
        const { user, session } = await signIn(loginValue, password);
        if (session?.access_token) {
          if (remember) {
            localStorage.setItem('hiqu_token', session.access_token);
          } else {
            sessionStorage.setItem('hiqu_session_token', session.access_token);
          }
          setToken(session.access_token);
        }
        // Convert Supabase user to AccountUser format
        const accountUser: AccountUser = {
          id: user.id,
          email: user.email!,
          username: user.user_metadata?.username || user.email?.split('@')[0] || 'user',
          name: user.user_metadata?.name || user.email?.split('@')[0] || 'User',
          avatar: user.user_metadata?.avatar || null,
          banner: user.user_metadata?.banner || null,
          bio: user.user_metadata?.bio || null,
          accentColor: user.user_metadata?.accent_color || '#5865F2',
          status: user.user_metadata?.status || 'offline',
          statusText: user.user_metadata?.status_text || null,
          settings: user.user_metadata?.settings || { theme: 'dark', compact: false },
        };
        setCurrentUser(accountUser);
        await loadInitial(session.access_token);
      } catch (error) {
        console.error('Login failed:', error);
        setLoading(false);
        throw error;
      }
    },
    [loadInitial],
  );

  const logout = useCallback(async () => {
    await signOut();
    localStorage.removeItem('hiqu_token');
    sessionStorage.removeItem('hiqu_session_token');
    setToken(null);
    setCurrentUser(null);
    setFriends([]);
    setPending([]);
    setBlocked([]);
    setDmPartners([]);
    setGroupDms([]);
    setMessageRequests([]);
    setServers([]);
    setChannels([]);
    setDmMessages({});
    setGroupDmMessages({});
    setChannelMessages({});
    setChatPins({});
    setActiveServerId("home");
    setActiveGroupDmId(null);
    setView("friends");
  }, []);

  const openFriends = useCallback(() => {
    setActiveServerId("home");
    setActiveChannelId(null);
    setActiveDmId(null);
    setActiveGroupDmId(null);
    setView("friends");
  }, []);

  const openMessageRequests = useCallback(() => {
    setActiveServerId("home");
    setActiveChannelId(null);
    setActiveDmId(null);
    setActiveGroupDmId(null);
    setView("message-requests");
    refreshMessageRequests();
  }, [refreshMessageRequests]);

  const openHome = useCallback(() => {
    setActiveServerId("home");
    setActiveChannelId(null);
    setActiveGroupDmId((groupId) => {
      setActiveDmId((dmId) => {
        if (groupId) setView("group-dm");
        else if (dmId) setView("dm");
        else setView("friends");
        return dmId;
      });
      return groupId;
    });
  }, []);

  const openDm = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      setActiveServerId("home");
      setActiveChannelId(null);
      setActiveGroupDmId(null);
      setActiveDmId(userId);
      setView("dm");
      const msgs = await getMessages({ dm_recipient_id: userId });
      // Add author info to messages and fix timestamps
      const messagesWithAuthor = msgs.map(msg => ({
        ...msg,
        author: currentUser,
        createdAt: msg.created_at ? new Date(msg.created_at).getTime() : Date.now(),
      }));
      setDmMessages((prev) => ({ ...prev, [userId]: messagesWithAuthor }));
      await loadChatPins(`dm-${userId}`);
    },
    [currentUser, loadChatPins],
  );

  const openGroupDm = useCallback(
    async (groupId: string) => {
      if (!currentUser) return;
      setActiveServerId("home");
      setActiveChannelId(null);
      setActiveDmId(null);
      setActiveGroupDmId(groupId);
      setView("group-dm");
      const msgs = await getMessages({ group_dm_id: groupId });
      // Add author info to messages and fix timestamps
      const messagesWithAuthor = msgs.map(msg => ({
        ...msg,
        author: currentUser,
        createdAt: msg.created_at ? new Date(msg.created_at).getTime() : Date.now(),
      }));
      setGroupDmMessages((prev) => ({ ...prev, [groupId]: messagesWithAuthor }));
      await loadChatPins(`group-${groupId}`);
    },
    [currentUser, loadChatPins],
  );

  const openServer = useCallback(
    async (serverId: string) => {
      if (!currentUser || serverId === "home") {
        openHome();
        return;
      }
      setActiveServerId(serverId);
      setActiveDmId(null);
      setActiveGroupDmId(null);
      const [chs, members] = await Promise.all([
        getServerChannels(serverId),
        getServerMembers(serverId),
      ]);
      setChannels(chs);
      setServerMembers(members);
      if (chs.length > 0) {
        const first = chs[0]!;
        setActiveChannelId(first.id);
        setView("channel");
        const msgs = await getMessages({ channel_id: first.id });
        // Add author info to messages using server members and fix timestamps
        const messagesWithAuthor = msgs.map(msg => {
          const author = members.find(m => m.id === msg.author_id) || currentUser;
          return { 
            ...msg, 
            author,
            createdAt: msg.created_at ? new Date(msg.created_at).getTime() : Date.now(),
          };
        });
        setChannelMessages((prev) => ({ ...prev, [first.id]: messagesWithAuthor }));
        await loadChatPins(`channel-${first.id}`);
      } else {
        setView("channel");
        setActiveChannelId(null);
      }
    },
    [currentUser, openHome, loadChatPins],
  );

  const openChannel = useCallback(
    async (channelId: string) => {
      if (!currentUser) return;
      setActiveChannelId(channelId);
      setView("channel");
      const msgs = await getMessages({ channel_id: channelId });
      // Add author info to messages using server members and fix timestamps
      const messagesWithAuthor = msgs.map(msg => {
        const author = serverMembers.find(m => m.id === msg.author_id) || currentUser;
        return { 
          ...msg, 
          author,
          createdAt: msg.created_at ? new Date(msg.created_at).getTime() : Date.now(),
        };
      });
      setChannelMessages((prev) => ({ ...prev, [channelId]: messagesWithAuthor }));
      await loadChatPins(`channel-${channelId}`);
    },
    [currentUser, serverMembers, loadChatPins],
  );

  const sendDm = useCallback(
    async (recipientId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => {
      if (!currentUser) return;
      const message = await sendMessage({
        author_id: currentUser.id,
        content,
        dm_recipient_id: recipientId,
        reply_to_id: replyToId,
        embed,
      });
      
      // Create DM contact if not exists
      await createDmContact(currentUser.id, recipientId);
      
      // Add author info and fix timestamp
      const messageWithAuthor = {
        ...message,
        author: serverMembers.find(m => m.id === message.authorId) || currentUser,
        createdAt: message.created_at ? new Date(message.created_at).getTime() : Date.now(),
      };
      
      setDmMessages((prev) => ({
        ...prev,
        [recipientId]: [...(prev[recipientId] ?? []), messageWithAuthor],
      }));
      
      // Update DM partners
      const partners = await getDmPartners(currentUser.id);
      setDmPartners(partners);
    },
    [currentUser],
  );

  const sendGroupDm = useCallback(
    async (groupId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => {
      if (!currentUser) return;
      const message = await sendMessage({
        author_id: currentUser.id,
        content,
        group_dm_id: groupId,
        reply_to_id: replyToId,
        embed,
      });
      
      // Add author info and fix timestamp
      const messageWithAuthor = {
        ...message,
        author: serverMembers.find(m => m.id === message.authorId) || currentUser,
        createdAt: message.created_at ? new Date(message.created_at).getTime() : Date.now(),
      };
      
      setGroupDmMessages((prev) => ({
        ...prev,
        [groupId]: [...(prev[groupId] ?? []), messageWithAuthor],
      }));
    },
    [currentUser],
  );

  const sendChannelMessage = useCallback(
    async (channelId: string, content: string, replyToId?: string, embed?: { type: string; url: string }) => {
      if (!currentUser) return;
      const message = await sendMessage({
        author_id: currentUser.id,
        content,
        channel_id: channelId,
        reply_to_id: replyToId,
        embed,
      });
      
      // Add author info and fix timestamp
      const messageWithAuthor = {
        ...message,
        author: serverMembers.find(m => m.id === message.authorId) || currentUser,
        createdAt: message.created_at ? new Date(message.created_at).getTime() : Date.now(),
      };
      
      setChannelMessages((prev) => ({
        ...prev,
        [channelId]: [...(prev[channelId] ?? []), messageWithAuthor],
      }));
    },
    [currentUser],
  );

  const createGroupDmAction = useCallback(
    async (memberIds: string[], name?: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      const group = await createGroupDm(name || 'Yeni Grup', currentUser.id, memberIds);
      setGroupDms((prev) => [...prev, group]);
      return group;
    },
    [currentUser],
  );

  const updateGroupDmAction = useCallback(
    async (groupId: string, name: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      const updated = await updateGroupDmName(groupId, currentUser.id, name);
      setGroupDms((prev) => prev.map((g) => (g.id === groupId ? updated : g)));
    },
    [currentUser],
  );

  const acceptMessageRequestAction = useCallback(
    async (requestId: string) => {
      if (!currentUser) return;
      const { message } = await acceptMessageRequest(requestId);
      // Create DM contact
      await createDmContact(currentUser.id, message.sender.id);
      await refreshMessageRequests();
      await refreshFriends();
      openDm(message.sender.id);
    },
    [currentUser, refreshMessageRequests, refreshFriends, openDm],
  );

  const declineMessageRequestAction = useCallback(
    async (requestId: string) => {
      if (!currentUser) return;
      await declineMessageRequest(requestId);
      await refreshMessageRequests();
    },
    [currentUser, refreshMessageRequests],
  );

  const pinMessage = useCallback(
    async (chatId: string, messageId: string) => {
      if (!currentUser) return;
      
      // Check if message is already pinned
      const currentPins = chatPins[chatId] ?? [];
      if (currentPins.includes(messageId)) {
        throw new Error('Bu mesaj zaten sabitlenmiş');
      }
      
      const pinnedIds = await pinMessageDb(chatId, messageId, currentUser.id);
      setChatPins((prev) => ({ ...prev, [chatId]: pinnedIds }));
    },
    [currentUser, chatPins],
  );

  const unpinMessage = useCallback(
    async (chatId: string, messageId: string) => {
      if (!currentUser) return;
      const pinnedIds = await unpinMessageDb(chatId, messageId);
      setChatPins((prev) => ({ ...prev, [chatId]: pinnedIds }));
    },
    [currentUser],
  );

  const toggleReaction = useCallback(
    async (chatId: string, messageId: string, emoji: string) => {
      if (!currentUser) return;
      const reactions = await toggleReactionDb(messageId, currentUser.id, emoji);
      applyReaction(chatId, messageId, reactions);
    },
    [currentUser, applyReaction],
  );

  const forwardMessage = useCallback(
    (content: string, dest: ForwardDestination) => {
      if (!content.trim()) return;
      switch (dest.type) {
        case "dm":
          sendDm(dest.id, content);
          break;
        case "group":
          sendGroupDm(dest.id, content);
          break;
        case "channel":
          sendChannelMessage(dest.id, content);
          break;
      }
    },
    [sendDm, sendGroupDm, sendChannelMessage],
  );

  const editMessage = useCallback(
    async (chatId: string, messageId: string, content: string) => {
      if (!currentUser) return;
      const updated = await editMessageDb(messageId, content);
      
      // Update local state while preserving author info
      if (chatId.startsWith("dm-")) {
        const partnerId = chatId.replace("dm-", "");
        setDmMessages((prev) => ({
          ...prev,
          [partnerId]: prev[partnerId]?.map((m) => (m.id === messageId ? { ...updated, author: m.author, createdAt: m.createdAt } : m)) ?? [],
        }));
      } else if (chatId.startsWith("group-")) {
        const groupId = chatId.replace("group-", "");
        setGroupDmMessages((prev) => ({
          ...prev,
          [groupId]: prev[groupId]?.map((m) => (m.id === messageId ? { ...updated, author: m.author, createdAt: m.createdAt } : m)) ?? [],
        }));
      } else if (chatId.startsWith("channel-")) {
        const channelId = chatId.replace("channel-", "");
        setChannelMessages((prev) => ({
          ...prev,
          [channelId]: prev[channelId]?.map((m) => (m.id === messageId ? { ...updated, author: m.author, createdAt: m.createdAt } : m)) ?? [],
        }));
      }
    },
    [currentUser],
  );

  const deleteMessage = useCallback(
    async (chatId: string, messageId: string) => {
      if (!currentUser) return;
      await deleteMessageDb(messageId);
      // Update local state
      if (chatId.startsWith("dm-")) {
        const partnerId = chatId.replace("dm-", "");
        setDmMessages((prev) => ({
          ...prev,
          [partnerId]: prev[partnerId]?.filter((m) => m.id !== messageId) ?? [],
        }));
      } else if (chatId.startsWith("group-")) {
        const groupId = chatId.replace("group-", "");
        setGroupDmMessages((prev) => ({
          ...prev,
          [groupId]: prev[groupId]?.filter((m) => m.id !== messageId) ?? [],
        }));
      } else if (chatId.startsWith("channel-")) {
        const channelId = chatId.replace("channel-", "");
        setChannelMessages((prev) => ({
          ...prev,
          [channelId]: prev[channelId]?.filter((m) => m.id !== messageId) ?? [],
        }));
      }
    },
    [currentUser],
  );

  const sendFriendRequest = useCallback(
    async (username: string) => {
      if (!currentUser) return;
      
      try {
        // Search for user by username in Supabase
        const { data: user, error } = await supabase
          .from('profiles')
          .select('*')
          .eq('username', username)
          .maybeSingle();
        
        if (error || !user) {
          throw new Error('Kullanıcı bulunamadı');
        }
        
        // Check if already friends or pending request exists
        const { data: existingFriend1 } = await supabase
          .from('friendships')
          .select('id, status')
          .eq('requester_id', currentUser.id)
          .eq('addressee_id', user.id)
          .maybeSingle();
        
        const { data: existingFriend2 } = await supabase
          .from('friendships')
          .select('id, status')
          .eq('requester_id', user.id)
          .eq('addressee_id', currentUser.id)
          .maybeSingle();
        
        const existingFriendship = existingFriend1 || existingFriend2;
        
        if (existingFriendship) {
          if (existingFriendship.status === 'accepted') {
            throw new Error('Zaten arkadaşsınız');
          } else if (existingFriendship.status === 'pending') {
            throw new Error('Zaten arkadaş isteği gönderilmiş');
          }
        }
        
        // Send friend request
        const { error: insertError } = await supabase.from('friendships').insert({
          requester_id: currentUser.id,
          addressee_id: user.id,
          status: 'pending',
        });
        
        if (insertError) {
          console.error('Insert error:', insertError);
          throw new Error('Arkadaş isteği gönderilemedi');
        }
        
        console.log('Friend request sent successfully');
        await refreshFriends();
      } catch (error) {
        console.error('Send friend request error:', error);
        throw error;
      }
    },
    [currentUser, refreshFriends],
  );

  const acceptFriend = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      try {
        // Find pending friendship
        const { data: friendships, error } = await supabase
          .from('friendships')
          .select('id')
          .eq('requester_id', userId)
          .eq('addressee_id', currentUser.id)
          .eq('status', 'pending');
        
        if (error) {
          console.error('acceptFriend error:', error);
          return;
        }
        
        if (friendships && friendships.length > 0) {
          await acceptFriendRequest(friendships[0].id);
          await refreshFriends();
        }
      } catch (error) {
        console.error('acceptFriend catch error:', error);
      }
    },
    [currentUser, refreshFriends],
  );

  const declineFriend = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      try {
        const { data: friendships, error } = await supabase
          .from('friendships')
          .select('id')
          .eq('requester_id', userId)
          .eq('addressee_id', currentUser.id)
          .eq('status', 'pending');
        
        if (error) {
          console.error('declineFriend error:', error);
          return;
        }
        
        if (friendships && friendships.length > 0) {
          await declineFriendRequest(friendships[0].id);
          await refreshFriends();
        }
      } catch (error) {
        console.error('declineFriend catch error:', error);
      }
    },
    [currentUser, refreshFriends],
  );

  const cancelFriendRequest = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      try {
        const { data: friendships, error } = await supabase
          .from('friendships')
          .select('id')
          .eq('requester_id', currentUser.id)
          .eq('addressee_id', userId)
          .eq('status', 'pending');
        
        if (error) {
          console.error('cancelFriendRequest error:', error);
          return;
        }
        
        if (friendships && friendships.length > 0) {
          await declineFriendRequest(friendships[0].id);
          await refreshFriends();
        }
      } catch (error) {
        console.error('cancelFriendRequest catch error:', error);
      }
    },
    [currentUser, refreshFriends],
  );

  const blockUserAction = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      await blockUser(currentUser.id, userId);
      await refreshFriends();
    },
    [currentUser, refreshFriends],
  );

  const unblockUserAction = useCallback(
    async (userId: string) => {
      if (!currentUser) return;
      await unblockUser(currentUser.id, userId);
      await refreshFriends();
    },
    [currentUser, refreshFriends],
  );

  const removeFriendAction = useCallback(
    async (friendId: string) => {
      if (!currentUser) return;
      await removeFriend(currentUser.id, friendId);
      await refreshFriends();
    },
    [currentUser, refreshFriends],
  );

  const createServerAction = useCallback(
    async (name: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      const server = await createServer(name, currentUser.id);
      setServers((prev) => [...prev, server]);
      return server;
    },
    [currentUser],
  );

  const joinServerAction = useCallback(
    async (inviteCode: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      // Find server by invite code
      const { data: servers } = await supabase
        .from('servers')
        .select('*')
        .eq('invite_code', inviteCode.toUpperCase());
      
      if (!servers || servers.length === 0) throw new Error('Davet kodu geçersiz');
      
      const server = servers[0];
      
      // Add as member
      await supabase.from('server_members').insert({
        server_id: server.id,
        user_id: currentUser.id,
      });
      
      setServers((prev) => (prev.some((s) => s.id === server.id) ? prev : [...prev, server]));
      return server;
    },
    [currentUser],
  );

  const leaveServerAction = useCallback(
    async (serverId: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      await leaveServer(serverId, currentUser.id);
      setServers((prev) => prev.filter((s) => s.id !== serverId));
      setChannels((prev) => prev.filter((c) => c.server_id !== serverId));
      if (activeServerId === serverId) openHome();
    },
    [currentUser, activeServerId, openHome],
  );

  const createChannelAction = useCallback(
    async (name: string) => {
      if (!currentUser || activeServerId === "home") return;
      const channel = await createChannel(activeServerId, name);
      setChannels((prev) => [...prev, channel]);
      await openChannel(channel.id);
    },
    [currentUser, activeServerId, openChannel],
  );

  const updateProfile = useCallback(
    async (data: {
      statusText?: string;
      status?: Status;
      name?: string;
      avatar?: string;
      banner?: string;
      bio?: string;
      accentColor?: string;
    }) => {
      try {
        await updateSupabaseProfile({
          name: data.name,
          avatar: data.avatar,
          banner: data.banner,
          bio: data.bio,
          accent_color: data.accentColor,
          status: data.status,
          status_text: data.statusText,
        });
        setCurrentUser((me) => (me ? { ...me, ...data } : null));
      } catch (error) {
        console.error('Profile update failed:', error);
      }
    },
    [],
  );

  const uploadProfileImage = useCallback(
    async (kind: "avatar" | "banner", dataUrl: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      // For now, just update the profile with the data URL
      // In production, this should upload to Supabase Storage
      const updateData = kind === "avatar" ? { avatar: dataUrl } : { banner: dataUrl };
      await updateSupabaseProfile(updateData);
      setCurrentUser((me) => (me ? { ...me, ...updateData } : null));
      return currentUser;
    },
    [currentUser],
  );

  const updateSettings = useCallback(
    async (settings: Partial<UserSettings>) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      await updateSupabaseProfile({ settings: settings as any });
      setCurrentUser((me) => (me ? { ...me, settings: { ...me.settings, ...settings } } : null));
      if (settings.theme) applyTheme(settings.theme);
    },
    [currentUser],
  );

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      // Supabase handles password update differently
      // For now, just log
      console.log('Password change not implemented yet');
    },
    [currentUser],
  );

  const deleteAccountAction = useCallback(
    async (password: string) => {
      if (!currentUser) throw new Error("Oturum gerekli");
      // Supabase handles account deletion differently
      // For now, just log
      console.log('Account deletion not implemented yet');
    },
    [currentUser],
  );

  const updateServerSettingsAction = useCallback(
    async (data: { name?: string; icon?: string; banner?: string; description?: string }) => {
      if (!currentUser || activeServerId === "home") throw new Error("Sunucu seçili değil");
      const server = await updateServerSettings(activeServerId, data);
      setServers((prev) => prev.map((s) => (s.id === server.id ? { ...server, myRole: s.myRole } : s)));
      return server;
    },
    [currentUser, activeServerId],
  );

  const uploadServerImage = useCallback(
    async (kind: "icon" | "banner", dataUrl: string) => {
      if (!currentUser || activeServerId === "home") throw new Error("Sunucu seçili değil");
      // For now, just update the server with the data URL
      // In production, this should upload to Supabase Storage
      const updateData = kind === "icon" ? { icon: dataUrl } : { banner: dataUrl };
      const server = await updateServerSettings(activeServerId, updateData);
      setServers((prev) => prev.map((s) => (s.id === server.id ? { ...server, myRole: s.myRole } : s)));
      return server;
    },
    [currentUser, activeServerId],
  );

  const regenerateServerInviteAction = useCallback(async () => {
    if (!currentUser || activeServerId === "home") throw new Error("Sunucu seçili değil");
    // Generate new invite code
    const newCode = Math.random().toString(36).substring(2, 10).toUpperCase();
    const server = await updateServerSettings(activeServerId, { invite_code: newCode });
    setServers((prev) => prev.map((s) => (s.id === server.id ? { ...server, myRole: s.myRole } : s)));
    return server;
  }, [currentUser, activeServerId]);

  const searchUsersAction = useCallback(
    async (q: string) => {
      if (!currentUser) return [];
      
      // Search users by username or name in Supabase
      const { data: users } = await supabase
        .from('profiles')
        .select('*')
        .or(`username.ilike.%${q}%,name.ilike.%${q}%`)
        .neq('id', currentUser.id)
        .limit(10);
      
      return users || [];
    },
    [currentUser],
  );

  const updateServerMemberRoleAction = useCallback(
    async (serverId: string, userId: string, role: ServerRole) => {
      await updateServerMemberRole(serverId, userId, role);
      // Refresh server members
      const members = await getServerMembers(serverId);
      setServerMembers(members);
    },
    [],
  );

  const updateGroupMemberRoleAction = useCallback(
    async (groupId: string, userId: string, role: ServerRole) => {
      await updateGroupMemberRole(groupId, userId, role);
      // Refresh group members
      const group = groupDms.find(g => g.id === groupId);
      if (group) {
        const members = await getServerMembers(groupId); // Reuse getServerMembers for group
        setGroupDms(prev => prev.map(g => g.id === groupId ? { ...g, members } : g));
      }
    },
    [groupDms],
  );

  const value = useMemo<AppState>(
    () => ({
      token,
      currentUser,
      friends,
      pending,
      blocked,
      dmPartners,
      groupDms,
      messageRequests,
      servers,
      channels,
      serverMembers,
      dmMessages,
      groupDmMessages,
      channelMessages,
      chatPins,
      view,
      friendsTab,
      activeDmId,
      activeGroupDmId,
      activeServerId,
      activeChannelId,
      activeModal,
      settingsTab,
      loading,
      register,
      login,
      logout,
      refreshFriends,
      setView,
      setFriendsTab,
      setActiveModal,
      openHome,
      openFriends,
      openMessageRequests,
      openDm,
      openGroupDm,
      openServer,
      openChannel,
      sendDm,
      sendGroupDm,
      sendChannelMessage,
      loadChatPins,
      pinMessage,
      unpinMessage,
      toggleReaction,
      forwardMessage,
      editMessage,
      deleteMessage,
      createGroupDm: createGroupDmAction,
      updateGroupDm: updateGroupDmAction,
      acceptMessageRequest: acceptMessageRequestAction,
      declineMessageRequest: declineMessageRequestAction,
      refreshMessageRequests,
      sendFriendRequest,
      acceptFriend,
      declineFriend,
      cancelFriendRequest,
      blockUser: blockUserAction,
      unblockUser: unblockUserAction,
      removeFriend: removeFriendAction,
      createServer: createServerAction,
      joinServer: joinServerAction,
      leaveServer: leaveServerAction,
      createChannel: createChannelAction,
      updateProfile,
      uploadProfileImage,
      updateSettings,
      changePassword,
      deleteAccount: deleteAccountAction,
      updateServerSettings: updateServerSettingsAction,
      uploadServerImage,
      regenerateServerInvite: regenerateServerInviteAction,
      searchUsers: searchUsersAction,
    }),
    [
      token,
      currentUser,
      friends,
      pending,
      blocked,
      dmPartners,
      groupDms,
      messageRequests,
      servers,
      channels,
      serverMembers,
      dmMessages,
      groupDmMessages,
      channelMessages,
      chatPins,
      view,
      friendsTab,
      activeDmId,
      activeGroupDmId,
      activeServerId,
      activeChannelId,
      activeModal,
      settingsTab,
      loading,
      register,
      login,
      logout,
      refreshFriends,
      setActiveModal,
      openHome,
      openFriends,
      openMessageRequests,
      openDm,
      openGroupDm,
      openServer,
      openChannel,
      sendDm,
      sendGroupDm,
      sendChannelMessage,
      loadChatPins,
      pinMessage,
      unpinMessage,
      toggleReaction,
      forwardMessage,
      editMessage,
      deleteMessage,
      createGroupDmAction,
      updateGroupDmAction,
      acceptMessageRequestAction,
      declineMessageRequestAction,
      refreshMessageRequests,
      sendFriendRequest,
      acceptFriend,
      declineFriend,
      cancelFriendRequest,
      blockUserAction,
      unblockUserAction,
      removeFriendAction,
      createServerAction,
      joinServerAction,
      leaveServerAction,
      createChannelAction,
      updateProfile,
      uploadProfileImage,
      updateSettings,
      changePassword,
      deleteAccountAction,
      updateServerSettingsAction,
      uploadServerImage,
      regenerateServerInviteAction,
      searchUsersAction,
      updateServerMemberRoleAction,
      updateGroupMemberRoleAction,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProvider");
  return ctx;
}
