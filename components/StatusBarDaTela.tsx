// Barra de status que só vale enquanto a TELA dela está em foco (1.67 (3)).
//
// Por quê: o `StatusBar` do expo-status-bar empilha o estilo de cada tela MONTADA, não da tela
// visível. Uma tela que abre a próxima com `push` continua montada embaixo e o estilo dela
// continua valendo. Caso real: a câmera do scan declara `light` e fica embaixo da pilha do
// onboarding; ao sair da "Calma", o "Seu caminho" e as perguntas de personalização (telas
// brancas, sem estilo próprio) herdavam o `light` → relógio e Wi-Fi brancos sobre branco.
//
// Aqui o estilo só entra na pilha com a tela em foco. Fora de foco, a tela sai da pilha e vale
// o da tela da frente ou o padrão do app (`userInterfaceStyle: light` → barra escura). Nenhuma
// tela precisa lembrar de declarar `dark`. Mesmas props do `StatusBar` do expo-status-bar.
//
// Fora de uma tela de navegação (sem `NavigationContext`), funciona como antes (sempre aplica).
import { useContext, useEffect, useState, type ComponentProps } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { StatusBar as StatusBarExpo } from 'expo-status-bar';

export default function StatusBar(props: ComponentProps<typeof StatusBarExpo>) {
  const nav = useContext(NavigationContext);
  const [focada, setFocada] = useState(() => nav?.isFocused() ?? true);
  useEffect(() => {
    if (!nav) return;
    setFocada(nav.isFocused());
    const tiraFoco = nav.addListener('blur', () => setFocada(false));
    const ganhaFoco = nav.addListener('focus', () => setFocada(true));
    return () => { tiraFoco(); ganhaFoco(); };
  }, [nav]);
  return focada ? <StatusBarExpo {...props} /> : null;
}

export { StatusBar };
