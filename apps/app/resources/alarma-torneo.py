"""Genera el sonido de alarma del torneo (res/raw/alarma_torneo.wav).

Sonido propio, sin derechos de terceros: tres rondas de pitidos agudos que
alternan dos tonos, a volumen alto, unos 6 segundos. Correr con:
    python3 resources/alarma-torneo.py android/app/src/main/res/raw/alarma_torneo.wav
"""
import math
import struct
import sys
import wave

RATE = 22050
AMPLITUDE = 0.9 * 32767


def tone(freq: float, seconds: float) -> list[int]:
    n = int(RATE * seconds)
    fade = int(RATE * 0.005)  # 5 ms de rampa para que no truene
    out = []
    for i in range(n):
        env = min(1.0, i / fade, (n - i) / fade)
        # Onda casi cuadrada (fundamental + armónicos impares): suena más fuerte.
        x = 2 * math.pi * freq * i / RATE
        s = math.sin(x) + math.sin(3 * x) / 3 + math.sin(5 * x) / 5
        out.append(int(AMPLITUDE * env * s / 1.3))
    return out


def silence(seconds: float) -> list[int]:
    return [0] * int(RATE * seconds)


samples: list[int] = []
for _ in range(3):
    for _ in range(4):
        samples += tone(1046, 0.12) + silence(0.04) + tone(1568, 0.12) + silence(0.08)
    samples += silence(0.5)

with wave.open(sys.argv[1], "wb") as w:
    w.setnchannels(1)
    w.setsampwidth(2)
    w.setframerate(RATE)
    w.writeframes(b"".join(struct.pack("<h", max(-32767, min(32767, s))) for s in samples))
