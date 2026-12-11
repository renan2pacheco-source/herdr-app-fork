# REVIEW_R1 — revisão adversarial técnica (Onda 2)

Fonte: subagente `code-reviewer` (bg-15-e1c7d29f), somente leitura.

## Veredito resumido
- **Aceitar:** A1-P1-01/03/05, A2-P1-03/04/07/08/10/12, A3, A4-P2-01, A5-P1-01/02/03, A6-P1-01/04/07/08/10, BUG-P0-01/02 corrigidos em código (pendente runtime).
- **Ajustar (severidade/causa):**
  - A2-P0-01: **não é falta de pump GTK** (`webkit.rs:1528-1532` bombeia); causa real = espera síncrona bloqueia thread único do daemon (P1).
  - A2-P0-02: bloqueio confirmado, mas limitado por timeout/same-user (P1).
  - A1-P1-02 / A6-P1-05 / BUG-P1-03: recovery sem CAS é real (`window.rs:3206-3219`) mas contexto reboot-recovery => P2.
  - A1-P2-04 / A6-P1-06: `unwrap()` real em wake (`window.rs:3625-3628`); sleep já tratava `None` (citação corrigida) — **corrigido nesta sessão**.
  - A2-P2-09/11 e A6-P1-02/03/09: reduzir confiança/severidade até medir.

## Top 5 quick wins (R1)
1. Wake `unwrap()` (feito nesta sessão).
2. Corrigir backlog A2-P0-01 (causa = bloqueio síncrono, não falta de pump).
3. Remover duplicação `page.wait` (`herdr-browser.rs:1417-1436,1447-1465`).
4. Expor dump de `capture_stage_metrics`.
5. Backoff conservador sem watcher (`window.rs:5184-5192`).

## Riscos de regressão (R1)
- Sleep/wake/recovery: não quebrar `pane_sleep_managed`/`seen_live`/CAS.
- Browser main-thread: evitar race/deadlock GTK/WebKit.
- Mods defaults: restringir capabilities pode quebrar `defaults/mods`.
- Polling/backoff: pode atrasar hot-reload/reattach.
