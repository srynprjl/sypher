export interface HealthInfo {
  ok: boolean;
  db: "mysql" | "memory";
  dbError: string | null;
  name: string;
  time: number;
}

export type ServerVisibility = "link" | "public" | "all";

export interface ServerInfo {
  id: string; // uuid (legacy numeric ids are strings too)
  name: string;
  description: string;
  welcome_text: string;
  icon_color: string;
  cooldown_seconds: number;
  visibility: ServerVisibility;
  owner_id: number | null; // null = admin-created
  created_at: string;
  channel_count: number;
}

export interface ServerDetail extends ServerInfo {
  channels: ChannelInfo[];
  member_count: number;
}

export interface ChannelInfo {
  id: number;
  server_id: string;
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

// Media attached to a message. Files are stored server-side (UPLOAD_DIR env or
// ./uploads) and referenced by URL — only metadata travels with the message.
export interface Attachment {
  url: string;
  name: string;
  size: number;
  mime: string;
  kind: "image" | "audio" | "video" | "file";
}

export interface Message {
  id: number;
  channel_id: number;
  sender_id: string;
  display_name: string;
  is_anon: boolean;
  content: string;
  attachment: Attachment | null;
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
  plan: string;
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

// A registered account (open registration). Admins are users with role
// "admin" — one login for everyone.
export interface UserMe {
  id: number;
  username: string;
  role: "user" | "admin";
}

export interface Stats {
  servers: number;
  channels: number;
  messages: number;
  payments: number;
  users: number;
}

export const PLANS = [
  { id: "boost", label: "Boost", price: 499, monthly: true, blurb: "A glowing profile ring, custom accent color, and priority room." },
  { id: "premium", label: "Premium", price: 999, monthly: true, blurb: "Everything in Boost, plus larger uploads, animated emotes and early access." },
  { id: "legend", label: "Legend", price: 9999, monthly: false, blurb: "Lifetime membership. A forever badge, custom banner and a founder profile." },
] as const;
