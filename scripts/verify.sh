#!/usr/bin/env bash
# ═══════════════════════════════════════════════════════════════════════════════
# verify.sh — HOOK DE LIVRAISON du frontend chord-frontend
# ═══════════════════════════════════════════════════════════════════════════════
# Rôle : rendre IMPOSSIBLE « j'ai oublié de vérifier ». Aucune décision, aucun
# jugement : on exécute les contrôles déterministes du AGENTS.md et on bloque si
# l'un échoue. Ne modifie RIEN (pas de déploiement, pas de commit, pas de push).
#
# Usage :
#   scripts/verify.sh                  # contrôles locaux (typage, tests, build)
#   scripts/verify.sh --deploy-check   # + le hash servi sur :4000 == le build local
#   scripts/verify.sh --quick          # typage + tests seulement (pas de build)
#
# Codes de sortie : 0 = tout est vert · 1 = un contrôle a échoué · 2 = mauvaise usage
# ═══════════════════════════════════════════════════════════════════════════════
set -uo pipefail

cd "$(dirname "$0")/.." || exit 2

ROUGE=$'\033[0;31m'; VERT=$'\033[0;32m'; JAUNE=$'\033[1;33m'; CYAN=$'\033[0;36m'; RAZ=$'\033[0m'
ECHECS=0
DEPLOY_CHECK=0
QUICK=0

for arg in "$@"; do
  case "$arg" in
    --deploy-check) DEPLOY_CHECK=1 ;;
    --quick)        QUICK=1 ;;
    -h|--help)      sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "argument inconnu : $arg (voir --help)"; exit 2 ;;
  esac
done

etape() { echo -e "\n${CYAN}━━━ $1 ━━━${RAZ}"; }
ok()    { echo -e "  ${VERT}✅${RAZ} $1"; }
ko()    { echo -e "  ${ROUGE}❌${RAZ} $1"; ECHECS=$((ECHECS + 1)); }
info()  { echo -e "  ${JAUNE}ℹ️${RAZ}  $1"; }

# ── Journal d'efficacité : une ligne JSONL par exécution ──────────────────────
# Sert au cockpit (`~/.openclaw/workspace/chordzic/cockpit.py`). Best-effort :
# ne doit JAMAIS faire échouer la vérification.
DEBUT=$(date +%s)
TESTS_LOG=""
ARGS="$*"
journaliser() { # $1 = ok|ko
  local dir="${XDG_STATE_HOME:-$HOME/.local/state}/chordzic"
  mkdir -p "$dir" 2>/dev/null || return 0
  printf '{"ts":"%s","repo":"%s","resultat":"%s","duree_s":%s,"tests":%s,"args":"%s"}\n' \
    "$(date -Is)" "$(basename "$(pwd)")" "$1" "$(( $(date +%s) - DEBUT ))" \
    "${TESTS_LOG:-null}" "$ARGS" >> "$dir/verify.jsonl" 2>/dev/null || true
}

echo -e "${CYAN}🔎 Vérification du frontend chord-frontend ($(pwd))${RAZ}"

# ── 1. Typage strict ──────────────────────────────────────────────────────────
etape "Typage (tsc --noEmit)"
if npx tsc --noEmit; then ok "0 erreur de typage"; else ko "erreurs de typage"; fi

# ── 2. Tests unitaires ────────────────────────────────────────────────────────
etape "Tests unitaires (vitest run)"
LOG_VITEST="$(mktemp /tmp/verify-vitest-XXXXXX.log)"
if npx vitest run > "$LOG_VITEST" 2>&1; then
  TESTS_LOG="$(sed -e 's/\x1b\[[0-9;]*[a-zA-Z]//g' "$LOG_VITEST" | grep -oE 'Tests +[0-9]+ passed' | grep -oE '[0-9]+' | head -1)"
  tail -4 "$LOG_VITEST" | sed 's/^/     /'
  ok "suite verte ($TESTS_LOG tests)"
else
  # ⚠️ FLAKE CONNU (charge machine) : sur une machine très chargée (gros `cargo
  # build` en parallèle…), un run peut échouer à la COLLECTE de TOUS les
  # fichiers — signature « Test Files N failed » + « Tests no tests » avec 0
  # transform : les environnements jsdom n'arrivent pas à s'initialiser. Une
  # VRAIE régression, elle, échoue DEUX fois de suite — d'où UNE relance, mais
  # SEULEMENT sur cette signature (jamais sur un échec de test normal).
  if grep -qE 'Tests +no tests' "$LOG_VITEST" && grep -q 'failed' "$LOG_VITEST"; then
    info "échec de COLLECTE de tous les fichiers (signature du flake de charge) — relance unique…"
    LOG_VITEST2="$(mktemp /tmp/verify-vitest-relance-XXXXXX.log)"
    if npx vitest run > "$LOG_VITEST2" 2>&1; then
      TESTS_LOG="$(sed -e 's/\x1b\[[0-9;]*[a-zA-Z]//g' "$LOG_VITEST2" | grep -oE 'Tests +[0-9]+ passed' | grep -oE '[0-9]+' | head -1)"
      tail -4 "$LOG_VITEST2" | sed 's/^/     /'
      ok "suite verte après relance ($TESTS_LOG tests) — flake de charge (1er journal : $LOG_VITEST)"
    else
      sed -e 's/\x1b\[[0-9;]*[a-zA-Z]//g' "$LOG_VITEST2" | tail -30 | sed 's/^/     /'
      ko "tests en échec DEUX FOIS de suite (journaux : $LOG_VITEST + $LOG_VITEST2)"
    fi
  else
    # ⚠️ Dé-coloriser avant d'afficher : en CI (TTY émulé) vitest colore sa
    # sortie, ce qui rend le rapport d'échec pénible à lire dans les logs.
    sed -e 's/\x1b\[[0-9;]*[a-zA-Z]//g' "$LOG_VITEST" | tail -30 | sed 's/^/     /'
    ko "tests en échec (journal complet : $LOG_VITEST)"
  fi
fi

# ── 3. Build de production ────────────────────────────────────────────────────
if [ "$QUICK" -eq 0 ]; then
  etape "Build (tsc && vite build)"
  if npm run build >/dev/null 2>&1; then
    ok "build OK → dist/"
  else
    ko "le build a échoué (relancer sans redirection pour voir l'erreur)"
  fi
fi

# ── 4. Contrôle de déploiement : le hash servi sur :4000 est-il le nôtre ? ────
LOCAL="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' dist/index.html 2>/dev/null | head -1)"
SERVE="$(curl -s --max-time 3 localhost:4000/ | grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' | head -1)"

if [ -n "$SERVE" ]; then
  etape "Contrôle de déploiement (:4000)"
  if [ -z "$LOCAL" ]; then
    info "pas de dist/ — build ignoré ou absent, contrôle impossible"
  elif [ "$LOCAL" = "$SERVE" ]; then
    ok ":4000 sert bien le build local ($LOCAL)"
  elif [ "$DEPLOY_CHECK" -eq 1 ]; then
    ko ":4000 sert $SERVE alors que le build local est $LOCAL → binaire pas recompilé / frontend_dist pas copié"
  else
    info ":4000 sert $SERVE, build local $LOCAL (déploiement en retard — voir AGENTS.md § Déploiement)"
  fi
fi

# ── Bilan ─────────────────────────────────────────────────────────────────────
echo
if [ "$ECHECS" -eq 0 ]; then
  journaliser ok
  echo -e "${VERT}✅ Vérification complète : rien à signaler.${RAZ}"
  exit 0
fi
journaliser ko
echo -e "${ROUGE}❌ $ECHECS contrôle(s) en échec — NE PAS LIVRER en l'état.${RAZ}"
exit 1
