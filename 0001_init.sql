-- MKF DIGITAL schema. Applied automatically by the Worker on first request.
CREATE TABLE IF NOT EXISTS admin_users (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  username TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS admin_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  image_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS translations (
  entity TEXT NOT NULL CHECK (entity IN ('category','portfolio','site')),
  entity_id INTEGER NOT NULL,
  lang TEXT NOT NULL CHECK (lang IN ('en','ckb','ar')),
  field TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (entity, entity_id, lang, field)
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reference TEXT NOT NULL UNIQUE,
  submission_key TEXT NOT NULL UNIQUE,
  category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  company TEXT NOT NULL,
  contact_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  email TEXT,
  description TEXT NOT NULL,
  budget TEXT CHECK (budget IN ('','lt50','50_150','150_500','gt500','open')),
  preferred_deadline TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'en',
  status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new','reviewing','quoted','approved','in_progress','completed','delivered','cancelled')),
  project_deadline TEXT,
  delivery_date TEXT,
  freelancer TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_projects_status ON projects(status);
CREATE INDEX IF NOT EXISTS idx_projects_created ON projects(created_at);
CREATE INDEX IF NOT EXISTS idx_projects_category ON projects(category_id);
-- Project attachments, deliverables and public website images
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  project_id INTEGER REFERENCES projects(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('reference','deliverable','media')),
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  storage TEXT NOT NULL CHECK (storage IN ('d1','r2')),
  parts INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_files_project ON files(project_id);
CREATE TABLE IF NOT EXISTS file_chunks (
  file_id TEXT NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (file_id, seq)
);
CREATE TABLE IF NOT EXISTS status_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_history_project ON status_history(project_id);
CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notes_project ON notes(project_id);
CREATE TABLE IF NOT EXISTS financials (
  project_id INTEGER PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
  quotation INTEGER NOT NULL DEFAULT 0 CHECK (quotation >= 0),
  agreed_price INTEGER NOT NULL DEFAULT 0 CHECK (agreed_price >= 0),
  final_payment INTEGER NOT NULL DEFAULT 0 CHECK (final_payment >= 0),
  freelancer_cost INTEGER NOT NULL DEFAULT 0 CHECK (freelancer_cost >= 0),
  expenses INTEGER NOT NULL DEFAULT 0 CHECK (expenses >= 0),
  payment_status TEXT NOT NULL DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid','partial','paid','refunded'))
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS portfolio (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  image_id TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0,1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  contact TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- Starting categories (editable or removable in the dashboard)
INSERT OR IGNORE INTO categories (id, slug, sort_order, featured) VALUES
 (1,'graphic-design',1,1),(2,'digital-marketing',2,1),(3,'web-development',3,1),(4,'video-production',4,1);
INSERT OR IGNORE INTO translations (entity, entity_id, lang, field, value) VALUES
 ('category',1,'en','name','Graphic Design'),
 ('category',1,'en','description','Brand identities and visuals that make your business recognisable.'),
 ('category',1,'en','services','Logo and brand identity
Social media designs
Print and packaging'),
 ('category',1,'ckb','name','دیزاینی گرافیک'),
 ('category',1,'ckb','description','ناسنامەی براند و دیزاین کە کارەکەت دەناسێنێت.'),
 ('category',1,'ckb','services','لۆگۆ و ناسنامەی براند
دیزاینی سۆشیاڵ میدیا
چاپ و پاکێجینگ'),
 ('category',1,'ar','name','التصميم الجرافيكي'),
 ('category',1,'ar','description','هويات بصرية وتصاميم تجعل نشاطك التجاري مميزًا.'),
 ('category',1,'ar','services','الشعار والهوية البصرية
تصاميم وسائل التواصل
المطبوعات والتغليف'),
 ('category',2,'en','name','Digital Marketing'),
 ('category',2,'en','description','Campaigns and content that reach the right audience.'),
 ('category',2,'en','services','Social media management
Paid advertising
Content strategy'),
 ('category',2,'ckb','name','بازاڕکردنی دیجیتاڵی'),
 ('category',2,'ckb','description','کەمپین و ناوەڕۆک کە دەگاتە بینەری گونجاو.'),
 ('category',2,'ckb','services','بەڕێوەبردنی سۆشیاڵ میدیا
ڕیکلامی پارەدار
پلانی ناوەڕۆک'),
 ('category',2,'ar','name','التسويق الرقمي'),
 ('category',2,'ar','description','حملات ومحتوى يصل إلى الجمهور المناسب.'),
 ('category',2,'ar','services','إدارة وسائل التواصل
الإعلانات الممولة
استراتيجية المحتوى'),
 ('category',3,'en','name','Web Development'),
 ('category',3,'en','description','Fast, modern websites and web applications.'),
 ('category',3,'en','services','Business websites
Online stores
Custom web applications'),
 ('category',3,'ckb','name','گەشەپێدانی وێب'),
 ('category',3,'ckb','description','ماڵپەڕ و ئەپی وێبی خێرا و مۆدێرن.'),
 ('category',3,'ckb','services','ماڵپەڕی کۆمپانیا
فرۆشگای ئۆنلاین
ئەپی وێبی تایبەت'),
 ('category',3,'ar','name','تطوير المواقع'),
 ('category',3,'ar','description','مواقع وتطبيقات ويب سريعة وحديثة.'),
 ('category',3,'ar','services','مواقع الشركات
المتاجر الإلكترونية
تطبيقات ويب مخصصة'),
 ('category',4,'en','name','Video Production'),
 ('category',4,'en','description','Video that tells your story clearly and professionally.'),
 ('category',4,'en','services','Promotional videos
Reels and short videos
Editing and motion graphics'),
 ('category',4,'ckb','name','بەرهەمهێنانی ڤیدیۆ'),
 ('category',4,'ckb','description','ڤیدیۆیەک کە چیرۆکەکەت بە ڕوونی و پیشەیی دەگێڕێتەوە.'),
 ('category',4,'ckb','services','ڤیدیۆی ڕیکلام
ڕیلز و ڤیدیۆی کورت
مۆنتاژ و مۆشن گرافیک'),
 ('category',4,'ar','name','إنتاج الفيديو'),
 ('category',4,'ar','description','فيديو يروي قصتك بوضوح واحترافية.'),
 ('category',4,'ar','services','فيديوهات ترويجية
ريلز ومقاطع قصيرة
المونتاج والموشن جرافيك');
INSERT OR IGNORE INTO settings (key, value) VALUES ('schema_version','1');
