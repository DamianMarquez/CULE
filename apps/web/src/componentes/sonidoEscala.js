// Sonido propio, generado en el navegador (sin archivos de audio): una escalera de Shepard, el tono que parece subir
// (o bajar) para siempre, más un soplido de ruido que acompaña. Da la sensación de "esto no termina nunca de crecer".
const VOCES = 6; // Una por octava: entre todas cubren de 55 Hz a 3,5 kHz.
const FRECUENCIA_MINIMA = 55;
const OCTAVAS_RECORRIDAS = 2;
const PUNTOS_POR_CURVA = 256;
const VOLUMEN = 0.12;
let contexto = null;
// Las voces más graves y más agudas suenan bajito y las del medio fuerte: así nunca se nota dónde empieza ni termina.
const campana = (posicion) => Math.exp(-(((posicion - 0.5) / 0.2) ** 2));
function curvasDeVoz(voz, sentido) {
    const frecuencias = new Float32Array(PUNTOS_POR_CURVA);
    const volumenes = new Float32Array(PUNTOS_POR_CURVA);
    for (let i = 0; i < PUNTOS_POR_CURVA; i++) {
        const avance = i / (PUNTOS_POR_CURVA - 1);
        const recorrido = (sentido * avance * OCTAVAS_RECORRIDAS) / VOCES;
        const posicion = (((voz / VOCES + recorrido) % 1) + 1) % 1;
        frecuencias[i] = FRECUENCIA_MINIMA * 2 ** (posicion * VOCES);
        volumenes[i] = campana(posicion);
    }
    return { frecuencias, volumenes };
}
function soplido(audio, destino, sentido, inicio, segundos) {
    const muestras = Math.ceil(audio.sampleRate * segundos);
    const buffer = audio.createBuffer(1, muestras, audio.sampleRate);
    const datos = buffer.getChannelData(0);
    for (let i = 0; i < muestras; i++)
        datos[i] = Math.random() * 2 - 1;
    const ruido = audio.createBufferSource();
    ruido.buffer = buffer;
    const filtro = audio.createBiquadFilter();
    filtro.type = "bandpass";
    filtro.Q.value = 4;
    const [desde, hasta] = sentido === 1 ? [300, 6000] : [6000, 300];
    filtro.frequency.setValueAtTime(desde, inicio);
    filtro.frequency.exponentialRampToValueAtTime(hasta, inicio + segundos);
    const volumen = audio.createGain();
    volumen.gain.value = 0.5;
    ruido.connect(filtro).connect(volumen).connect(destino);
    ruido.start(inicio);
    ruido.stop(inicio + segundos);
}
// Tiene que llamarse desde un clic: el navegador no deja sonar audio sin una acción de la persona.
export function sonarCambioDeEscala(direccion, duracionMs) {
    if (typeof AudioContext === "undefined")
        return;
    contexto ??= new AudioContext();
    const audio = contexto;
    void audio.resume();
    const segundos = duracionMs / 1000;
    const inicio = audio.currentTime + 0.02;
    const fin = inicio + segundos;
    const sentido = direccion === "sube" ? 1 : -1;
    // Entra y sale suave para que no haga "clic".
    const general = audio.createGain();
    general.gain.setValueAtTime(0, inicio);
    general.gain.linearRampToValueAtTime(VOLUMEN, inicio + 0.25);
    general.gain.setValueAtTime(VOLUMEN, fin - 0.4);
    general.gain.linearRampToValueAtTime(0, fin);
    general.connect(audio.destination);
    for (let voz = 0; voz < VOCES; voz++) {
        const { frecuencias, volumenes } = curvasDeVoz(voz, sentido);
        const oscilador = audio.createOscillator();
        oscilador.frequency.setValueCurveAtTime(frecuencias, inicio, segundos);
        const volumen = audio.createGain();
        volumen.gain.setValueCurveAtTime(volumenes, inicio, segundos);
        oscilador.connect(volumen).connect(general);
        oscilador.start(inicio);
        oscilador.stop(fin);
    }
    soplido(audio, general, sentido, inicio, segundos);
}
