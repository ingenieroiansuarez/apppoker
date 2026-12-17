# Cuentas Póker

App de cuentas para las partidas de póker entre amigos: cada movimiento de plata queda registrado, con comprobante y autorizado, y al final de la noche la liquidación cuadra al peso.

La especificación está en [`docs/`](docs/).

## Cómo correrlo

Necesitas Node 22 y pnpm 10 (`corepack enable` lo instala).

```bash
pnpm install --frozen-lockfile
pnpm check   # formato, lint, tipos, pruebas con cobertura y build: lo mismo que la CI
pnpm dev     # la app en el navegador, en http://localhost:5173
```

Hoy la app muestra el **autodiagnóstico**: corre sobre SQLite los mismos chequeos que correrá en el
celular en H1. Las reglas del proyecto para quien programe están en [`CLAUDE.md`](CLAUDE.md) y el plan,
en [`docs/04-ROADMAP.md`](docs/04-ROADMAP.md).
