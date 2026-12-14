export interface Profile {
  id: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  about: string;
  gender: 'male' | 'female' | null;
  last_seen: string;
  created_at: string;
}

export type ChatType = 'direct' | 'group';

export interface Chat {
  id: string;
  type: ChatType;
  name: string | null;
  avatar_url: string | null;
  created_by: string | null;
  last_message_at: string | null;
  created_at: string;
}

export interface ChatMember {
  chat_id: string;
  user_id: string;
  role: 'member' | 'admin';
  muted: boolean;
  pinned: boolean;
  archived: boolean;
  joined_at: string;
}

export type MessageType = 'text' | 'image' | 'video' | 'document' | 'voice' | 'system';

export interface Message {
  id: string;
  chat_id: string;
  sender_id: string;
  type: MessageType;
  content: string;
  media_url: string | null;
  media_meta: Record<string, unknown>;
  reply_to: string | null;
  forwarded_from: string | null;
  starred_by: string[];
  edited_at: string | null;
  deleted_for_everyone: boolean;
  created_at: string;
}

export interface MessageReceipt {
  message_id: string;
  user_id: string;
  status: 'delivered' | 'read';
  updated_at: string;
}

export type CallType = 'audio' | 'video';
export type CallStatus = 'completed' | 'missed' | 'declined' | 'failed';

export interface CallLog {
  id: string;
  caller_id: string;
  callee_id: string;
  type: CallType;
  direction: 'incoming' | 'outgoing';
  status: CallStatus;
  duration: number;
  started_at: string;
  ended_at: string | null;
}

export interface StatusRow {
  id: string;
  user_id: string;
  type: 'text' | 'image';
  content: string;
  media_url: string | null;
  created_at: string;
  expires_at: string;
}

/** A chat with everything the list UI needs */
export interface ChatListItem {
  chat: Chat;
  member: ChatMember;
  other: Profile | null; // direct chats
  members: Profile[]; // all other members (groups)
  lastMessage: Message | null;
}
