// ─────────────────────────────────────────────────────────────────────────────
// Efeitos sonoros curtos (pós-compra v2, 30/nov/2026): obturador da câmera de produtos, "pling"
// de pontos por produto aceito e o som da recompensa (pouso da medalha em pc-recompensa).
// Arquivos em assets/sounds/, gerados com o ffmpeg (sem direitos de terceiros).
//
// Regras (pedido do produto):
//   • Respeitam a chave do SILENCIOSO do iPhone e NÃO param a música dela: modo de áudio
//     `playsInSilentMode: false` + `interruptionMode: 'mixWithOthers'` (categoria Ambient do iOS).
//   • ⚠️ O modo de áudio é GLOBAL do app: a Rotina (protocolo.tsx) liga `playsInSilentMode: true`
//     para o check da cerimônia. Por isso `prepararSons()` reaplica o nosso modo sempre que uma
//     tela que usa estes sons ganha foco — não confiar no modo que "já estava".
//   • Sempre junto com a vibração (lib/haptics) — quem chama faz os dois no mesmo instante.
//   • Falha de som nunca quebra a tela (tudo em try/catch, fire-and-forget).
// ─────────────────────────────────────────────────────────────────────────────
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';

const FONTES = {
  obturador: require('../assets/sounds/obturador.m4a'),
  pontos: require('../assets/sounds/pontos.m4a'),
  recompensa: require('../assets/sounds/recompensa.m4a'),
} as const;

export type Som = keyof typeof FONTES;

const players: Partial<Record<Som, AudioPlayer>> = {};

function player(som: Som): AudioPlayer | null {
  try {
    if (!players[som]) players[som] = createAudioPlayer(FONTES[som]);
    return players[som] ?? null;
  } catch (e) {
    console.warn('[sons] não carregou', som, e);
    return null;
  }
}

/** Ao focar a tela: modo de áudio dos efeitos (silencioso respeitado, música continua) e
 *  carrega os sons que a tela vai usar, para o 1º toque não atrasar. */
export function prepararSons(sons: Som[]) {
  setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
  for (const s of sons) player(s);
}

/** Toca do começo (se ainda estava tocando, recomeça). Nunca lança. */
export function tocar(som: Som) {
  const p = player(som);
  if (!p) return;
  try {
    void p.seekTo(0);
    p.play();
  } catch (e) {
    console.warn('[sons] não tocou', som, e);
  }
}
