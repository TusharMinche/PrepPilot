#!/usr/bin/env bash
# Install the language runtimes PrepPilot's practice terminal + mock
# interview actually use. Run ONCE after the first deploy; runtimes
# persist on the fly volume mounted at /piston across restarts.
#
# Usage (from your laptop, Piston already deployed and reachable):
#   bash infra/piston/install-runtimes.sh https://preppilot-piston.fly.dev

set -euo pipefail

BASE_URL="${1:-}"
if [ -z "$BASE_URL" ]; then
  echo "usage: $0 <PISTON_BASE_URL>  (e.g. https://preppilot-piston.fly.dev)" >&2
  exit 1
fi

# Keep this list in sync with the languages the mock room's language picker
# offers (src/components/dsa/practice-terminal.tsx — LANGS array).
RUNTIMES=(
  '{"language":"python","version":"3.12.0"}'
  '{"language":"c++","version":"10.2.0"}'
  '{"language":"java","version":"15.0.2"}'
  '{"language":"javascript","version":"20.11.1"}'
  '{"language":"typescript","version":"5.0.3"}'
  '{"language":"go","version":"1.16.2"}'
)

for payload in "${RUNTIMES[@]}"; do
  echo "→ installing $payload"
  curl -sS -X POST "${BASE_URL}/api/v2/packages" \
    -H "Content-Type: application/json" \
    -d "$payload" | sed 's/^/  /'
  echo ""
done

echo "✓ Done. Verify with:"
echo "  curl -s ${BASE_URL}/api/v2/runtimes | jq ."
