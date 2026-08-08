export interface HealthInfo {
  ok: boolean;
  db: "mysql" | "memory";
  dbError: string | null;
  name: string;
  time: number;
}

export type ServerVisibility = "link" | "public";

export interface ServerInfo {
  id: number;
  name: string;
  description: string;
  icon_color: string;
  cooldown_seconds: number;
  visibility: ServerVisibility;
  owner_id: number | null; // null = admin-created
  created_at: string;
  channel_count: number;
}

export interface ServerDetail extends ServerInfo {
  channels: ChannelInfo[];
}

export interface ChannelInfo {
  id: number;
  server_id: number;
  name: string;
  topic: string;
  created_at: string;
}

export interface ReplySnapshot {
  id: number;
  display_name: string;
  is_anon: boolean;
  content: string;
  created_at: string;
}

export interface Message {
  id: number;
  channel_id: number;
  sender_id: string;
  display_name: string;
  is_anon: boolean;
  content: string;
  reply_to: number | null;
  reply: ReplySnapshot | null;
  created_at: string;
  edited_at: string | null;
  mine: boolean;
}

export interface MessagePage {
  messages: Message[];
  hasMore: boolean;
}

export interface PaymentRecord {
  id: number;
  name: string;
  email: string;
  card_brand: string;
  card_last4: string;
  expiry: string;
  amount: number;
  status: string;
  ip: string;
  created_at: string;
}

export interface VisitRecord {
  id: number;
  session_id: string;
  ip: string;
  country: string;
  region: string;
  city: string;
  user_agent: string;
  platform: string;
  path: string;
  created_at: string;
}

export interface TrackingInfo {
  session_id: string;
  ip: string;
  location: { country: string; region: string; city: string };
  user_agent: string;
  visits: VisitRecord[];
}

export interface AdminMe {
  username: string;
}

// A registered user account (open registration).
export interface UserMe {
  id: number;
  username: string;
}

export interface Stats {
  servers: number;
  channels: number;
  messages: number;
  payments: number;
  users: number;
}
