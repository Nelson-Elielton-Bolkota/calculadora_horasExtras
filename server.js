/**
 * server.js — Sistema de Ponto / Cálculo de Horas Extras
 *
 * Rotas:
 *   GET  /                    → tela de lançamento (public/index.html)
 *   GET  /lista               → listagem de arquivos salvos (public/lista.html)
 *   POST /api/salvar          → salva o registro do mês em /data/{AAAA-MM}-{nome}.json
 *   GET  /api/arquivo/:nome   → devolve o conteúdo de um arquivo salvo
 *   GET  /api/lista           → devolve metadados de todos os arquivos salvos
 */

const express = require('express');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3000;
const DATA_DIR = path.join(__dirname, 'data');

// Cria a pasta /data automaticamente se não existir
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

/** Converte o nome do empregado em um slug seguro para nome de arquivo. */
function slugNome(nome) {
  return String(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '') // remove acentos
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** Garante que o nome de arquivo recebido não escapa da pasta /data. */
function nomeArquivoSeguro(nome) {
  let base = path.basename(String(nome));
  if (!base.endsWith('.json')) base += '.json';
  if (!/^[a-zA-Z0-9._-]+\.json$/.test(base)) return null;
  return base;
}

// ---------- Salvar mês ----------
app.post('/api/salvar', (req, res) => {
  const registro = req.body;

  if (!registro || typeof registro !== 'object') {
    return res.status(400).json({ erro: 'Corpo da requisição inválido.' });
  }
  if (!/^\d{4}-\d{2}$/.test(registro.mes || '')) {
    return res.status(400).json({ erro: 'Informe o Mês/Ano no formato AAAA-MM.' });
  }
  const slug = slugNome(registro.empregado || '');
  if (!slug) {
    return res.status(400).json({ erro: 'Informe o nome do empregado antes de salvar.' });
  }

  const arquivo = `${registro.mes}-${slug}.json`;
  try {
    fs.writeFileSync(path.join(DATA_DIR, arquivo), JSON.stringify(registro, null, 2), 'utf8');
    res.json({ ok: true, arquivo });
  } catch (e) {
    res.status(500).json({ erro: 'Falha ao gravar o arquivo: ' + e.message });
  }
});

// ---------- Carregar um arquivo ----------
app.get('/api/arquivo/:nome', (req, res) => {
  const arquivo = nomeArquivoSeguro(req.params.nome);
  if (!arquivo) return res.status(400).json({ erro: 'Nome de arquivo inválido.' });

  const caminho = path.join(DATA_DIR, arquivo);
  if (!fs.existsSync(caminho)) {
    return res.status(404).json({ erro: 'Arquivo não encontrado: ' + arquivo });
  }
  try {
    const conteudo = JSON.parse(fs.readFileSync(caminho, 'utf8'));
    res.json(conteudo);
  } catch (e) {
    res.status(500).json({ erro: 'Falha ao ler o arquivo: ' + e.message });
  }
});

// ---------- Listar arquivos salvos ----------
app.get('/api/lista', (req, res) => {
  try {
    const itens = fs.readdirSync(DATA_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .reverse()
      .map((f) => {
        try {
          const dados = JSON.parse(fs.readFileSync(path.join(DATA_DIR, f), 'utf8'));
          return {
            arquivo: f,
            empregado: dados.empregado || '(sem nome)',
            mes: dados.mes || '',
            horas_extras: (dados.totais && dados.totais.horas_extras) || '00:00',
            dias_trabalhados: (dados.totais && dados.totais.dias_trabalhados) || 0
          };
        } catch (e) {
          return { arquivo: f, empregado: '(arquivo inválido)', mes: '', horas_extras: '', dias_trabalhados: 0 };
        }
      });
    res.json(itens);
  } catch (e) {
    res.status(500).json({ erro: 'Falha ao listar arquivos: ' + e.message });
  }
});

// ---------- Página de listagem ----------
app.get('/lista', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'lista.html'));
});

app.listen(PORT, () => {
  console.log(`Sistema de ponto rodando em http://localhost:${PORT}`);
});
