# 05 — Fase 2: sello en blockchain

> **v2.** Con el modelo solo APK, esta fase **requiere la fase 3 (nube)**: la llave de la billetera no puede ir dentro del APK. Lo que deja lista la fase 1 sigue igual: huella SHA-256 sobre JSON canónico versionado, con ids UUIDv7 para que no cambie al migrar (ver `02` y `07`).

## Objetivo

Que nadie pueda decir que las cuentas se cambiaron después de cerrar la noche. Al finalizar cada partida, su **huella SHA-256** se publica en la red **Base** (L2 de Ethereum). Si alguien modifica un dato en la base después, la huella recalculada ya no coincide con la de la blockchain.

## Qué deja lista la fase 1

- Al finalizar una partida se calcula la huella con `packages/core` y se guarda en `sessions.ledger_hash`.
- La huella se calcula sobre un **JSON canónico** (claves ordenadas, sin espacios, montos enteros, fechas ISO UTC) con: datos de la partida, jugadores (por id), movimientos autorizados y rechazados, gastos, pagos, deudas creadas y, si hay, las firmas de los jugadores.
- La partida cerrada es inmutable (bloqueado en SQL).

## Qué se publica y qué no

- **Se publica:** identificador de la partida (un hash, no el id interno), la huella SHA-256 y la fecha.
- **No se publica nunca:** nombres, teléfonos, números de cuenta, fotos ni montos legibles. La blockchain es pública y permanente.

## Diseño técnico

1. **Contrato `PokerLedger`** (Solidity, Foundry):
   - `anchor(bytes32 sessionKey, bytes32 ledgerHash)` — solo la billetera del servidor puede llamarlo; un `sessionKey` no se puede sellar dos veces.
   - Evento `Anchored(sessionKey, ledgerHash, timestamp)`.
   - Alternativa: Ethereum Attestation Service (EAS) en Base, si está disponible, para no desplegar contrato propio.
2. **Edge Function `anchor-session`:** al finalizar, firma y envía la transacción con **viem**, guarda el hash de la transacción en `sessions.anchor_tx`. Si falla, reintenta; la partida queda cerrada igual y marcada "sello pendiente".
3. **Billetera del servidor:** llave privada en los secretos de Supabase. Se carga con un poco de ETH en Base. Los jugadores no necesitan billetera ni cripto.
4. **Verificar:** botón en cada partida cerrada que recalcula la huella desde la base, la compara con la del evento en la cadena y muestra el link a Basescan.
5. **Firmas de los jugadores (opcional):** al cierre, cada jugador acepta la liquidación desde su link; se guarda una firma (por ejemplo, hash del JSON + token del jugador + fecha) que entra en la huella.

## Costos

Una transacción por noche. En Base cuesta del orden de centavos de dólar, pero **hay que verificar el costo real** al empezar la fase. Probar primero en **Base Sepolia** (red de pruebas, gratis).
