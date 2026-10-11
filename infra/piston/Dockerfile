# Piston self-hosted — the practice-terminal + mock-interview code executor.
#
# The upstream public instance at emkc.org went whitelist-only on
# 2026-02-15 (see memory/piston-hosting.md), so PrepPilot needs its own.
#
# We use the official image, bump run/compile timeouts (default self-hosted
# caps reject the 5s run_timeout the app sends), and let an entrypoint script
# install runtimes on first boot so the fly volume carries them across
# restarts.

FROM ghcr.io/engineer-man/piston:latest

# These two env vars are read by the Piston API at request time and
# clamp max run / compile budgets. Defaults are 3000 / 10000 — too tight.
ENV PISTON_RUN_TIMEOUT=5000
ENV PISTON_COMPILE_TIMEOUT=10000

# The entrypoint lives in the image and already starts the API on :2000.
# We don't override CMD — just publish :2000 in fly.toml and attach a volume
# at /piston so installed runtimes survive restarts.
EXPOSE 2000
