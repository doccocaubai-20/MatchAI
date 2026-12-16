const verificationDocumentType = `document_type TEXT NOT NULL DEFAULT 'student_card'
 CHECK(document_type IN ('student_card','enrollment_certificate','citizen_id'))`;

export const ADD_VERIFICATION_DOCUMENT_TYPE =
  `ALTER TABLE student_verifications ADD COLUMN ${verificationDocumentType}`;

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, pw_hash TEXT NOT NULL,
 name TEXT NOT NULL, is_admin INTEGER DEFAULT 0, banned INTEGER DEFAULT 0, created INTEGER NOT NULL,
 referral_code TEXT NOT NULL UNIQUE, referrer_id TEXT REFERENCES users(id),
 plan TEXT NOT NULL DEFAULT 'basic',plan_start INTEGER NOT NULL,plan_end INTEGER NOT NULL,credits INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS profiles(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 age INTEGER NOT NULL DEFAULT 20, school TEXT DEFAULT '',area TEXT DEFAULT 'Hà Đông',
 budget_min INTEGER NOT NULL DEFAULT 1500,budget_max INTEGER NOT NULL DEFAULT 2500,
 move_days INTEGER NOT NULL DEFAULT 30, bio TEXT DEFAULT '',gender TEXT DEFAULT 'Không công khai',preferred_gender TEXT DEFAULT 'Không quan trọng',
 habits TEXT NOT NULL,tolerances TEXT NOT NULL,weights TEXT NOT NULL,
 smoking INTEGER DEFAULT 0,no_smoking INTEGER DEFAULT 1,pets INTEGER DEFAULT 0,no_pets INTEGER DEFAULT 0,
 active INTEGER NOT NULL DEFAULT 1, updated INTEGER NOT NULL,confirmed INTEGER NOT NULL,profile_complete INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 expires INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS invites(id TEXT PRIMARY KEY,from_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 to_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,status TEXT NOT NULL DEFAULT 'pending',
 created INTEGER NOT NULL,updated INTEGER NOT NULL, UNIQUE(from_id,to_id));
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS households(id TEXT PRIMARY KEY,invite_id TEXT NOT NULL UNIQUE REFERENCES invites(id) ON DELETE CASCADE,
 name TEXT NOT NULL,created INTEGER NOT NULL,archived INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS expenses(id TEXT PRIMARY KEY,household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
 author_id TEXT NOT NULL REFERENCES users(id),payer_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,
 amount INTEGER NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS agreements(id TEXT PRIMARY KEY,household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
 author_id TEXT NOT NULL REFERENCES users(id),title TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id),
 reported_id TEXT NOT NULL REFERENCES users(id),reason TEXT NOT NULL,created INTEGER NOT NULL,status TEXT DEFAULT 'open');
CREATE TABLE IF NOT EXISTS blocks(blocker_id TEXT REFERENCES users(id) ON DELETE CASCADE,blocked_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 created INTEGER NOT NULL,PRIMARY KEY(blocker_id,blocked_id));
CREATE TABLE IF NOT EXISTS plan_requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 plan TEXT NOT NULL,status TEXT DEFAULT 'pending',note TEXT DEFAULT '',created INTEGER NOT NULL,updated INTEGER NOT NULL, credit_to_apply INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS rewards(id TEXT PRIMARY KEY,referrer_id TEXT NOT NULL REFERENCES users(id),
 referred_id TEXT NOT NULL UNIQUE REFERENCES users(id),status TEXT NOT NULL DEFAULT 'pending',
 amount INTEGER NOT NULL DEFAULT 10000,created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS credit_ledger(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 amount INTEGER NOT NULL,reason TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_invites_to ON invites(to_id,created);
CREATE INDEX IF NOT EXISTS idx_messages_invite ON messages(invite_id,created);
CREATE INDEX IF NOT EXISTS idx_profile_fresh ON profiles(active,confirmed);
CREATE TABLE IF NOT EXISTS support_tickets(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 category TEXT NOT NULL,title TEXT NOT NULL,body TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'open',
 created INTEGER NOT NULL,updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS support_replies(id TEXT PRIMARY KEY,ticket_id TEXT NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
 sender_id TEXT NOT NULL REFERENCES users(id),body TEXT NOT NULL,created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON support_tickets(user_id,created);
CREATE TABLE IF NOT EXISTS student_verifications(
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 school TEXT NOT NULL,
 ${verificationDocumentType},
 status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','expired')),
 image BLOB,
 created INTEGER NOT NULL,
 reviewed INTEGER,
 reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
 CHECK((status='pending' AND image IS NOT NULL) OR (status!='pending' AND image IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_student_verifications_status ON student_verifications(status,created);
CREATE TABLE IF NOT EXISTS saved_profiles (
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 profile_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created INTEGER NOT NULL,
 PRIMARY KEY(user_id,profile_id)
);
CREATE TABLE IF NOT EXISTS message_reads (
 invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
 PRIMARY KEY(invite_id,user_id)
);
CREATE TABLE IF NOT EXISTS meetings (
 id TEXT PRIMARY KEY,
 invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
 proposer_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 starts_at INTEGER NOT NULL,
 location TEXT NOT NULL,
 note TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('pending','confirmed','declined','cancelled')),
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_meetings_invite ON meetings(invite_id,starts_at);
CREATE TABLE IF NOT EXISTS ai_usage (
 day INTEGER NOT NULL,
 user_id TEXT NOT NULL,
 requests INTEGER NOT NULL,
 PRIMARY KEY(day,user_id)
);
CREATE TABLE IF NOT EXISTS lifestyle_answers (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 answers TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS profile_hometowns (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 hometown TEXT NOT NULL,
 search_text TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS google_accounts (
 subject TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS google_auth_requests (
 state_hash TEXT PRIMARY KEY,
 browser_hash TEXT NOT NULL,
 session_hash TEXT NOT NULL,
 verifier TEXT NOT NULL,
 nonce TEXT NOT NULL,
 intent TEXT NOT NULL,
 referral TEXT NOT NULL,
 expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_auth_expiry ON google_auth_requests(expires);
CREATE TABLE IF NOT EXISTS room_listings (
 id TEXT PRIMARY KEY,
 user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
 kind TEXT NOT NULL CHECK(kind IN ('has-room','seek-together')),
 title TEXT NOT NULL,
 area TEXT NOT NULL,
 price INTEGER NOT NULL,
 slots INTEGER NOT NULL,
 move_in TEXT NOT NULL,
 description TEXT NOT NULL,
 search_text TEXT NOT NULL,
 open INTEGER NOT NULL DEFAULT 1,
 updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_room_listings_open ON room_listings(open,updated);
CREATE TABLE IF NOT EXISTS room_listing_invites (
 invite_id TEXT PRIMARY KEY REFERENCES invites(id) ON DELETE CASCADE,
 listing_title TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS ai_events(
 id TEXT PRIMARY KEY,
 task TEXT NOT NULL,
 source TEXT NOT NULL,
 ok INTEGER NOT NULL,
 latency_ms INTEGER NOT NULL,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_ai_events_task ON ai_events(task,created);
CREATE TABLE IF NOT EXISTS events(
 id TEXT PRIMARY KEY,
 user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
 name TEXT NOT NULL,
 ref_id TEXT,
 area TEXT,
 created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_name_created ON events(name,created);
CREATE TABLE IF NOT EXISTS move_ins(
 household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 move_in_date TEXT NOT NULL,
 created INTEGER NOT NULL,
 PRIMARY KEY(household_id, user_id)
);
CREATE TABLE IF NOT EXISTS invite_feedback(
 invite_id TEXT PRIMARY KEY REFERENCES invites(id) ON DELETE CASCADE,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 reasons TEXT NOT NULL,
 created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS risk_flags(
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('listing','message','profile')),
  ref_id TEXT NOT NULL,
  level TEXT NOT NULL CHECK(level IN ('low','medium','high')),
  reasons TEXT NOT NULL,
  source TEXT NOT NULL,
  reviewed INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_risk_flags_ref ON risk_flags(kind, ref_id);
CREATE INDEX IF NOT EXISTS idx_risk_flags_reviewed ON risk_flags(reviewed, created);
CREATE TABLE IF NOT EXISTS simulations(
  id TEXT PRIMARY KEY,
  invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  items TEXT NOT NULL,
  result TEXT,
  source TEXT,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_simulations_invite ON simulations(invite_id,created);
CREATE TABLE IF NOT EXISTS simulation_answers(
  simulation_id TEXT NOT NULL REFERENCES simulations(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  answers TEXT NOT NULL,
  created INTEGER NOT NULL,
  PRIMARY KEY(simulation_id, user_id)
);
CREATE TABLE IF NOT EXISTS agreement_docs(
  id TEXT PRIMARY KEY,
  invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
  clauses TEXT NOT NULL,
  version INTEGER NOT NULL,
  source TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_agreement_docs_invite ON agreement_docs(invite_id, updated);
CREATE TABLE IF NOT EXISTS agreement_signatures(
  doc_id TEXT NOT NULL REFERENCES agreement_docs(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  signed_at INTEGER NOT NULL,
  PRIMARY KEY(doc_id, user_id)
);
CREATE TABLE IF NOT EXISTS assistant_actions(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_assistant_actions_user ON assistant_actions(user_id, expires);
CREATE TABLE IF NOT EXISTS assistant_searches(
  id TEXT PRIMARY KEY,
  session_hash TEXT NOT NULL REFERENCES sessions(token_hash) ON DELETE CASCADE,
  profile_ids TEXT NOT NULL,
  expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assistant_searches_expiry ON assistant_searches(expires);
CREATE TABLE IF NOT EXISTS email_tokens(
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK(purpose IN ('verify','reset')),
  expires INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_email_tokens_user ON email_tokens(user_id, purpose, created);
CREATE TABLE IF NOT EXISTS room_listing_specs(
  listing_id TEXT PRIMARY KEY REFERENCES room_listings(id) ON DELETE CASCADE,
  listing_type TEXT NOT NULL DEFAULT 'roommate' CHECK(listing_type IN ('roommate','full-room','sublease')),
  deposit INTEGER,
  electric_price TEXT NOT NULL DEFAULT '',
  water_price TEXT NOT NULL DEFAULT '',
  service_fee INTEGER,
  area_m2 INTEGER,
  room_style TEXT NOT NULL DEFAULT '',
  private_bathroom INTEGER,
  amenities TEXT NOT NULL DEFAULT '[]',
  house_rules TEXT NOT NULL DEFAULT '[]',
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pass_items(
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('furniture','appliance','kitchen','study','decor','other')),
  condition TEXT NOT NULL CHECK(condition IN ('like-new','good','used','free')),
  price INTEGER NOT NULL,
  original_price INTEGER,
  area TEXT NOT NULL,
  pickup_note TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL,
  search_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'available' CHECK(status IN ('available','reserved','sold')),
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pass_items_status ON pass_items(status, updated);
CREATE INDEX IF NOT EXISTS idx_pass_items_user ON pass_items(user_id, created);
CREATE TABLE IF NOT EXISTS pass_inquiries(
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES pass_items(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pass_inquiries_item ON pass_inquiries(item_id, created);
CREATE TABLE IF NOT EXISTS media_photos(
  id TEXT PRIMARY KEY,
  owner_type TEXT NOT NULL CHECK(owner_type IN ('listing','pass')),
  owner_id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  data BLOB NOT NULL,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_media_photos_owner ON media_photos(owner_type, owner_id, created);
CREATE TABLE IF NOT EXISTS household_checkins(
  id TEXT PRIMARY KEY,
  household_id TEXT NOT NULL REFERENCES households(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('day7','day30','change')),
  status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','resolved')),
  trigger_note TEXT NOT NULL DEFAULT '',
  summary TEXT,
  proposals TEXT,
  source TEXT,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_household_checkins_house ON household_checkins(household_id, created);
CREATE TABLE IF NOT EXISTS household_checkin_answers(
  checkin_id TEXT NOT NULL REFERENCES household_checkins(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  mood INTEGER NOT NULL CHECK(mood BETWEEN 1 AND 5),
  issues TEXT NOT NULL DEFAULT '[]',
  note TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  PRIMARY KEY(checkin_id, user_id)
);
CREATE TABLE IF NOT EXISTS household_join_codes(
  code TEXT PRIMARY KEY,
  creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  room_name TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  expires INTEGER NOT NULL,
  used_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  household_id TEXT REFERENCES households(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_household_join_creator ON household_join_codes(creator_id, created);
CREATE TABLE IF NOT EXISTS pilot_access_codes(
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT 'Hà Đông',
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
  expires INTEGER,
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pilot_access_codes_active ON pilot_access_codes(active, created);
CREATE TABLE IF NOT EXISTS pilot_participants(
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  access_code_id TEXT NOT NULL REFERENCES pilot_access_codes(id),
  consent_status TEXT NOT NULL CHECK(consent_status IN ('accepted','declined','withdrawn')),
  consent_at INTEGER NOT NULL,
  first_accepted_at INTEGER,
  withdrawn_at INTEGER,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pilot_participants_consent ON pilot_participants(consent_status, updated);
CREATE TABLE IF NOT EXISTS pilot_profiles(
  user_id TEXT PRIMARY KEY REFERENCES pilot_participants(user_id) ON DELETE CASCADE,
  housing_status TEXT NOT NULL CHECK(housing_status IN ('has_room','need_room','flexible')),
  move_in_days INTEGER NOT NULL CHECK(move_in_days BETWEEN 0 AND 365),
  budget_min INTEGER NOT NULL CHECK(budget_min >= 300),
  budget_max INTEGER NOT NULL CHECK(budget_max >= budget_min AND budget_max <= 30000),
  area TEXT NOT NULL DEFAULT 'Hà Đông' CHECK(area IN ('Hà Đông','Thanh Xuân','Cầu Giấy')),
  habits TEXT NOT NULL,
  tolerances TEXT NOT NULL,
  gender TEXT NOT NULL DEFAULT 'Không công khai' CHECK(gender IN ('Nam','Nữ','Khác','Không công khai')),
  preferred_gender TEXT NOT NULL DEFAULT 'Không quan trọng' CHECK(preferred_gender IN ('Nam','Nữ','Khác','Không quan trọng')),
  smoking INTEGER NOT NULL DEFAULT 0 CHECK(smoking IN (0,1)),
  no_smoking INTEGER NOT NULL DEFAULT 0 CHECK(no_smoking IN (0,1)),
  pets INTEGER NOT NULL DEFAULT 0 CHECK(pets IN (0,1)),
  no_pets INTEGER NOT NULL DEFAULT 0 CHECK(no_pets IN (0,1)),
  must_have_note TEXT NOT NULL DEFAULT '',
  school TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  profile_complete INTEGER NOT NULL DEFAULT 1 CHECK(profile_complete IN (0,1)),
  completed_at INTEGER NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pilot_profiles_area ON pilot_profiles(area, updated);
CREATE TABLE IF NOT EXISTS pilot_matches(
  id TEXT PRIMARY KEY,
  participant_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  fit_points TEXT NOT NULL CHECK(length(trim(fit_points)) > 0),
  difference_notes TEXT NOT NULL CHECK(length(trim(difference_notes)) > 0),
  suggested_question TEXT NOT NULL CHECK(length(trim(suggested_question)) > 0),
  admin_note TEXT NOT NULL DEFAULT '',
  display_order INTEGER NOT NULL DEFAULT 1 CHECK(display_order BETWEEN 1 AND 20),
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  CHECK(participant_id <> candidate_id),
  UNIQUE(participant_id, candidate_id)
);
CREATE INDEX IF NOT EXISTS idx_pilot_matches_participant ON pilot_matches(participant_id, display_order, created);
CREATE INDEX IF NOT EXISTS idx_pilot_matches_candidate ON pilot_matches(candidate_id, created);
CREATE TABLE IF NOT EXISTS pilot_ab_assignments(
  user_id TEXT PRIMARY KEY REFERENCES pilot_participants(user_id) ON DELETE CASCADE,
  variant TEXT NOT NULL CHECK(variant IN ('A','B')),
  assigned_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pilot_ab_variant ON pilot_ab_assignments(variant, assigned_at);
CREATE TABLE IF NOT EXISTS pilot_shortage_notes(
  user_id TEXT PRIMARY KEY REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  reason TEXT NOT NULL CHECK(length(trim(reason)) > 0),
  updated_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS pilot_invites(
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL UNIQUE REFERENCES pilot_matches(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  recipient_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','accepted','declined')),
  sender_reason TEXT NOT NULL DEFAULT '',
  explanation_understanding TEXT CHECK(
    explanation_understanding IS NULL OR
    explanation_understanding IN ('very_clear','somewhat_clear','not_clear','not_applicable')
  ),
  recipient_reason TEXT NOT NULL DEFAULT '',
  created INTEGER NOT NULL,
  responded_at INTEGER,
  updated INTEGER NOT NULL,
  CHECK(sender_id <> recipient_id)
);
CREATE INDEX IF NOT EXISTS idx_pilot_invites_sender ON pilot_invites(sender_id, created);
CREATE INDEX IF NOT EXISTS idx_pilot_invites_recipient ON pilot_invites(recipient_id, status, created);
CREATE TABLE IF NOT EXISTS pilot_skips(
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL UNIQUE REFERENCES pilot_matches(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  candidate_id TEXT NOT NULL REFERENCES pilot_profiles(user_id) ON DELETE CASCADE,
  reason TEXT NOT NULL DEFAULT '',
  explanation_understanding TEXT CHECK(
    explanation_understanding IS NULL OR
    explanation_understanding IN ('very_clear','somewhat_clear','not_clear','not_applicable')
  ),
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  CHECK(user_id <> candidate_id)
);
CREATE INDEX IF NOT EXISTS idx_pilot_skips_user ON pilot_skips(user_id, created);
CREATE TABLE IF NOT EXISTS pilot_events(
  id TEXT PRIMARY KEY,
  event_name TEXT NOT NULL CHECK(length(trim(event_name)) > 0),
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  access_code_id TEXT REFERENCES pilot_access_codes(id) ON DELETE SET NULL,
  metadata TEXT NOT NULL DEFAULT '{}',
  created INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_pilot_events_name ON pilot_events(event_name, created);
CREATE INDEX IF NOT EXISTS idx_pilot_events_user ON pilot_events(user_id, created);
`;
