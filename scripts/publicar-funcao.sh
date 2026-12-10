#!/bin/zsh
# Publica UMA Edge Function seguindo a regra (docs/operacao.md): parte da versão do ar, confere
# antes e depois, mantém a checagem de login como está. Não publica nada sem os 4 argumentos.
#
# uso: scripts/publicar-funcao.sh <funcao> <versao_esperada_no_ar> <pasta_backup> <pasta_deploy>
#   <pasta_backup>/<funcao>/supabase/functions  = código baixado do ar (o backup)
#   <pasta_deploy>/supabase/functions           = backup + só o seu diff
#
# 10/dez/2026: a CLI (v2.115, --use-api) às vezes grava 1 ou 2 versões a mais com o MESMO código
# durante um único deploy, e a lista lida logo depois ainda mostra a versão de antes delas. Por
# isso: a saída completa do deploy vai para um log (sem --debug, que pode mostrar cabeçalhos), a versão só é anotada quando
# para de mudar, e o script avisa quando ela pula mais de uma.
set -u
fn=$1; esperada=$2; B=$3; D=$4
REF="$(cat ~/Developer/niks-ai/supabase/.temp/project-ref)"
C=${TMPDIR:-/tmp}/confere_${fn}_$(date +%H%M%S)
LOG=$C/deploy.log
URL="https://$REF.supabase.co/functions/v1/$fn"
info() { supabase functions list --project-ref "$REF" -o json 2>/dev/null | python3 -c "import json,sys; f=[f for f in json.load(sys.stdin) if f['slug']=='$fn'][0]; print(f['version'], f.get('verify_jwt'))"; }
mkdir -p "$C"
read v jwt <<< "$(info)"; echo "no ar antes: v$v, verify_jwt $jwt"
[ "$v" = "$esperada" ] || { echo "PARE: versão no ar mudou (esperada $esperada)"; exit 1; }
[ "$jwt" = "True" ] || [ "$jwt" = "False" ] || { echo "PARE: verify_jwt ilegível"; exit 1; }
FLAG=""; [ "$jwt" = "False" ] && FLAG="--no-verify-jwt"
VJ=$([ "$jwt" = "True" ] && echo true || echo false)
printf 'project_id = "deploy"\n\n[functions.%s]\nenabled = true\nverify_jwt = %s\n' "$fn" "$VJ" > "$D/supabase/config.toml"
mkdir -p "$C/antes" && (cd "$C/antes" && supabase functions download $fn --project-ref "$REF" --use-api >/dev/null 2>&1)
diff -rq "$B/$fn/supabase/functions" "$C/antes/supabase/functions" >/dev/null || { echo "PARE: código no ar difere do backup"; exit 1; }
echo "código no ar = backup"
o1=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS "$URL"); p1=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$URL")
echo "antes: OPTIONS $o1, POST sem login $p1"

supabase functions deploy $fn --use-api --workdir "$D" --project-ref "$REF" $FLAG > "$LOG" 2>&1
rc=$?
grep -iE "retry|retrying|timeout|status: ?5[0-9][0-9]|error" "$LOG" | grep -v "^$" | head -5
[ $rc = 0 ] || { echo "PARE: deploy saiu com $rc (log: $LOG)"; exit 1; }

# A versão só vale quando parar de mudar (até ~60 s).
v2=""; for i in 1 2 3 4 5 6; do sleep 10; read a b <<< "$(info)"; [ "$a" = "$v2" ] && break; v2=$a; jwt2=$b; done
echo "no ar depois: v$v2, verify_jwt $jwt2"
[ "$jwt2" = "$jwt" ] || { echo "PARE: verify_jwt mudou"; exit 1; }
[ "$v2" -gt "$v" ] || { echo "PARE: versão não subiu"; exit 1; }
[ $((v2 - v)) -gt 1 ] && echo "AVISO: a CLI gravou $((v2 - v)) versões neste deploy (log: $LOG); o código é conferido abaixo"
o2=$(curl -s -o /dev/null -w '%{http_code}' -X OPTIONS "$URL"); p2=$(curl -s -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$URL")
echo "depois: OPTIONS $o2, POST sem login $p2"
[ "$o2" = 200 ] || { echo "PARE: OPTIONS $o2"; exit 1; }
[ "$p2" = 401 ] || [ "$p2" = "$p1" ] || { echo "PARE: POST $p2 (antes $p1)"; exit 1; }
mkdir -p "$C/depois" && (cd "$C/depois" && supabase functions download $fn --project-ref "$REF" --use-api >/dev/null 2>&1)
diff -rq "$D/supabase/functions" "$C/depois/supabase/functions" && echo "pacote baixado = preparado" || { echo "PARE: pacote baixado difere"; exit 1; }
echo "OK $fn v$v2"
