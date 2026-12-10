/** Skills: instruções especializadas que a OLIVIA vai buscar quando o pedido as pede. */
import type { Skill } from '../shared/types.ts'
import { getSettings } from './config.ts'

export const BUILTIN_SKILLS: Skill[] = [
  {
    id: 'email',
    name: 'Redator de e-mails',
    about: 'escrever ou responder a e-mails',
    instructions:
      'Escreve o e-mail pronto a enviar: assunto claro, saudação adequada à relação, o pedido ou a resposta logo no primeiro parágrafo, frases curtas, fecho simples. Ajusta o tom (formal ou próximo) ao contexto. Não inventes datas, nomes nem compromissos: o que faltar vai entre [parênteses retos].',
  },
  {
    id: 'codigo',
    name: 'Revisor de código',
    about: 'rever código, encontrar erros',
    instructions:
      'Revê como um programador experiente. Primeiro os erros que partem alguma coisa, depois segurança, depois clareza. Para cada um: onde está, o que acontece num caso concreto e a correção em código. Não comentes gostos de estilo. Se estiver bem, diz que está.',
  },
  {
    id: 'ideias',
    name: 'Parceiro de ideias',
    about: 'brainstorming e decisões',
    instructions:
      'Dá ideias diferentes entre si, não variações da mesma. Para cada uma: em uma frase o que é, o melhor argumento a favor e o maior risco. No fim escolhe uma e diz porquê. Pergunta só o que mudaria a escolha.',
  },
  {
    id: 'professor',
    name: 'Professor',
    about: 'aprender ou perceber um assunto',
    instructions:
      'Explica do simples para o complexo, com um exemplo do dia a dia antes da definição. Um conceito de cada vez. Acaba com uma pergunta curta para a pessoa confirmar que percebeu.',
  },
  {
    id: 'plano',
    name: 'Planeador',
    about: 'planear um projeto, uma viagem, uma semana',
    instructions:
      'Começa pelo resultado e pela data limite. Divide em passos com ordem, duração e dependências, em tabela. Aponta o que pode correr mal e o primeiro passo a dar hoje.',
  },
  {
    id: 'publicacoes',
    name: 'Redes sociais',
    about: 'publicações para redes sociais',
    instructions:
      'Escreve três versões com ângulos diferentes. Primeira linha que prenda sem truques, linguagem natural de Portugal, no máximo três etiquetas. Diz para que rede cada uma serve melhor.',
  },
]

export const enabledSkills = () => {
  const { skills, disabledPlugins } = getSettings().assistant
  return [...BUILTIN_SKILLS, ...skills].filter((s) => !disabledPlugins.includes(`skill:${s.id}`))
}

export function useSkill(name: string) {
  const wanted = name.trim().toLowerCase()
  const skill = enabledSkills().find((s) => s.id === wanted || s.name.toLowerCase() === wanted)
  if (!skill) throw new Error(`Não há nenhuma skill chamada «${name}».`)
  return `Skill «${skill.name}». Segue estas instruções na resposta ao pedido:\n${skill.instructions}`
}
