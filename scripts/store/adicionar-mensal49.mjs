#!/usr/bin/env node
// Adiciona o mensal de R$49,90 (br.com.niksai.app.mensal.49) ao precos-alvo.json.
//
// Ele calcula o preço-alvo de cada país a partir do mensal que já está no arquivo,
// na mesma proporção do Brasil. Exemplo: se o "mensal" do arquivo é o de R$39,90,
// cada país recebe o alvo do mensal × 49,90 ÷ 39,90 (+25%).
//
// Uso (na raiz do projeto):
//   node scripts/store/adicionar-mensal49.mjs                 # mostra o que vai entrar, não grava
//   node scripts/store/adicionar-mensal49.mjs --gravar        # grava no precos-alvo.json (faz backup antes)
// Opções: --arquivo caminho/precos-alvo.json   --base mensal (chave do produto usado como base)

import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const ARQUIVO = opt('--arquivo') || join(AQUI, 'precos-alvo.json');
const BASE = opt('--base') || 'mensal';
const GRAVAR = args.includes('--gravar');

const NOVA_CHAVE = 'mensal49';
const NOVO_PRODUTO = 'br.com.niksai.app.mensal.49';
const PRECO_NOVO_BRL = 49.90;

// Preço no Brasil de cada mensal que existe hoje (para saber a proporção).
const PRECO_BRL = {
  'br.com.niksai.app.mensal.39': 39.90,
  'br.com.niksai.app.mensal.v2': 59.90,
  'br.com.niksai.app.mensal.notrial': 29.90,
};

const alvo = JSON.parse(readFileSync(ARQUIVO, 'utf8'));
const produtoBase = alvo.produtos?.[BASE];
if (!produtoBase) {
  console.error(`Não achei o produto "${BASE}" em ${ARQUIVO}. Produtos: ${Object.keys(alvo.produtos || {}).join(', ')}`);
  process.exit(1);
}
const precoBaseBRL = PRECO_BRL[produtoBase];
if (!precoBaseBRL) {
  console.error(`Não sei o preço em reais de ${produtoBase}. Adicione em PRECO_BRL no topo do script.`);
  process.exit(1);
}
const fator = PRECO_NOVO_BRL / precoBaseBRL;
console.log(`Base: "${BASE}" (${produtoBase}, R$${precoBaseBRL}) → fator ${fator.toFixed(4)}\n`);

alvo.produtos[NOVA_CHAVE] = NOVO_PRODUTO;
let comAlvo = 0, semAlvo = 0;
for (const p of alvo.precos) {
  if (p.territorio === 'BRA') continue; // o Brasil já está em R$49,90 e o outro script nunca mexe nele
  const base = Number(p[BASE]);
  if (!Number.isFinite(base) || base <= 0) { semAlvo++; console.log(`  ${p.territorio} sem "${BASE}" — fica sem alvo (será pulado)`); continue; }
  p[NOVA_CHAVE] = Math.round(base * fator * 100) / 100;
  comAlvo++;
  console.log(`  ${p.territorio} ${String(p.pais).padEnd(24)} ${p.moeda} ${base} → ${p[NOVA_CHAVE]}`);
}
console.log(`\n${comAlvo} país(es) com alvo, ${semAlvo} sem.`);

if (GRAVAR) {
  copyFileSync(ARQUIVO, ARQUIVO + '.bak');
  writeFileSync(ARQUIVO, JSON.stringify(alvo, null, 2) + '\n');
  console.log(`Gravado em ${ARQUIVO} (backup em ${ARQUIVO}.bak).`);
} else {
  console.log('Nada gravado. Rode com --gravar para valer.');
}
