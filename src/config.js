// ✏️ Todo lo personalizable del regalo está acá.
export const CONFIG = {
  nombre: 'Caterine',
  titulo: 'Una Navidad para mi mejor amiga',
  subtitulo: 'Un árbol con nuestros recuerdos en cada esfera',
  firma: '— Con cariño, Kashi',

  // 🎵 música (elegí una):
  // - musica: ruta de un mp3 propio, ej. 'assets/musica.mp3' (arranca con el botón, funciona en iPhone)
  // - spotify: link de una playlist/canción de Spotify (ella tiene que darle play en el reproductor)
  // si las dos están vacías, el botón "Empezar" entra sin música
  musica: 'assets/musica.mp3',
  spotify: '',

  // la frase que aparece al principio, con el árbol a lo lejos
  inicio: 'Dicen que hay un árbol que une a todos los mundos…',
  raices: '…y que sus raíces guardan todo lo que nos importa.',

  // 🎄 ESFERAS: una por cada parada de la cámara (de abajo hacia arriba), cada una con un recuerdo.
  // clip = ruta base del clip, sin extensión (usa .mp4 para el video, .m4a para el sonido y .jpg de portada)
  // texto / chico / foto = opcionales, por si alguna vez querés agregar palabras o una foto
  esferas: [
    { clip: 'assets/clips/1' }, // Valorant
    { clip: 'assets/clips/2' }, // Split Fiction
    { clip: 'assets/clips/3' }, // Valorant
    { clip: 'assets/clips/4' }, // Little Nightmares 3
    { clip: 'assets/clips/5' }, // Split Fiction
    { clip: 'assets/clips/6' }, // Split Fiction: el final
    { clip: 'assets/clips/7' }, // Split Fiction: "kashiiii resistee"
    { clip: 'assets/clips/8' }, // Little Nightmares 3: el final
  ],

  // ⭐ FINAL: cuando llega a la estrella
  final: {
    titulo: '¡Feliz Navidad!', // se forma con luces, junto con el nombre
    texto: 'Te quiero muchísimo, hermana. Que tengas una Navidad hermosa ✨ Te mando un abrazo enorme desde Argentina 🇦🇷',
  },
};
