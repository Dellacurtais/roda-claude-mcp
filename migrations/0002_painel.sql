CREATE TABLE logins (hash TEXT PRIMARY KEY, expira INTEGER NOT NULL);
CREATE INDEX expiracao ON logins(expira);
