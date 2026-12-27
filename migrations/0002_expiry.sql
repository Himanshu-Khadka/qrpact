CREATE INDEX sessions_expiry ON sessions(expires);
CREATE INDEX otp_expiry ON otp(expires);
CREATE INDEX quotas_expiry ON quotas(expires);
