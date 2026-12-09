// ─────────────────────────────────────────────────────────────────────────────
// Reserva do "refazer sem perguntar" (perfil mais restritivo) enquanto o servidor não tem
// o pedido S3 (`docs/em-aberto.md`). SÓ LÊ: confere cada passo da Minha rotina com o perfil
// novo pela mesma regra de aviso do app (`avaliarProduto`, via `avisoDoProduto`) e devolve
// os que ficaram com aviso FORTE. Nada é gravado: quem tira produto da rotina é o servidor.
// Limite conhecido: a regra do app só sabe gestação (e reação apontada pelo scan); para
// isotretinoína ou reação nova, a tela mostra o aviso geral.
// ─────────────────────────────────────────────────────────────────────────────
import { listarMinhaRotina, avisoDoProduto, peleParaAviso, type RefProduto } from './minhaRotina';
import { temRetinoide } from './avisoProduto';

const AVISO_FASE: Record<string, string> = {
  pregnant: 'Não é indicado na gestação. Confirme com seu obstetra antes de usar.',
  trying: 'Não é indicado para quem está tentando engravidar. Confirme com seu médico antes de usar.',
  breastfeeding: 'Não é indicado na amamentação. Confirme com seu médico antes de usar.',
};

export type PassoComCuidado = { nome: string; texto: string };

export async function conferirRotinaComPerfil(userId: string): Promise<PassoComCuidado[]> {
  const [rotina, pele] = await Promise.all([listarMinhaRotina(userId), peleParaAviso(userId)]);
  const passos = [...rotina.am, ...rotina.pm];
  const fora: PassoComCuidado[] = [];
  const vistos = new Set<string>();
  for (const p of passos) {
    const nome = [p.produto?.marca, p.produto?.nome].filter(Boolean).join(' ') || p.nome || '';
    if (!nome || vistos.has(nome)) continue;
    let texto: string | null = null;
    if (p.produto) {
      const ref: RefProduto = { origem: p.produto.origem, id: p.produto.id };
      const aviso = await avisoDoProduto(userId, ref).catch(() => null);
      if (aviso?.nivel === 'forte') texto = aviso.texto;
    } else if (pele.pregnancyStatus && ['pregnant', 'trying', 'breastfeeding'].includes(pele.pregnancyStatus)
      && temRetinoide([p.nome, p.ingrediente].filter(Boolean).join(' '))) {
      // Texto conforme o status dela (PROPOSTO, 09/dez/2026).
      texto = AVISO_FASE[pele.pregnancyStatus];
    }
    if (texto) { vistos.add(nome); fora.push({ nome, texto }); }
  }
  return fora;
}
