"""Download dos eventos do Mixpanel (projeto NIKS AI) para .data/mixpanel/.

Por que JQL e não a Export API: o service account de leitura (papel Consumer) não tem a
permissão `download_events_csv` que a Export API (data.mixpanel.com/api/2.0/export) exige
— ela responde 403. A JQL (/api/query/jql) é liberada para esse papel e devolve os mesmos
eventos, um por um. Se o papel do service account subir (Analyst/Admin), dá para trocar.

Arquivos (fora do git — .data/ está no .gitignore):
  .data/mixpanel/eventos-AAAA-MM-DD.json.gz   lista [time_ms, distinct_id, evento, props]
  .data/mixpanel/perfis.json.gz               distinct_id, $email, usuario_interno, plano

Dias completos já baixados (mais de 2 dias atrás) são reaproveitados; os 2 mais recentes
são baixados de novo (eventos atrasados do app chegam depois).
"""

from __future__ import annotations

import base64
import datetime as dt
import gzip
import json
import os
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

PROJECT_ID = "4009822"
JQL_URL = "https://mixpanel.com/api/query/jql"
RAIZ = Path(__file__).resolve().parents[2]
PASTA = RAIZ / ".data" / "mixpanel"

# Propriedades `$…` que interessam; as demais automáticas (os, modelo, cidade…) ficam de fora
# para o arquivo não inchar. Todas as propriedades do app (sem `$`) vêm inteiras.
DOLAR_MANTER = ["$user_id", "$device_id", "$duration", "$os", "$city", "$region", "mp_country_code"]

SCRIPT_EVENTOS = """
function main() {
  var manter = %s;
  return Events({from_date: params.dia, to_date: params.dia})
    .filter(function (e) { return e.name !== '$mp_session_record'; })
    .map(function (e) {
      var p = {};
      for (var k in e.properties) {
        if ((k.charAt(0) === '$' || k.indexOf('mp_') === 0) && manter.indexOf(k) < 0) continue;
        p[k] = e.properties[k];
      }
      return [e.time, e.distinct_id, e.name, p];
    });
}
""" % json.dumps(DOLAR_MANTER)

SCRIPT_PERFIS = """
function main() {
  return People().map(function (u) {
    return {
      d: u.distinct_id,
      email: u.properties.$email || null,
      interno: u.properties.usuario_interno === undefined ? null : u.properties.usuario_interno,
      plano: u.properties.plano || null
    };
  });
}
"""


def carregar_env() -> tuple[str, str]:
    env = {}
    arq = RAIZ / ".env"
    if arq.exists():
        for linha in arq.read_text().splitlines():
            if "=" in linha and not linha.lstrip().startswith("#"):
                k, v = linha.split("=", 1)
                env[k.strip()] = v.strip().strip('"').strip("'")
    user = os.environ.get("MIXPANEL_SA_USER") or env.get("MIXPANEL_SA_USER")
    secret = os.environ.get("MIXPANEL_SA_SECRET") or env.get("MIXPANEL_SA_SECRET")
    if not user or not secret:
        sys.exit("Faltam MIXPANEL_SA_USER / MIXPANEL_SA_SECRET no .env")
    return user, secret


def jql(script: str, params: dict, auth: tuple[str, str], tentativas: int = 4) -> bytes:
    corpo = urllib.parse.urlencode({"script": script, "params": json.dumps(params)}).encode()
    token = base64.b64encode(f"{auth[0]}:{auth[1]}".encode()).decode()
    for i in range(tentativas):
        req = urllib.request.Request(
            f"{JQL_URL}?project_id={PROJECT_ID}",
            data=corpo,
            headers={"Authorization": f"Basic {token}", "Accept-Encoding": "gzip"},
        )
        try:
            with urllib.request.urlopen(req, timeout=600) as r:
                dados = r.read()
                if r.headers.get("Content-Encoding") == "gzip":
                    dados = gzip.decompress(dados)
                return dados
        except urllib.error.HTTPError as e:
            msg = e.read()[:300].decode(errors="replace")
            # 429 = limite de consultas; 5xx = instabilidade. Tenta de novo com espera.
            if e.code in (429, 500, 502, 503, 504) and i < tentativas - 1:
                espera = 30 * (i + 1)
                print(f"  HTTP {e.code}, nova tentativa em {espera}s: {msg}", file=sys.stderr)
                time.sleep(espera)
                continue
            raise SystemExit(f"JQL falhou (HTTP {e.code}): {msg}")
        except (urllib.error.URLError, TimeoutError) as e:
            if i < tentativas - 1:
                time.sleep(15)
                continue
            raise SystemExit(f"JQL falhou: {e}")
    raise SystemExit("JQL falhou")


def baixar(inicio: dt.date, fim: dt.date, forcar: bool = False) -> None:
    PASTA.mkdir(parents=True, exist_ok=True)
    auth = carregar_env()
    hoje = dt.date.today()
    dia = inicio
    while dia <= fim:
        arq = PASTA / f"eventos-{dia.isoformat()}.json.gz"
        recente = (hoje - dia).days <= 2
        if arq.exists() and not forcar and not recente:
            print(f"{dia}: já baixado")
        else:
            t0 = time.time()
            bruto = jql(SCRIPT_EVENTOS, {"dia": dia.isoformat()}, auth)
            n = bruto.count(b"],[") + 1 if len(bruto) > 2 else 0
            tmp = arq.with_suffix(".tmp")
            with gzip.open(tmp, "wb", compresslevel=6) as f:
                f.write(bruto)
            tmp.replace(arq)
            print(f"{dia}: ~{n} eventos, {len(bruto) / 1e6:.0f} MB em {time.time() - t0:.0f}s")
        dia += dt.timedelta(days=1)
    t0 = time.time()
    bruto = jql(SCRIPT_PERFIS, {}, auth)
    with gzip.open(PASTA / "perfis.json.gz", "wb") as f:
        f.write(bruto)
    print(f"perfis: {len(json.loads(bruto))} em {time.time() - t0:.0f}s")
