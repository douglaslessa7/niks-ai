#!/usr/bin/env python3
"""Relatório de uso do app (Mixpanel, projeto NIKS AI 4009822).

Uso:
  python3 scripts/relatorio-uso.py                  # últimos 14 dias completos (até ontem)
  python3 scripts/relatorio-uso.py --dias 7
  python3 scripts/relatorio-uso.py --ate 2026-11-29
  python3 scripts/relatorio-uso.py --sem-baixar     # usa só o que já está em .data/mixpanel/

Credenciais: MIXPANEL_SA_USER / MIXPANEL_SA_SECRET no .env (service account de leitura).
Dados brutos: .data/mixpanel/ (fora do git). Saída: docs/relatorio-uso-AAAA-MM-DD.md.

Regras:
- Dias no horário de Brasília (UTC−3). O Mixpanel devolve o horário em UTC.
- Usuária = $user_id; sem ele, o $device_id ligado a uma conta (Simplified ID Merge: o
  aparelho anônimo vira a conta que fez login nele primeiro); sem conta, o distinct_id.
  Os eventos do servidor do Superwall (`$superwallalias:…`) são ligados pela super
  property `superwall_alias` (1.66+).
- Fora: qualquer usuária com algum evento `usuario_interno = true`, perfil interno, ou
  e-mail de EMAILS_INTERNOS (lib/mixpanel/perfil.ts).
- Versão com o tracking novo: a 1ª versão em que `usuario_interno` aparece nos eventos.
  As métricas de onboarding, paywall, recursos, telas, grupos e erros usam só eventos dessa
  versão em diante. Volume e retenção usam todas as versões.
"""

from __future__ import annotations

import argparse
import collections as C
import datetime as dt
import gzip
import json
import re
import statistics
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent / "relatorio_uso"))
import baixar  # noqa: E402

RAIZ = Path(__file__).resolve().parents[1]
PASTA = RAIZ / ".data" / "mixpanel"
BRT = dt.timezone(dt.timedelta(hours=-3))

# Eventos do servidor do Superwall (integração Superwall → Mixpanel)
SW_EVENTOS = {
    "Subscription Start", "Subscription Cancelled", "Renewal", "Refund", "Subscription Expired",
    "Product Change", "Billing Issue", "Subscription Uncancelled", "Subscription Paused",
    "Non Renewing Purchase",
}
IGNORAR = {"Test Event", "teste_mixpanel_simulador", "$identify", "$create_alias", "$merge"}

PROPS = (
    "screen_name", "pathname", "aba", "modo", "step_number", "step_name", "paywall_name",
    "variant_id", "placement", "motivo", "com_trial", "contexto", "erro", "error", "origem",
    "tipo", "resultado", "etapa", "tela", "nome", "mensagem", "periodo", "product_id", "status",
    "fonte", "numero", "conversa", "qual", "escolha", "caminho",
)


def ver_tupla(v):
    try:
        return tuple(int(x) for x in str(v).split("."))
    except ValueError:
        return (0,)


def dia_brt(t_ms: int) -> dt.date:
    return dt.datetime.fromtimestamp(t_ms / 1000, BRT).date()


DIAS_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]


def dia_fmt(d: dt.date) -> str:
    return f"{DIAS_SEMANA[d.weekday()]} {d.strftime('%d/%m')}"


def pct(a, b, casas=1):
    return "—" if not b else f"{100 * a / b:.{casas}f}%"


def tabela(cab, linhas):
    out = ["| " + " | ".join(cab) + " |", "|" + "|".join("---" for _ in cab) + "|"]
    for l in linhas:
        out.append("| " + " | ".join(str(x) for x in l) + " |")
    return "\n".join(out)


# ─────────────────────────────────────────────────────────────── carga ──

class Ev:
    __slots__ = ("t", "d", "n", "v", "plano", "interno", "uid", "dev", "alias", "p", "u")

    def __init__(self, t, d, n, p):
        self.t, self.d, self.n = t, d, n
        self.v = p.get("app_version")
        self.plano = p.get("plano")
        self.interno = p.get("usuario_interno")
        uid = p.get("$user_id")
        self.uid = uid if uid and not str(uid).startswith("$superwallalias:") else None
        dev = p.get("$device_id")
        if not dev and d.startswith("$device:"):
            dev = d[8:]
        self.dev = dev
        a = p.get("superwall_alias")
        self.alias = a.lower() if isinstance(a, str) and a else None
        self.p = {k: (None if p[k] == "<null>" else p[k]) for k in PROPS if k in p}
        self.u = None


def carregar(inicio: dt.date, fim: dt.date) -> list[Ev]:
    evs = []
    dia = inicio
    while dia <= fim + dt.timedelta(days=1):  # dia UTC seguinte fecha o dia de Brasília
        arq = PASTA / f"eventos-{dia.isoformat()}.json.gz"
        if arq.exists():
            with gzip.open(arq) as f:
                for t, d, n, p in json.load(f):
                    if n in IGNORAR or str(d).startswith("teste-"):
                        continue
                    if inicio <= dia_brt(t) <= fim:
                        evs.append(Ev(t, d, n, p))
        elif dia <= fim:
            print(f"aviso: falta {arq.name}", file=sys.stderr)
        dia += dt.timedelta(days=1)
    evs.sort(key=lambda e: e.t)
    return evs


def emails_internos() -> set[str]:
    txt = (RAIZ / "lib/mixpanel/perfil.ts").read_text()
    m = re.search(r"EMAILS_INTERNOS[^=]*=\s*\[(.*?)\]", txt, re.S)
    return {s.lower() for s in re.findall(r"'([^']+)'", m.group(1))} if m else set()


def resolver_identidades(evs: list[Ev]):
    dev_user: dict[str, str] = {}
    for e in evs:  # em ordem de tempo: o aparelho fica com a 1ª conta vista nele
        if e.uid and e.dev and e.dev not in dev_user:
            dev_user[e.dev] = e.uid

    def canon(uid, dev, d):
        if uid:
            return uid
        if dev and dev in dev_user:
            return dev_user[dev]
        return dev and f"$device:{dev}" or d

    alias_user: dict[str, str] = {}
    for e in evs:
        if e.n in SW_EVENTOS:
            continue
        e.u = canon(e.uid, e.dev, e.d)
        if e.alias and e.alias not in alias_user:
            alias_user[e.alias] = e.u
    sem_dono = 0
    for e in evs:
        if e.n in SW_EVENTOS:
            u = alias_user.get(e.d.lower())
            if not u:
                sem_dono += 1
            e.u = u or e.d
    return canon, sem_dono


def screen_names():
    """SCREEN_NAMES de useScreenTracking.ts, com a seção (comentário) de cada uma."""
    txt = (RAIZ / "lib/mixpanel/useScreenTracking.ts").read_text()
    bloco = txt.split("const SCREEN_NAMES", 1)[1].split("};", 1)[0]
    secao, out = "", []
    for linha in bloco.splitlines():
        s = linha.strip()
        if s.startswith("//") and len(s) > 3 and not s.startswith("// Câmera"):
            secao = s[2:].strip().split("(")[0].split("—")[0].strip()
            if "Onboarding" in s:
                secao = s[2:].split("(")[0].strip()
        m = re.match(r"'([^']+)':\s*'([^']+)'", s)
        if m:
            out.append((secao, m.group(1), m.group(2)))
    return out


# ───────────────────────────────────────────────────────────── relatório ──

def gerar(evs: list[Ev], inicio, fim, sem_dono_sw: int) -> str:
    md: list[str] = []
    hoje = dt.date.today()

    # --- exclusão de internas
    internos_email = emails_internos()
    with gzip.open(PASTA / "perfis.json.gz") as f:
        perfis = json.load(f)
    internas = set()
    for e in evs:
        if e.interno is True:
            internas.add(e.u)
    n_perfis_int = 0
    for pf in perfis:
        d = pf["d"]
        if (pf.get("email") or "").lower() in internos_email or pf.get("interno") is True:
            n_perfis_int += 1
            internas.add(d)
    total_users = {e.u for e in evs}
    evs = [e for e in evs if e.u not in internas]

    # --- versões
    por_versao = C.defaultdict(lambda: {"ini": None, "fim": None, "ev": 0, "us": set(), "interno_prop": 0})
    for e in evs:
        r = por_versao[e.v]
        d = dia_brt(e.t)
        r["ini"] = min(r["ini"] or d, d)
        r["fim"] = max(r["fim"] or d, d)
        r["ev"] += 1
        r["us"].add(e.u)
        if e.interno is not None:
            r["interno_prop"] += 1
    candidatas = sorted((ver_tupla(v), v) for v, r in por_versao.items() if v and r["interno_prop"] >= 50)
    v_nova = candidatas[0][1] if candidatas else None
    vt_nova = ver_tupla(v_nova) if v_nova else (999,)
    nova = lambda e: e.v is not None and ver_tupla(e.v) >= vt_nova  # noqa: E731
    # dia em que a versão nova passou a ter >= 100 usuárias
    us_dia_nova = C.defaultdict(set)
    for e in evs:
        if nova(e):
            us_dia_nova[dia_brt(e.t)].add(e.u)
    dia_loja = next((d for d in sorted(us_dia_nova) if len(us_dia_nova[d]) >= 100), None)
    primeiro_nova = min((e.t for e in evs if nova(e)), default=None)

    ev_nova = [e for e in evs if nova(e)]
    users_nova = {e.u for e in ev_nova if e.n not in SW_EVENTOS}

    # índices
    by_user = C.defaultdict(list)
    for e in evs:
        by_user[e.u].append(e)
    nome_cnt = C.Counter(e.n for e in ev_nova)
    nome_cnt_velha = C.Counter(e.n for e in evs if not nova(e))

    md.append(f"# Relatório de uso — {hoje.isoformat()}\n")
    md.append(
        f"Período: **{inicio.strftime('%d/%m')} a {fim.strftime('%d/%m/%Y')}** (horário de Brasília). "
        f"Fonte: Mixpanel NIKS AI (4009822) via JQL. Gerado por `scripts/relatorio-uso.py`.\n"
    )
    md.append(
        f"- Usuárias no período (após exclusões): **{len({e.u for e in evs if e.n not in SW_EVENTOS}):,}** · "
        f"eventos: {len(evs):,}\n"
        f"- Excluídas como internas: {len(internas & total_users)} usuárias "
        f"(`usuario_interno = true` em algum evento, ou perfil interno/e-mail de `EMAILS_INTERNOS`: {n_perfis_int} perfis)\n"
        f"- Eventos de assinatura do Superwall sem usuária ligada (sem `superwall_alias` correspondente): {sem_dono_sw}\n"
    )

    # ── versões
    md.append("## Versões\n")
    linhas = []
    for v, r in sorted(por_versao.items(), key=lambda x: ver_tupla(x[0]) if x[0] else (0,)):
        if r["ev"] < 50:
            continue
        linhas.append([v or "(sem versão)", r["ini"].strftime("%d/%m"), r["fim"].strftime("%d/%m"),
                       f"{len(r['us']):,}", f"{r['ev']:,}", "sim" if r["interno_prop"] >= 50 else "não"])
    md.append(tabela(["app_version", "1º dia", "último dia", "usuárias", "eventos", "tracking novo"], linhas))
    if v_nova:
        pn = dt.datetime.fromtimestamp(primeiro_nova / 1000, BRT)
        md.append(
            f"\n**Tracking novo = {v_nova}+.** 1º evento em {pn.strftime('%d/%m %H:%M')}; "
            f"passou de 100 usuárias/dia em **{dia_loja.strftime('%d/%m') if dia_loja else '—'}** (chegada na loja). "
            f"Usuárias na {v_nova}+: **{len(users_nova):,}**. As seções C a G e I usam só eventos dessa versão em diante.\n"
        )

    # ── A) volume
    md.append("## A) Volume por dia\n")
    linhas, poucos = [], []
    por_dia = C.defaultdict(list)
    for e in evs:
        if e.n not in SW_EVENTOS:
            por_dia[dia_brt(e.t)].append(e)
    dia = inicio
    while dia <= fim:
        de = por_dia.get(dia, [])
        if 0 < len({e.u for e in de}) < 20:
            poucos.append((dia, len({e.u for e in de})))
        elif de:
            us = {e.u for e in de}
            novas = {e.u for e in de if e.n == "first_open"}
            sess = sum(1 for e in de if e.n == "app_opened")
            us_n = {e.u for e in de if nova(e)}
            linhas.append([dia_fmt(dia), f"{len(us):,}", f"{len(novas):,}", f"{sess:,}",
                           f"{len(us_n):,}"])
        dia += dt.timedelta(days=1)
    md.append(tabela(["dia", "usuárias únicas", "novas (first_open)", "sessões (app_opened)", f"na {v_nova}+"], linhas))
    if poucos:
        md.append(f"\nAntes de {linhas[0][0] if linhas else '—'}: {len(poucos)} dia(s) com menos de 20 usuárias "
                  f"({', '.join(d.strftime('%d/%m') for d, _ in poucos)}; builds antigas/testes) e o resto sem eventos — "
                  f"o projeto só recebe o app de verdade a partir daí. "
                  f"`first_open` só existe a partir da {v_nova}: antes, a coluna \"novas\" fica em 0.")
    md.append("")

    # ── B) primeira sessão
    md.append(f"## B) Primeira sessão ({v_nova}+)\n")
    RUIDO = {"first_open", "app_opened", "onboarding_step_completed", "onboarding_step_viewed",
             "avaliacao_onboarding", "notif_permissao"} | SW_EVENTOS

    def rotulo(e):
        if e.n == "Screen Viewed":
            return f"tela: {e.p.get('screen_name')}"
        if e.n == "bv_tela_vista":
            return f"bv: {e.p.get('nome') or e.p.get('tela') or e.p.get('numero')}"
        return e.n

    primeiras = []
    for u, lst in by_user.items():
        fo = next((i for i, e in enumerate(lst) if e.n == "first_open" and nova(e)), None)
        if fo is None:
            continue
        sess = [lst[fo]]
        for e in lst[fo + 1:]:
            if e.n == "app_opened" and e.p.get("origem") == "foreground":
                break
            if e.t - sess[-1].t > 30 * 60 * 1000:
                break
            sess.append(e)
        primeiras.append(sess)
    np_ = len(primeiras)
    if np_:
        alcance, posicao, prox = C.Counter(), C.defaultdict(list), C.Counter()
        fins = C.Counter()
        for s in primeiras:
            vistos = set()
            passos = [e for e in s if e.n not in RUIDO]
            for i, e in enumerate(passos):
                r = rotulo(e)
                if r not in vistos:
                    vistos.add(r)
                    alcance[r] += 1
                    posicao[r].append(i + 1)
            if passos:
                prox[rotulo(passos[0])] += 1
            telas = [e for e in s if e.n in ("Screen Viewed", "bv_tela_vista")]
            fins[rotulo(telas[-1]) if telas else
                 (f"(nenhuma tela; último evento {rotulo(passos[-1])})" if passos else "(só first_open)")] += 1
        dur = [(s[-1].t - s[0].t) / 60000 for s in primeiras]
        ntel = [sum(1 for e in s if e.n == "Screen Viewed") for s in primeiras]
        md.append(
            f"{np_:,} usuárias com `first_open` na {v_nova}+. Primeira sessão = do `first_open` até um `app_opened` de volta "
            f"ou 30 min sem eventos. Duração mediana **{statistics.median(dur):.1f} min**, "
            f"mediana de **{statistics.median(ntel):.0f} telas**. Telas do onboarding aparecem pelo `Screen Viewed` "
            f"(o `onboarding_step_*` é duplicado e fica de fora).\n"
        )
        md.append("**15 eventos/telas mais alcançados na 1ª sessão** (ordenados pela posição mediana)\n")
        top = alcance.most_common(15)
        top.sort(key=lambda kv: statistics.median(posicao[kv[0]]))
        md.append(tabela(["#", "evento / tela", "usuárias", "% das novas", "posição mediana"],
                         [[i + 1, k, f"{c:,}", pct(c, np_), f"{statistics.median(posicao[k]):.0f}"]
                          for i, (k, c) in enumerate(top)]))
        md.append(f"\nPrimeira coisa depois do `first_open`: " + ", ".join(
            f"{k} ({pct(c, np_)})" for k, c in prox.most_common(3)) + ".\n")
        md.append("**Onde a 1ª sessão termina** (última tela vista)\n")
        md.append(tabela(["última tela", "usuárias", "%"],
                         [[k, f"{c:,}", pct(c, np_)] for k, c in fins.most_common(15)]))
        md.append("")

    # ── C) funil do onboarding
    md.append(f"## C) Funil do onboarding ({v_nova}+)\n")
    inicio_ob = {}
    for e in ev_nova:
        if e.n == "onboarding_started" and e.u not in inicio_ob:
            inicio_ob[e.u] = e.t
    passos_nome = C.defaultdict(C.Counter)
    alcancou = C.defaultdict(set)
    for e in evs:
        t0 = inicio_ob.get(e.u)
        # o passo 1 (Abertura) dispara antes do onboarding_started: tolera 10 min
        if t0 is None or e.t < t0 - 10 * 60 * 1000:
            continue
        if e.n == "onboarding_step_viewed":
            sn = e.p.get("step_number")
            if isinstance(sn, (int, float)) and sn > 0:
                passos_nome[int(sn)][e.p.get("step_name")] += 1
                alcancou[("step", int(sn))].add(e.u)
        elif e.n in ("paywall_viewed", "transaction_started", "signup_completed", "onboarding_completed"):
            alcancou[e.n].add(e.u)
        elif e.n in ("purchase_completed", "trial_started"):
            alcancou["compra"].add(e.u)
    etapas = [("onboarding_started", set(inicio_ob))]
    antes_pw = [sn for sn in sorted(passos_nome) if sn <= 30]
    depois_pw = [sn for sn in sorted(passos_nome) if sn > 30]  # 31 = Criar Conta (depois da compra)
    nome_passo = lambda sn: f"{sn}. {passos_nome[sn].most_common(1)[0][0]}"  # noqa: E731
    for sn in antes_pw:
        etapas.append((nome_passo(sn), alcancou[("step", sn)]))
    etapas += [("paywall_viewed", alcancou["paywall_viewed"]),
               ("transaction_started", alcancou["transaction_started"]),
               ("purchase_completed ou trial_started", alcancou["compra"])]
    etapas += [(nome_passo(sn), alcancou[("step", sn)]) for sn in depois_pw]
    etapas += [("signup_completed", alcancou["signup_completed"]),
               ("onboarding_completed", alcancou["onboarding_completed"])]
    base = len(etapas[0][1])
    linhas, quedas = [], []
    for i, (nome, us) in enumerate(etapas):
        ant = len(etapas[i - 1][1]) if i else len(us)
        perda = ant - len(us)
        linhas.append([nome, f"{len(us):,}", pct(len(us), base), pct(len(us), ant) if i else "—"])
        if i:
            quedas.append((perda, nome, etapas[i - 1][0], ant))
    md.append(
        f"Base: usuárias com `onboarding_started` na {v_nova}+; cada etapa conta quem teve o evento depois do início "
        f"(10 min de tolerância: o passo 1 dispara antes do `onboarding_started`). Passos condicionais (ex.: 23) não aparecem.\n"
    )
    md.append(tabela(["etapa", "usuárias", "% do início", "% da etapa anterior"], linhas))
    md.append("\n**3 maiores quedas (usuárias perdidas entre etapas seguidas)**\n")
    for perda, nome, antes, ant in sorted(quedas, reverse=True)[:3]:
        md.append(f"- **{antes} → {nome}**: −{perda:,} ({pct(perda, ant)} de quem chegou em {antes})")
    md.append("")

    # ── D) paywall
    md.append(f"## D) Paywall ({v_nova}+)\n")
    pv = [e for e in ev_nova if e.n == "paywall_viewed"]
    pc = [e for e in ev_nova if e.n == "paywall_closed"]
    compras = [e for e in ev_nova if e.n == "purchase_completed"]
    trials = [e for e in ev_nova if e.n == "trial_started"]
    md.append(f"- `paywall_viewed`: **{len(pv):,}** views de **{len({e.u for e in pv}):,}** usuárias "
              f"({len(pv) / max(1, len({e.u for e in pv})):.1f} por usuária)")
    md.append(f"- `transaction_started`: {sum(1 for e in ev_nova if e.n == 'transaction_started'):,} · "
              f"`transaction_abandoned`: {sum(1 for e in ev_nova if e.n == 'transaction_abandoned'):,} · "
              f"`transaction_failed`: {sum(1 for e in ev_nova if e.n == 'transaction_failed'):,}")
    ct = sum(1 for e in compras if e.p.get("com_trial") is True)
    md.append(f"- `purchase_completed`: **{len(compras):,}** ({len({e.u for e in compras}):,} usuárias) · "
              f"**com_trial = {pct(ct, len(compras))}** ({ct}) · `trial_started`: {len(trials)}")
    sw_start = [e for e in evs if e.n == "Subscription Start" and dia_brt(e.t) >= (dia_loja or inicio)]
    sw_lig = [e for e in sw_start if not e.u.startswith("$superwallalias")]
    app_compra = [e for e in evs if e.n == "purchase_completed" and dia_brt(e.t) >= (dia_loja or inicio)]
    md.append(f"- Conferência com o servidor desde {(dia_loja or inicio).strftime('%d/%m')}: `Subscription Start` (Superwall) "
              f"**{len(sw_start)}** × `purchase_completed` no app (todas as versões) **{len(app_compra)}**; "
              f"{len(sw_lig)} dos `Subscription Start` ligados a uma usuária pelo `superwall_alias`")
    vpu = C.Counter(e.u for e in pv)
    vals = sorted(vpu.values())
    if vals:
        md.append(f"- Views por usuária: mediana {statistics.median(vals):.0f}, "
                  f"{pct(sum(1 for v in vals if v >= 3), len(vals))} viram 3+ vezes, "
                  f"{pct(sum(1 for v in vals if v >= 10), len(vals))} viram 10+ vezes")
    pl = C.Counter(e.p.get("placement") for e in pv)
    md.append("- Por placement: " + ", ".join(f"`{k}` {c:,}" for k, c in pl.most_common(6)) + "\n")
    mot = C.Counter(e.p.get("motivo") for e in pc)
    md.append("**paywall_closed por motivo**\n")
    md.append(tabela(["motivo", "fechamentos", "%"], [[k, f"{c:,}", pct(c, len(pc))] for k, c in mot.most_common()]))

    def conv_por(chave):
        vi, tr, co = C.defaultdict(set), C.defaultdict(set), C.defaultdict(set)
        nv = C.Counter()
        for e in ev_nova:
            k = e.p.get(chave)
            if e.n == "paywall_viewed":
                vi[k].add(e.u)
                nv[k] += 1
            elif e.n == "transaction_started":
                tr[k].add(e.u)
            elif e.n == "purchase_completed":
                co[k].add(e.u)
        return [[k if k is not None else "(vazio)", f"{nv[k]:,}", f"{len(vi[k]):,}", f"{len(tr[k] & vi[k]):,}",
                 f"{len(co[k] & vi[k]):,}", pct(len(co[k] & vi[k]), len(vi[k]), 2)]
                for k in sorted(vi, key=lambda k: -len(vi[k]))]

    cab = ["views", "usuárias", "abriram a compra", "compraram", "conversão"]
    md.append("\n**Conversão por paywall_name** (usuárias que viram → compraram nesse paywall)\n")
    md.append(tabela(["paywall_name"] + cab, conv_por("paywall_name")))
    md.append("\n**Conversão por variant_id**\n")
    md.append(tabela(["variant_id"] + cab, conv_por("variant_id")))
    md.append("")

    # ── E) recursos
    ativas = {e.u for e in ev_nova if e.n == "Screen Viewed" and e.p.get("aba") is True}
    md.append(f"## E) Recursos ({v_nova}+)\n")
    md.append(
        f"Usuárias ativas = viram pelo menos uma aba do app (Home, Rotina, Produtos, Chat, Grupos, Perfil) na {v_nova}+: "
        f"**{len(ativas):,}** (de {len(users_nova):,} na versão; o resto ficou no onboarding/paywall). "
        f"Só usos dessas usuárias.\n"
    )
    RECURSOS = [
        ("Scan de pele no app", lambda e: e.n == "scan_completed" and e.p.get("contexto") == "app"),
        ("Rotina: skincare_iniciado", lambda e: e.n == "skincare_iniciado"),
        ("Rotina: skincare_concluido", lambda e: e.n == "skincare_concluido"),
        ("Rotina: rotina_passo_marcado", lambda e: e.n == "rotina_passo_marcado"),
        ("Rotina: editou (rotina_editada)", lambda e: e.n == "rotina_editada"),
        ("Chat (chat_mensagem_enviada)", lambda e: e.n == "chat_mensagem_enviada"),
        ("Scanner de produto (product_scan_completed)", lambda e: e.n == "product_scan_completed"),
        ("Montar rotina em lote (lote_enviado)", lambda e: e.n == "lote_enviado"),
        ("SOS espinha (sos_iniciado)", lambda e: e.n == "sos_iniciado"),
        ("Evolução: progresso_visto", lambda e: e.n == "progresso_visto"),
        ("Evolução: conquistas_visto", lambda e: e.n == "conquistas_visto"),
        ("Evolução: caminhada_visto", lambda e: e.n == "caminhada_visto"),
        ("Carta do dia (carta_do_dia_vista)", lambda e: e.n == "carta_do_dia_vista"),
        ("Carta raspada (carta_raspada)", lambda e: e.n == "carta_raspada"),
        ("Dica do dia (dica_do_dia_vista)", lambda e: e.n == "dica_do_dia_vista"),
        ("Story (share_story_aberto)", lambda e: e.n == "share_story_aberto"),
        ("Story (share_story_concluido)", lambda e: e.n == "share_story_concluido"),
        ("Grupos (qualquer ação)", lambda e: e.n in ("grupo_criado", "entrar_com_codigo", "convite_aceito",
                                                      "convite_enviado", "checkin_feito", "compartilhado")),
        ("Refeição (food_scan_completed)", lambda e: e.n == "food_scan_completed"),
    ]
    linhas = []
    for nome, f in RECURSOS:
        cnt = C.Counter(e.u for e in ev_nova if e.u in ativas and f(e))
        tot = sum(cnt.values())
        linhas.append((len(cnt), nome, tot))
    linhas.sort(key=lambda x: (-x[0], -x[2]))
    md.append(tabela(["recurso", "usuárias", "% das ativas", "usos", "média por quem usou"],
                     [[n, f"{u:,}", pct(u, len(ativas)), f"{t:,}", f"{t / u:.1f}" if u else "—"] for u, n, t in linhas]))
    abas = C.Counter()
    for e in ev_nova:
        if e.n == "Screen Viewed" and e.p.get("aba") is True:
            abas[(e.p.get("screen_name"), e.u)] += 1
    au = C.Counter(k[0] for k in abas)
    for nm in ("lote_enviado", "product_scan_completed", "scan_completed"):
        og = C.Counter((e.p.get("origem") or e.p.get("contexto")) for e in ev_nova if e.n == nm and e.u in ativas)
        if og:
            md.append(f"\n`{nm}` por origem: " + ", ".join(f"{k}: {c}" for k, c in og.most_common()))
    md.append("\n**Abas vistas** (usuárias ativas): " + " · ".join(f"{k} {pct(c, len(ativas))}" for k, c in au.most_common()) + "\n")

    # ── F) telas
    md.append(f"## F) Telas — Screen Viewed ({v_nova}+)\n")
    tel_u, tel_n = C.defaultdict(set), C.Counter()
    for e in ev_nova:
        if e.n == "Screen Viewed":
            s = e.p.get("screen_name")
            tel_u[s].add(e.u)
            tel_n[s] += 1
    ordem = sorted(tel_u, key=lambda s: -len(tel_u[s]))
    md.append("**20 mais acessadas**\n")
    md.append(tabela(["#", "tela", "usuárias", "views"],
                     [[i + 1, s, f"{len(tel_u[s]):,}", f"{tel_n[s]:,}"] for i, s in enumerate(ordem[:20])]))
    md.append("\n**20 menos acessadas** (com pelo menos 1 acesso)\n")
    menos = ordem[-20:][::-1]
    md.append(tabela(["tela", "usuárias", "views"], [[s, f"{len(tel_u[s]):,}", f"{tel_n[s]:,}"] for s in menos]))
    mapa = screen_names()
    zeradas = C.defaultdict(list)
    for secao, path, nome in mapa:
        if nome not in tel_u:
            zeradas[secao].append(nome)
    md.append("\n**Telas com zero acessos** (lista de `SCREEN_NAMES`)\n")
    for secao, nomes in zeradas.items():
        extra = " — esperado: fora do caminho atual" if "fora do caminho" in secao else ""
        md.append(f"- *{secao}*{extra}: {', '.join(nomes)}")
    sem_nome = [s for s in tel_u if s and str(s).startswith("/")]
    if sem_nome:
        md.append(f"- Rotas sem nome no `SCREEN_NAMES` (vão com o pathname): {', '.join(sorted(sem_nome))}")
    md.append("")

    # ── G) grupos
    md.append(f"## G) Grupos ({v_nova}+, usuárias ativas = {len(ativas):,})\n")
    linhas = []
    for nome, nomes in [("viu a aba Grupos", None), ("criou grupo (grupo_criado)", {"grupo_criado"}),
                        ("entrou com código (entrar_com_codigo)", {"entrar_com_codigo"}),
                        ("aceitou convite (convite_aceito)", {"convite_aceito"}),
                        ("entrou com código OU convite", {"entrar_com_codigo", "convite_aceito"}),
                        ("código no onboarding (codigo_digitado)", {"codigo_digitado"}),
                        ("enviou convite (convite_enviado)", {"convite_enviado"}),
                        ("fez check-in (checkin_feito)", {"checkin_feito"}),
                        ("compartilhou no grupo (compartilhado)", {"compartilhado"})]:
        if nomes is None:
            sel = [e for e in ev_nova if e.n == "Screen Viewed" and e.p.get("screen_name") == "Grupos" and e.p.get("aba")]
        else:
            sel = [e for e in ev_nova if e.n in nomes]
        us = {e.u for e in sel} & ativas
        linhas.append([nome, f"{len(us):,}", pct(len(us), len(ativas)), f"{sum(1 for e in sel if e.u in ativas):,}"])
    md.append(tabela(["ação", "usuárias", "% das ativas", "eventos"], linhas))
    ec = C.Counter(e.p.get("resultado") for e in ev_nova if e.n in ("entrar_com_codigo", "codigo_digitado"))
    if ec:
        md.append("\nResultado do código: " + ", ".join(f"{k}: {c}" for k, c in ec.most_common()))
    md.append("")

    # ── H) retenção
    md.append("## H) Retenção por turma (todas as versões)\n")
    pagantes = set()
    for e in evs:
        if e.plano in ("trial", "pago") or e.n in ("purchase_completed", "trial_started") or \
                (e.n == "Subscription Start" and not e.u.startswith("$superwallalias")):
            pagantes.add(e.u)
    abre = C.defaultdict(set)
    fo_dia = {}
    for e in evs:
        if e.n == "first_open" and e.u not in fo_dia:
            fo_dia[e.u] = dia_brt(e.t)
        if e.n == "app_opened":
            abre[e.u].add(dia_brt(e.t))
    turmas = C.defaultdict(list)
    for u, d in fo_dia.items():
        turmas[d].append(u)
    linhas = []
    for d in sorted(turmas):
        row = [d.strftime("%d/%m")]
        for grupo in (True, False):
            us = [u for u in turmas[d] if (u in pagantes) == grupo]
            row.append(f"{len(us):,}")
            for k in (1, 3, 7):
                alvo = d + dt.timedelta(days=k)
                row.append(pct(sum(1 for u in us if alvo in abre[u]), len(us), 0) if alvo <= fim else "—")
        linhas.append(row)
    md.append(
        "Turma = dia do `first_open`. Dn = abriu o app (`app_opened`) exatamente no n-ésimo dia depois. "
        "Pagante = plano `trial`/`pago` em algum evento, `purchase_completed`/`trial_started` ou `Subscription Start` ligado. "
        "\"—\" = o dia ainda não chegou.\n"
    )
    md.append(tabela(["turma", "pagantes", "D1", "D3", "D7", "não pagantes", "D1", "D3", "D7"], linhas))
    md.append("")

    # ── I) erros
    md.append(f"## I) Erros ({v_nova}+)\n")
    cnt = C.Counter()
    for e in ev_nova:
        cnt[(e.n, e.p.get("contexto"))] += 1
    linhas = []
    for ctx in sorted({k[1] for k in cnt if k[0] in ("scan_completed", "scan_failed")}, key=str):
        f_, ok = cnt[("scan_failed", ctx)], cnt[("scan_completed", ctx)]
        linhas.append([f"scan_failed (contexto={ctx})", f_, f_ + ok, pct(f_, f_ + ok)])
    n = lambda nome: nome_cnt[nome]  # noqa: E731
    linhas.append(["product_scan_failed", n("product_scan_failed"), n("product_scan_failed") + n("product_scan_completed"),
                   pct(n("product_scan_failed"), n("product_scan_failed") + n("product_scan_completed"))])
    linhas.append(["food_scan_failed", n("food_scan_failed"), n("food_scan_failed") + n("food_scan_completed"),
                   pct(n("food_scan_failed"), n("food_scan_failed") + n("food_scan_completed"))])
    le = [e for e in ev_nova if e.n == "lote_erro"]
    tent = n("lote_enviado") + sum(1 for e in le if e.p.get("etapa") in ("envio", "teto_do_dia"))
    linhas.append(["lote_erro (tentativa = enviado + erro antes do envio)", len(le), tent, pct(len(le), tent)])
    linhas.append(["sos_erro", n("sos_erro"), n("sos_erro") + n("sos_resultado"), pct(n("sos_erro"), n("sos_erro") + n("sos_resultado"))])
    cr = [e for e in ev_nova if e.n == "chat_resposta_recebida"]
    cre = [e for e in cr if e.p.get("erro") not in (None, "", "null")]
    linhas.append(["chat_resposta_recebida com erro", len(cre), len(cr), pct(len(cre), len(cr))])
    linhas.append(["transaction_failed", n("transaction_failed"), n("transaction_started"), pct(n("transaction_failed"), n("transaction_started"))])
    linhas.append(["scan_nao_salvo (sobre scans do app)", n("scan_nao_salvo"), cnt[("scan_completed", "app")],
                   pct(n("scan_nao_salvo"), cnt[("scan_completed", "app")])])
    md.append(tabela(["erro", "volume", "tentativas", "%"], linhas))
    et = [e for e in ev_nova if e.n == "erro_tela"]
    viu_rotina = {e.u for e in ev_nova if e.n == "Screen Viewed" and e.p.get("screen_name") == "Protocolo"}
    et_u = {e.u for e in et}
    md.append(
        f"\n**erro_tela**: {len(et):,} eventos de {len(et_u):,} usuárias "
        f"({pct(len(et_u), len(ativas))} das ativas; {pct(len(et_u & viu_rotina), len(viu_rotina))} de quem abriu a aba Rotina). "
        f"Total de todas as versões no período: {sum(1 for e in evs if e.n == 'erro_tela'):,} eventos de "
        f"{len({e.u for e in evs if e.n == 'erro_tela'})} usuárias. "
        f"Os 3 maiores volumes por usuária: {', '.join(f'{c:,}' for _, c in C.Counter(e.u for e in et).most_common(3))} "
        f"(o ErrorBoundary dispara em loop).\n"
    )
    ag = C.Counter((e.p.get("tela"), e.p.get("nome"), (e.p.get("mensagem") or "")[:70]) for e in et)
    md.append(tabela(["tela", "erro", "mensagem", "eventos", "usuárias"],
                     [[t, nm, m, f"{c:,}", f"{len({e.u for e in et if (e.p.get('tela'), e.p.get('nome'), (e.p.get('mensagem') or '')[:70]) == (t, nm, m)}):,}"]
                      for (t, nm, m), c in ag.most_common(8)]))
    if cre:
        md.append("\nErros do chat: " + ", ".join(f"{k}: {c}" for k, c in C.Counter(e.p.get("erro") for e in cre).most_common()))
    sf = C.Counter((e.p.get("contexto"), str(e.p.get("error"))[:60]) for e in ev_nova if e.n == "scan_failed")
    if sf:
        md.append("\nMotivos do scan_failed: " + "; ".join(f"{c}× {k[0]}: {k[1]}" for k, c in sf.most_common(5)))
    se = C.Counter(e.p.get("motivo") for e in ev_nova if e.n == "sos_erro")
    if se:
        md.append("\nMotivos do sos_erro: " + ", ".join(f"{k}: {c}" for k, c in se.most_common()))
    md.append("")

    # ── eventos zerados
    # ── J) compra → conta (meta: > 99%)
    md.append("## J) Compra → conta (pós-compra)\n")
    por_alias = C.defaultdict(list)
    for e in evs:
        if e.alias and nova(e) and e.n in ("purchase_completed", "compra_confirmada", "signup_completed",
                                           "Screen Viewed", "pos_compra_retomado", "pos_compra_lembrete_aberto"):
            por_alias[e.alias].append(e)
    etapas = C.Counter()
    retomadas = C.Counter()
    for a, l in por_alias.items():
        t0 = next((x.t for x in l if x.n in ("purchase_completed", "compra_confirmada")), None)
        if t0 is None:
            continue
        depois = [x for x in l if x.t >= t0]
        if any(x.n == "signup_completed" for x in depois):
            etapas["criou conta"] += 1
            continue
        pcs = [x.p.get("screen_name") or "" for x in depois if x.n == "Screen Viewed"]
        pcs = [s for s in pcs if s.startswith("Pós-compra") or s == "Criar Conta"]
        etapas[f"parou em: {pcs[-1] if pcs else '(sem tela)'}"] += 1
    for e in evs:
        if e.n == "pos_compra_retomado" and nova(e):
            retomadas[(e.p.get("origem") or "abertura")] += 1
    total = sum(etapas.values())
    if total:
        md.append(f"Compradoras na {v_nova}+ (por `superwall_alias`): **{total}** · criaram conta: "
                  f"**{pct(etapas['criou conta'], total)}** (meta: > 99%).\n")
        md.append(tabela(["etapa", "compradoras", "%"], [[k, v, pct(v, total)] for k, v in etapas.most_common(12)]))
    lemb = sum(1 for e in evs if e.n == "pos_compra_lembrete_aberto" and nova(e))
    agend = sum(1 for e in evs if e.n == "pos_compra_lembrete_agendado" and nova(e))
    md.append(f"\nRetomadas no meio do pós-compra: {sum(retomadas.values())} "
              f"({', '.join(f'{k}: {v}' for k, v in retomadas.items()) or '—'}) · lembretes agendados: {agend} · abertos: {lemb}\n")

    md.append(f"## Eventos do plano zerados na {v_nova}+\n")
    plano_txt = (RAIZ / "docs/tracking-plan.md").read_text()
    # só as tabelas de eventos (a seção "Perfil" lista propriedades, não eventos)
    plano_txt = plano_txt.split("\n## Eventos\n", 1)[-1].split("\n## Eventos de assinatura", 1)[0]
    evs_plano = []
    for l in plano_txt.splitlines():
        if not l.startswith("| `"):
            continue
        cel = l.split("|")[1]
        if "~~" in cel:
            continue
        nomes = re.findall(r"`([a-zA-Z_ ]+)`", cel)
        if nomes:
            pref = nomes[0].rsplit("_", 1)[0] if len(nomes) > 1 else ""
            for nm in nomes:
                evs_plano.append(nm if not nm.startswith("_") else pref + nm)
    TELA_DO_EVENTO = {
        "share_story_concluido": "Story - Adesivo", "share_story_aberto": "Story - Colagem",
        "share_salvo_galeria": "Story - Adesivo", "progresso_visto": "Seu Progresso",
        "conquistas_visto": "Suas Conquistas", "caminhada_visto": "Sua Caminhada",
        "dica_do_dia_vista": "Dica do Dia", "convite_enviado": "Convidar para o Grupo",
        "checkin_feito": "Check-in", "sos_iniciado": "SOS Espinha - Câmera", "sos_resultado": "SOS Espinha - Resultado",
        "lote_iniciado": "Montar Rotina - Câmera", "skincare_iniciado": "Skincare (lista)",
        "skincare_concluido": "Skincare (sessão)",
        "chat_mensagem_enviada": "NIKS Chat", "chat_aberto": "NIKS Chat", "food_scan_completed": "Resultado da Refeição",
        "nome_alterado": "Definir Nome", "foto_perfil_alterada": "Ajustar Foto", "horario_rotina_alterado": "Alarme",
        "coupon_viewed": "Cupom", "login_viewed": "Login", "codigo_tela_vista": "Código do Grupo",
        "resultado_visto": "Resultado do Scan (relatório)",
        "product_resultado_visto": "Resultado do Produto", "carta_do_dia_vista": "Carta",
    }
    sem_trial = not any(e.p.get("com_trial") is True for e in compras)
    linhas = []
    for nm in dict.fromkeys(evs_plano):
        if nome_cnt[nm] > 0:
            continue
        tela = TELA_DO_EVENTO.get(nm)
        vistas = len(tel_u.get(tela, ())) if tela else None
        if nm == "trial_started" and sem_trial:
            diag = "nenhuma compra com teste grátis (`com_trial` sempre false) — oferta, não tracking"
        elif nm == "rotina_passo_marcado":
            diag = "fora do caminho do skincare desde as regras v2 (tracking-plan) — esperado"
        elif tela and vistas:
            diag = f"⚠️ tela \"{tela}\" vista por {vistas} usuárias — conferir tracking"
        elif tela:
            diag = f"tela \"{tela}\" sem acessos — falta de uso"
        else:
            diag = "evento raro/condicional (sem tela de referência)"
        linhas.append([f"`{nm}`", f"{nome_cnt_velha[nm]:,}", diag])
    md.append(tabela(["evento", "nas versões antigas", "diagnóstico automático"], linhas))
    conhecidos = set(evs_plano) | SW_EVENTOS | {"Screen Viewed"}
    fora = [(n, c) for n, c in nome_cnt.most_common() if n not in conhecidos and not n.startswith("$")]
    if fora:
        md.append(f"\n**Eventos na {v_nova}+ que não estão no tracking-plan:** "
                  + ", ".join(f"`{n}` ({c:,})" for n, c in fora))
    md.append("")
    return "\n".join(md)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dias", type=int, default=14)
    ap.add_argument("--ate", type=dt.date.fromisoformat, default=None, help="último dia (Brasília); padrão: ontem")
    ap.add_argument("--sem-baixar", action="store_true")
    ap.add_argument("--saida", default=None)
    a = ap.parse_args()
    hoje_brt = dt.datetime.now(BRT).date()
    fim = a.ate or hoje_brt - dt.timedelta(days=1)
    inicio = fim - dt.timedelta(days=a.dias - 1)
    if not a.sem_baixar:
        baixar.baixar(inicio, min(fim + dt.timedelta(days=1), dt.datetime.now(dt.timezone.utc).date()))
    print("carregando…", file=sys.stderr)
    evs = carregar(inicio, fim)
    _, sem_dono = resolver_identidades(evs)
    md = gerar(evs, inicio, fim, sem_dono)
    saida = Path(a.saida) if a.saida else RAIZ / "docs" / f"relatorio-uso-{dt.date.today().isoformat()}.md"
    saida.write_text(md)
    print(f"salvo em {saida.relative_to(RAIZ) if saida.resolve().is_relative_to(RAIZ) else saida}", file=sys.stderr)


if __name__ == "__main__":
    main()
