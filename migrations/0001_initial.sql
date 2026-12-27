CREATE TABLE accounts (
  email TEXT PRIMARY KEY,
  plan INTEGER NOT NULL DEFAULT 0 CHECK(plan IN (0,10,100)),
  domain TEXT UNIQUE,
  domain_id TEXT,
  verified INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE otp (email TEXT PRIMARY KEY, digest TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE sessions (digest TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email), expires INTEGER NOT NULL);
CREATE TABLE orders (id TEXT PRIMARY KEY, email TEXT NOT NULL REFERENCES accounts(email), plan INTEGER NOT NULL);
CREATE TABLE codes (
  id TEXT PRIMARY KEY,
  owner TEXT NOT NULL REFERENCES accounts(email),
  origin TEXT NOT NULL,
  target TEXT NOT NULL,
  color TEXT NOT NULL,
  logo TEXT NOT NULL,
  created INTEGER NOT NULL,
  checked INTEGER NOT NULL,
  unsafe INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX owner_idx ON codes(owner);
CREATE INDEX checked_idx ON codes(checked);
CREATE TABLE scans (
  code TEXT NOT NULL REFERENCES codes(id),
  day TEXT NOT NULL,
  country TEXT NOT NULL,
  hits INTEGER NOT NULL,
  PRIMARY KEY(code,day,country)
);
CREATE TABLE quotas (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, expires INTEGER NOT NULL);
CREATE TABLE reports (id INTEGER PRIMARY KEY, link TEXT NOT NULL, reason TEXT NOT NULL, created INTEGER NOT NULL);
