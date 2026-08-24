-- Supabase için Hiqu Chat Database Schema

-- Profil tablosu (Supabase Auth users tablosu ile ilişkili)
CREATE TABLE IF NOT EXISTS profiles (
  id UUID REFERENCES auth.users(id) PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  avatar TEXT,
  banner TEXT,
  bio TEXT,
  accent_color TEXT DEFAULT '#5865F2',
  status TEXT DEFAULT 'offline',
  status_text TEXT,
  settings JSONB DEFAULT '{"theme":"dark","compact":false}'::jsonb,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Arkadaşlık tablosu
CREATE TABLE IF NOT EXISTS friendships (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id UUID REFERENCES profiles(id),
  addressee_id UUID REFERENCES profiles(id),
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(requester_id, addressee_id)
);

-- Sunucular tablosu
CREATE TABLE IF NOT EXISTS servers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  icon TEXT,
  banner TEXT,
  description TEXT,
  owner_id UUID REFERENCES profiles(id),
  invite_code TEXT UNIQUE NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Sunucu üyeleri tablosu
CREATE TABLE IF NOT EXISTS server_members (
  server_id UUID REFERENCES servers(id),
  user_id UUID REFERENCES profiles(id),
  role TEXT DEFAULT 'member',
  joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  PRIMARY KEY (server_id, user_id)
);

-- Kanallar tablosu
CREATE TABLE IF NOT EXISTS channels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  server_id UUID REFERENCES servers(id),
  name TEXT NOT NULL,
  type TEXT DEFAULT 'text',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Grup DM tablosu
CREATE TABLE IF NOT EXISTS group_dms (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  icon TEXT,
  created_by UUID REFERENCES profiles(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Grup DM üyeleri tablosu
CREATE TABLE IF NOT EXISTS group_dm_members (
  group_id UUID REFERENCES group_dms(id),
  user_id UUID REFERENCES profiles(id),
  role TEXT DEFAULT 'member',
  PRIMARY KEY (group_id, user_id)
);

-- Mesajlar tablosu
CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id UUID REFERENCES profiles(id),
  content TEXT,
  dm_recipient_id UUID REFERENCES profiles(id),
  channel_id UUID REFERENCES channels(id),
  group_dm_id UUID REFERENCES group_dms(id),
  reply_to_id UUID REFERENCES messages(id),
  embed JSONB,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  edited_at TIMESTAMP WITH TIME ZONE
);

-- Mesaj reaksiyonları tablosu
CREATE TABLE IF NOT EXISTS message_reactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id UUID REFERENCES messages(id),
  emoji TEXT NOT NULL,
  user_id UUID REFERENCES profiles(id),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  UNIQUE(message_id, emoji, user_id)
);

-- Mesaj istekleri tablosu
CREATE TABLE IF NOT EXISTS message_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id UUID REFERENCES profiles(id),
  recipient_id UUID REFERENCES profiles(id),
  content TEXT,
  status TEXT DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Sabitlenen mesajlar tablosu
CREATE TABLE IF NOT EXISTS pinned_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL,
  scope_key TEXT NOT NULL,
  message_id UUID REFERENCES messages(id),
  pinned_by UUID REFERENCES profiles(id),
  pinned_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- DM kontağı tablosu
CREATE TABLE IF NOT EXISTS dm_contacts (
  user_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  contact_id UUID REFERENCES profiles(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, contact_id)
);

-- Fix PostgREST relationship ambiguity by adding constraints
ALTER TABLE dm_contacts ADD CONSTRAINT dm_contacts_user_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE;
ALTER TABLE dm_contacts ADD CONSTRAINT dm_contacts_contact_fkey FOREIGN KEY (contact_id) REFERENCES profiles(id) ON DELETE CASCADE;

-- İndeksler
DROP INDEX IF EXISTS idx_friendships_requester;
CREATE INDEX idx_friendships_requester ON friendships(requester_id);

DROP INDEX IF EXISTS idx_friendships_addressee;
CREATE INDEX idx_friendships_addressee ON friendships(addressee_id);

DROP INDEX IF EXISTS idx_server_members_server;
CREATE INDEX idx_server_members_server ON server_members(server_id);

DROP INDEX IF EXISTS idx_server_members_user;
CREATE INDEX idx_server_members_user ON server_members(user_id);

DROP INDEX IF EXISTS idx_channels_server;
CREATE INDEX idx_channels_server ON channels(server_id);

DROP INDEX IF EXISTS idx_messages_author;
CREATE INDEX idx_messages_author ON messages(author_id);

DROP INDEX IF EXISTS idx_messages_dm_recipient;
CREATE INDEX idx_messages_dm_recipient ON messages(dm_recipient_id);

DROP INDEX IF EXISTS idx_messages_channel;
CREATE INDEX idx_messages_channel ON messages(channel_id);

DROP INDEX IF EXISTS idx_messages_group_dm;
CREATE INDEX idx_messages_group_dm ON messages(group_dm_id);

DROP INDEX IF EXISTS idx_messages_created;
CREATE INDEX idx_messages_created ON messages(created_at DESC);

DROP INDEX IF EXISTS idx_message_reactions_message;
CREATE INDEX idx_message_reactions_message ON message_reactions(message_id);

DROP INDEX IF EXISTS idx_group_dm_members_group;
CREATE INDEX idx_group_dm_members_group ON group_dm_members(group_id);

DROP INDEX IF EXISTS idx_group_dm_members_user;
CREATE INDEX idx_group_dm_members_user ON group_dm_members(user_id);

DROP INDEX IF EXISTS idx_pinned_messages_scope;
CREATE INDEX idx_pinned_messages_scope ON pinned_messages(scope, scope_key);

-- Row Level Security (RLS) politikaları - TAMAMEN KAPALI (TEST İÇİN)
ALTER TABLE profiles DISABLE ROW LEVEL SECURITY;
ALTER TABLE friendships DISABLE ROW LEVEL SECURITY;
ALTER TABLE servers DISABLE ROW LEVEL SECURITY;
ALTER TABLE server_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE channels DISABLE ROW LEVEL SECURITY;
ALTER TABLE group_dms DISABLE ROW LEVEL SECURITY;
ALTER TABLE group_dm_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE message_reactions DISABLE ROW LEVEL SECURITY;
ALTER TABLE message_requests DISABLE ROW LEVEL SECURITY;
ALTER TABLE pinned_messages DISABLE ROW LEVEL SECURITY;
ALTER TABLE dm_contacts DISABLE ROW LEVEL SECURITY;

-- Politika oluşturma KALDIRILDI - RLS kapalı olduğu için politikalara gerek yok

-- Fonksiyon: Yeni kullanıcı için profil oluştur
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO public.profiles (id, username, name)
  VALUES (
    NEW.id,
    split_part(NEW.email, '@', 1),
    COALESCE(NEW.raw_user_meta_data->>'name', split_part(NEW.email, '@', 1))
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger: Yeni kullanıcı kaydolduğunda profil oluştur
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- WebRTC Signaling Tables
CREATE TABLE IF NOT EXISTS voice_calls (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  caller_id UUID REFERENCES profiles(id) NOT NULL,
  receiver_id UUID REFERENCES profiles(id) NOT NULL,
  channel_id TEXT,
  group_dm_id UUID REFERENCES group_dms(id),
  status TEXT DEFAULT 'pending', -- pending, active, ended, rejected
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  ended_at TIMESTAMP WITH TIME ZONE
);

CREATE TABLE IF NOT EXISTS voice_call_signals (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  call_id UUID REFERENCES voice_calls(id) ON DELETE CASCADE NOT NULL,
  sender_id UUID REFERENCES profiles(id) NOT NULL,
  signal_type TEXT NOT NULL, -- offer, answer, ice-candidate
  signal_data JSONB NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Index for efficient signaling queries
CREATE INDEX IF NOT EXISTS idx_voice_call_signals_call_id ON voice_call_signals(call_id, created_at);

-- RLS Policies for voice calls
ALTER TABLE voice_calls ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can see their own calls" ON voice_calls
  FOR SELECT USING (caller_id = auth.uid() OR receiver_id = auth.uid());
CREATE POLICY "Users can create calls they initiate" ON voice_calls
  FOR INSERT WITH CHECK (caller_id = auth.uid());
CREATE POLICY "Users can update their calls" ON voice_calls
  FOR UPDATE USING (caller_id = auth.uid() OR receiver_id = auth.uid());

ALTER TABLE voice_call_signals ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can see signals for their calls" ON voice_call_signals
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM voice_calls 
      WHERE voice_calls.id = voice_call_signals.call_id 
      AND (voice_calls.caller_id = auth.uid() OR voice_calls.receiver_id = auth.uid())
    )
  );
CREATE POLICY "Users can insert signals for their calls" ON voice_call_signals
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM voice_calls 
      WHERE voice_calls.id = voice_call_signals.call_id 
      AND (voice_calls.caller_id = auth.uid() OR voice_calls.receiver_id = auth.uid())
    )
  );