# Fuentes locales

Las tipografias de la app se sirven desde el repo (con `next/font/local` en
`src/app/layout.tsx`) en vez de descargarse de Google Fonts en cada build. Asi
el build no depende de la red (antes un fallo puntual al bajar la fuente
tumbaba el CI) y la fuente se sirve desde el mismo dominio de la app.

| Archivo | Fuente | Origen | Licencia |
|---|---|---|---|
| `inter-latin-wght.woff2` | Inter (variable, pesos 100-900) | `@fontsource-variable/inter` 5.3.0 | SIL Open Font License 1.1 |
| `space-grotesk-latin-wght.woff2` | Space Grotesk (variable, pesos 300-700) | `@fontsource-variable/space-grotesk` 5.3.0 | SIL Open Font License 1.1 |

Solo se incluye el subconjunto `latin`, que cubre el español (tildes, ñ, ¿, ¡),
igual que antes (`subsets: ["latin"]`).
