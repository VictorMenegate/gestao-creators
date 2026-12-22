import type { Db } from './db.ts'

export { semear } from './semente.ts'

export function criarTabelas(db: Db) {
  db.exec(`
CREATE TABLE IF NOT EXISTS config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  carencia_dias INTEGER NOT NULL CHECK (carencia_dias BETWEEN 0 AND 90),
  minimo INTEGER NOT NULL CHECK (minimo >= 0),
  cursor_loja INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO config (id, carencia_dias, minimo) VALUES (1, 15, 10000);

CREATE TABLE IF NOT EXISTS creator (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  arroba TEXT NOT NULL UNIQUE,
  rede TEXT NOT NULL,
  nicho TEXT NOT NULL,
  seguidores INTEGER NOT NULL CHECK (seguidores >= 0),
  email TEXT, telefone TEXT, cidade TEXT, pix TEXT,
  obs TEXT NOT NULL DEFAULT '',
  etapa TEXT NOT NULL DEFAULT 'descoberta' CHECK (etapa IN ('descoberta','contato','negociacao','ativa','pausada','encerrada')),
  etapa_em TEXT NOT NULL,
  token_hash TEXT UNIQUE, token_em TEXT,
  criado_em TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS historico (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  de TEXT, para TEXT NOT NULL, motivo TEXT, em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS historico_creator ON historico(creator_id);

CREATE TABLE IF NOT EXISTS cupom (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  codigo TEXT NOT NULL,
  desconto_bp INTEGER NOT NULL CHECK (desconto_bp BETWEEN 0 AND 9000),
  inicio TEXT NOT NULL,
  fim TEXT CHECK (fim IS NULL OR fim >= inicio)
);
CREATE INDEX IF NOT EXISTS cupom_codigo ON cupom(codigo);
CREATE INDEX IF NOT EXISTS cupom_creator ON cupom(creator_id);

CREATE TABLE IF NOT EXISTS vigencia (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  inicio TEXT NOT NULL,
  taxa_bp INTEGER CHECK (taxa_bp BETWEEN 1 AND 5000),
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS vigencia_creator ON vigencia(creator_id, inicio);

CREATE TABLE IF NOT EXISTS campanha (
  id INTEGER PRIMARY KEY,
  nome TEXT NOT NULL,
  briefing TEXT NOT NULL DEFAULT '',
  inicio TEXT NOT NULL,
  fim TEXT NOT NULL CHECK (fim >= inicio)
);
CREATE TABLE IF NOT EXISTS entrega (
  id INTEGER PRIMARY KEY,
  campanha_id INTEGER NOT NULL REFERENCES campanha(id),
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  formato TEXT NOT NULL,
  prazo TEXT NOT NULL,
  cache INTEGER NOT NULL DEFAULT 0 CHECK (cache >= 0),
  status TEXT NOT NULL DEFAULT 'pendente' CHECK (status IN ('pendente','enviada','ajustes','aprovada','cancelada')),
  link TEXT, comentario TEXT, enviada_em TEXT, aprovada_em TEXT
);
CREATE INDEX IF NOT EXISTS entrega_campanha ON entrega(campanha_id);
CREATE INDEX IF NOT EXISTS entrega_creator ON entrega(creator_id);

CREATE TABLE IF NOT EXISTS venda (
  id INTEGER PRIMARY KEY,
  pedido TEXT NOT NULL UNIQUE,
  data TEXT NOT NULL,
  cliente TEXT NOT NULL, email TEXT,
  produtos INTEGER NOT NULL CHECK (produtos > 0),
  desconto INTEGER NOT NULL DEFAULT 0 CHECK (desconto >= 0 AND desconto < produtos),
  frete INTEGER NOT NULL DEFAULT 0 CHECK (frete >= 0),
  codigo TEXT,
  atribuicao TEXT NOT NULL CHECK (atribuicao IN ('atribuida','sem_cupom','desconhecido','fora_da_vigencia','compra_propria')),
  cupom_id INTEGER REFERENCES cupom(id),
  creator_id INTEGER REFERENCES creator(id),
  taxa_bp INTEGER,
  comissao INTEGER NOT NULL DEFAULT 0 CHECK (comissao >= 0),
  CHECK ((atribuicao = 'atribuida') = (creator_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS venda_creator ON venda(creator_id, data);
CREATE INDEX IF NOT EXISTS venda_data ON venda(data);
CREATE TABLE IF NOT EXISTS devolucao (
  id INTEGER PRIMARY KEY,
  externo TEXT UNIQUE,
  venda_id INTEGER NOT NULL REFERENCES venda(id),
  data TEXT NOT NULL,
  valor INTEGER NOT NULL CHECK (valor > 0)
);
CREATE INDEX IF NOT EXISTS devolucao_venda ON devolucao(venda_id);

CREATE TABLE IF NOT EXISTS lote (
  id INTEGER PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'aberto' CHECK (status IN ('aberto','pago','cancelado')),
  criado_em TEXT NOT NULL, pago_em TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS lote_um_aberto ON lote(status) WHERE status = 'aberto';
CREATE TABLE IF NOT EXISTS lote_item (
  lote_id INTEGER NOT NULL REFERENCES lote(id),
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  valor INTEGER NOT NULL CHECK (valor > 0),
  pix TEXT NOT NULL,
  devolvido_em TEXT, motivo TEXT,
  PRIMARY KEY (lote_id, creator_id)
);

CREATE TABLE IF NOT EXISTS lancamento (
  id INTEGER PRIMARY KEY,
  creator_id INTEGER NOT NULL REFERENCES creator(id),
  tipo TEXT NOT NULL,
  valor INTEGER NOT NULL,
  data TEXT NOT NULL,
  libera_em TEXT NOT NULL,
  descricao TEXT NOT NULL,
  venda_id INTEGER REFERENCES venda(id),
  devolucao_id INTEGER REFERENCES devolucao(id),
  entrega_id INTEGER REFERENCES entrega(id),
  lote_id INTEGER REFERENCES lote(id),
  criado_em TEXT NOT NULL,
  CHECK (CASE tipo
    WHEN 'comissao' THEN valor > 0 AND venda_id IS NOT NULL
    WHEN 'estorno' THEN valor < 0 AND devolucao_id IS NOT NULL
    WHEN 'cache' THEN valor > 0 AND entrega_id IS NOT NULL
    WHEN 'pagamento' THEN valor < 0 AND lote_id IS NOT NULL
    WHEN 'pagamento_devolvido' THEN valor > 0 AND lote_id IS NOT NULL
    WHEN 'ajuste' THEN valor <> 0
    ELSE 0 END)
);
CREATE INDEX IF NOT EXISTS lancamento_creator ON lancamento(creator_id, libera_em);
CREATE UNIQUE INDEX IF NOT EXISTS uma_comissao_por_venda ON lancamento(venda_id) WHERE tipo = 'comissao';
CREATE UNIQUE INDEX IF NOT EXISTS um_estorno_por_devolucao ON lancamento(devolucao_id) WHERE tipo = 'estorno';
CREATE UNIQUE INDEX IF NOT EXISTS um_cache_por_entrega ON lancamento(entrega_id) WHERE tipo = 'cache';
CREATE UNIQUE INDEX IF NOT EXISTS um_pagamento_por_lote ON lancamento(lote_id, creator_id, tipo) WHERE lote_id IS NOT NULL;

CREATE TRIGGER IF NOT EXISTS lancamento_nao_muda BEFORE UPDATE ON lancamento BEGIN SELECT RAISE(ABORT, 'lançamento é imutável'); END;
CREATE TRIGGER IF NOT EXISTS lancamento_nao_sai BEFORE DELETE ON lancamento BEGIN SELECT RAISE(ABORT, 'lançamento é imutável'); END;
CREATE TRIGGER IF NOT EXISTS vigencia_nao_muda BEFORE UPDATE ON vigencia BEGIN SELECT RAISE(ABORT, 'vigência é imutável'); END;
CREATE TRIGGER IF NOT EXISTS vigencia_nao_sai BEFORE DELETE ON vigencia BEGIN SELECT RAISE(ABORT, 'vigência é imutável'); END;
`)
}
