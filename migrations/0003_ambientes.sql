-- Existing rooms, device keys and browser sessions stay with the original host.
ALTER TABLE salas ADD COLUMN dono TEXT NOT NULL DEFAULT 'principal';
ALTER TABLE salas ADD COLUMN equipe INTEGER NOT NULL DEFAULT 0;
ALTER TABLE acessos ADD COLUMN conta TEXT NOT NULL DEFAULT 'principal';
ALTER TABLE logins ADD COLUMN conta TEXT NOT NULL DEFAULT 'principal';
CREATE TABLE pessoas (
  id TEXT PRIMARY KEY, github TEXT UNIQUE, login TEXT NOT NULL, entrou INTEGER
);
INSERT INTO pessoas(id,login) VALUES('principal','Você');
CREATE TABLE convites (
  pessoa TEXT NOT NULL REFERENCES pessoas(id), destino TEXT NOT NULL, por TEXT NOT NULL REFERENCES pessoas(id),
  criado INTEGER NOT NULL, PRIMARY KEY(pessoa,destino)
);
CREATE INDEX convites_destino ON convites(destino);
CREATE INDEX por_conta ON acessos(conta);
CREATE INDEX minhas_salas ON salas(dono,equipe);
CREATE TRIGGER limpar_convites AFTER DELETE ON salas BEGIN
  DELETE FROM convites WHERE destino=old.id;
END;
CREATE TABLE login_github (
  hash TEXT PRIMARY KEY, navegador TEXT NOT NULL, caminho TEXT NOT NULL, expira INTEGER NOT NULL
);
CREATE INDEX fim_login_github ON login_github(expira);
CREATE TABLE configuracao_github (id INTEGER PRIMARY KEY CHECK(id=1), dados TEXT NOT NULL);
