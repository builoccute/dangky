-- CSDL D1: dangky (7d76a17a-27ab-414d-8d89-0057eaa821ef)
-- Khởi tạo bằng lệnh: npx wrangler d1 execute dangky --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS registrations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_code TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  birth_year INTEGER NOT NULL,
  school_or_work TEXT NOT NULL,
  email TEXT NOT NULL,
  phone_zalo TEXT NOT NULL,
  province TEXT NOT NULL,
  learner_group TEXT NOT NULL,
  current_level TEXT NOT NULL,
  learning_goal TEXT NOT NULL,
  referral_source TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  transfer_content TEXT NOT NULL,
  fee_amount INTEGER NOT NULL DEFAULT 100000,
  receipt_key TEXT NOT NULL,
  receipt_mime TEXT NOT NULL,
  receipt_size INTEGER NOT NULL DEFAULT 0,
  signature_key TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reject_reason TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  approved_by TEXT NOT NULL DEFAULT '',
  approved_at TEXT NOT NULL DEFAULT '',
  rejected_at TEXT NOT NULL DEFAULT '',
  email_received_status TEXT NOT NULL DEFAULT 'pending',
  email_decision_status TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_registrations_order_code ON registrations(order_code);
CREATE INDEX IF NOT EXISTS idx_registrations_email ON registrations(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_registrations_status ON registrations(status);
CREATE INDEX IF NOT EXISTS idx_registrations_created_at ON registrations(created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  order_code TEXT NOT NULL DEFAULT '',
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_created_at ON admin_audit_logs(created_at DESC);
