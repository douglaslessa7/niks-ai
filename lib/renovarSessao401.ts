// Renova a sessão uma vez quando o servidor responde 401 e repete o pedido.
//
// Por quê: com o relógio do celular atrasado (ou o app parado em segundo plano),
// o app acha que o token ainda vale e o servidor já o recusa. Sem isto, a chamada
// falha até a próxima renovação automática.
//
// Puro (sem Supabase nem React Native) para testar no Deno: quem usa injeta as dependências.

type Fetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export type DepsRenovacao = {
  fetch: Fetch;
  /** Chave pública: pedido com ela no Authorization não é de usuária logada. */
  anonKey: string;
  /** Token salvo agora, sem forçar renovação. */
  tokenAtual: () => Promise<string | null>;
  /** Força a renovação e devolve o token novo (ou null se não deu). */
  renovar: () => Promise<string | null>;
  /** Teto da renovação: depois disso devolve o 401 original. */
  tetoMs?: number;
  aoRenovar?: (info: { url: string; ok: boolean }) => void;
};

const TETO_PADRAO_MS = 10_000;

function urlDe(input: RequestInfo | URL): string | null {
  if (typeof input === 'string') return input;
  if (typeof URL !== 'undefined' && input instanceof URL) return input.href;
  return null; // Request: o corpo pode já ter sido lido, não repetimos.
}

function bearer(headers: Headers): string | null {
  const v = headers.get('Authorization');
  if (!v || !/^Bearer\s+/i.test(v)) return null;
  return v.replace(/^Bearer\s+/i, '').trim() || null;
}

function corpoRepetivel(body: unknown): boolean {
  if (body == null) return true;
  if (typeof ReadableStream !== 'undefined' && body instanceof ReadableStream) return false;
  return true;
}

export type Renovacao = {
  /** fetch que, com 401 e token de usuária, renova uma vez e repete o pedido. */
  fetch: Fetch;
  /** Para quem não usa fetch (o chat usa XHR): o token novo depois de um 401, ou null. */
  tokenNovoApos401: (enviado: string) => Promise<string | null>;
};

export function criarRenovacao(deps: DepsRenovacao): Renovacao {
  let renovando: Promise<string | null> | null = null;

  const renovarUmaVez = (): Promise<string | null> => {
    if (!renovando) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const teto = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), deps.tetoMs ?? TETO_PADRAO_MS); });
      renovando = Promise.race([deps.renovar().catch(() => null), teto])
        .finally(() => { clearTimeout(timer); renovando = null; });
    }
    return renovando;
  };

  const tokenNovoApos401 = async (enviado: string): Promise<string | null> => {
    try {
      // Outro pedido pode já ter renovado: usa o token salvo se ele mudou.
      const atual = await deps.tokenAtual();
      const novo = atual && atual !== enviado ? atual : await renovarUmaVez();
      return novo && novo !== enviado ? novo : null;
    } catch {
      return null;
    }
  };

  const fetchComRenovacao: Fetch = async (input, init) => {
    const url = urlDe(input);
    // Pedidos do próprio login (renovar, entrar) nunca passam por aqui: evita laço.
    if (!url || url.includes('/auth/v1/')) return deps.fetch(input, init);

    const headers = new Headers(init?.headers);
    const enviado = bearer(headers);
    if (!enviado || enviado === deps.anonKey || !corpoRepetivel(init?.body)) {
      return deps.fetch(input, init);
    }

    const resp = await deps.fetch(input, init);
    if (resp.status !== 401 || init?.signal?.aborted) return resp;

    const novo = await tokenNovoApos401(enviado);
    deps.aoRenovar?.({ url, ok: !!novo });
    if (!novo || init?.signal?.aborted) return resp;

    headers.set('Authorization', `Bearer ${novo}`);
    return deps.fetch(input, { ...init, headers });
  };

  return { fetch: fetchComRenovacao, tokenNovoApos401 };
}
