-- 1 when the session was issued to a request from a VPN, hosting or datacenter network (server/vpn.js): longer
-- new-player chat limits for a guest, and double weight for its chat offences.
ALTER TABLE sessions ADD COLUMN vpn INTEGER NOT NULL DEFAULT 0;
