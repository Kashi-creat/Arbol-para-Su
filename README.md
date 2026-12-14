# Árbol de Navidad para Su 🎄

Árbol tipo Yggdrasil hecho de partículas en Three.js, con el mismo motor que el ramo de lirios (Regalo-para-Su).
Las partículas llegan en remolino y arman el árbol, la cámara baja a las raíces y sube en espiral
parando en cada esfera con un mensaje, hasta la estrella con "¡Feliz Navidad!" escrito con luces.

## Qué personalizar

Todo está en **`src/config.js`**: nombre, títulos, frases, el texto de cada esfera (con foto opcional),
el final, la firma y la música (`musica` para un mp3 propio o `spotify` para un link).

Las fotos y el mp3 van en `assets/` (por ejemplo `assets/esfera1.jpg`, `assets/musica.mp3`).

## Estructura

- `index.html`: página y mapa de imports.
- `src/tree-gen.js`: genera el árbol (follaje por pisos, tronco y raíces con vetas de luz) y calcula sombras propias y oclusión.
- `src/tree-worker.js`: corre el generador en segundo plano, para que la pantalla de inicio no se trabe.
- `src/shaders.js`: iluminación del árbol, esferas de vidrio, cielo con aurora y todos los efectos de luz.
- `src/main.js`: escena, cámara, historia, interacción, música y calidad automática.
- `src/styles.css`: pantalla de inicio, tarjetas y botones.
- `vendor/three/`: Three.js r170 y los addons de post-procesado (licencia MIT).
- `assets/fonts/`: Cormorant Garamond y Caveat (licencia OFL).

## Ver en local

Hace falta un servidor estático (los módulos no cargan con `file://`):

```
npx serve .
```

Parámetros útiles: `?debug` muestra placa de video y fps, `?calidad=baja` arranca en calidad baja,
`?d=0.6` cambia la cantidad de partículas y `?para=Nombre` cambia el nombre del final.

## Publicar

GitHub Pages desde la rama `main`, carpeta raíz.
