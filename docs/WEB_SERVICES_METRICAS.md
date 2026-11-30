# Métricas de coordenação pela API oficial do Moodle (Web Services)

Teste feito em 10/11/2026 **somente no laboratório** (Moodle 4.1.17 Build 20250317, `http://localhost:3211`, dados fictícios). Não houve acesso ao Moodle do IFCE e nenhuma IA foi usada.

**Resultado:** o que o slide do coordenador promete funciona pela API REST padrão do 4.1, com uma exceção: o **tempo de acesso em horas**. A API entrega a data do último acesso, não o tempo acumulado. Mostrar horas exige ler o banco ou instalar um plugin (ver seção 4).

Arquivos:
- `scripts/lab-metrics-setup.php`: habilita os Web Services como a TI faria e cria o curso fictício. Só roda no lab.
- `scripts/metrics-probe.ts`: a sonda. Usa só REST, não importa nada do app e recusa URLs que não sejam localhost.
- `scripts/lab-metrics-timespent.php`: somente leitura. Lista as funções do Moodle e estima o tempo pelos logs.

## 1. Tabela: métrica → função → funciona no 4.1? → permissões

| Métrica / promessa | Função(ões) REST | Funciona no 4.1? | Permissões necessárias (papel do token) |
|---|---|---|---|
| Último acesso ao Moodle e à disciplina; alunos sumidos há 7+ dias | `core_enrol_get_enrolled_users` (`lastaccess`, `lastcourseaccess`) | **Sim** | `moodle/course:view`, `moodle/user:viewdetails`, `moodle/user:viewhiddendetails` (sem ela os dois campos somem se o IFCE ocultar "último acesso" em `hiddenuserfields`), `moodle/site:accessallgroups` |
| Alunos com tarefa atrasada (sem envio após o prazo; envio fora do prazo) | `mod_assign_get_assignments` + `mod_assign_get_submissions` | **Sim** | `mod/assign:view`, `mod/assign:grade`. É preciso enviar `includenotenrolledcourses=1`, senão o Moodle só considera cursos em que o token está inscrito (aviso *"User is not enrolled"*) |
| Nota média da turma (por atividade e total) | `gradereport_user_get_grade_items` (sem `userid` = todos) | **Sim** | `gradereport/user:view`, `moodle/grade:viewall`, **`mod/<tipo>:view` para cada tipo de atividade** (sem `mod/quiz:view` o quiz sumiu do relatório e o total foi recalculado sem ele) |
| Conclusão de atividades por aluno | `core_completion_get_activities_completion_status` | **Sim** (uma chamada por aluno) | `report/progress:view`, mais `mod/<tipo>:view`. Depende de a conclusão estar ativada no curso e nas atividades |
| Reaproveitar disciplina anterior (curso novo) | `core_course_duplicate_course` | **Sim** (síncrono: 1,8 s para 3 atividades) | `moodle/backup:backupcourse`, `moodle/backup:configure`, `moodle/restore:restorecourse`, `moodle/restore:configure`, `moodle/restore:rolldates`, `moodle/course:create`, **`moodle/question:add` + `moodle/question:managecategory`** (sem elas: *"The questions category top cannot be created by restore"*) |
| Reaproveitar disciplina anterior (curso já criado) | `core_course_import_course` | **Sim** | `moodle/backup:backuptargetimport`, `moodle/restore:restoretargetimport`, as duas de questões acima |
| Polos (grupos da disciplina) | `core_group_get_course_groups` | **Sim** | `moodle/course:managegroups` (o core exige "gerenciar" até para listar). Se só leitura: os grupos de cada aluno já vêm em `core_enrol_get_enrolled_users` |
| Encontro presencial por polo | `core_calendar_create_calendar_events` (`eventtype=group`, `groupid`) | **Sim** | `moodle/calendar:manageentries`, `moodle/calendar:managegroupentries` |
| Tempo de acesso em horas | **nenhuma** | **Não** | Ver seção 4 |
| (apoio) Achar o curso e conferir conteúdo | `core_course_get_courses_by_field`, `core_course_get_contents`, `core_webservice_get_site_info` | Sim | as de cima |

Sempre: `webservice/rest:use`.

### Pegadinhas comprovadas no lab

1. **`mod/<tipo>:view` é obrigatório.** Um token com papel de sistema não vê uma atividade sem a permissão de visualização daquele tipo. A atividade some das notas, da conclusão e do total, **sem erro nenhum**. O setup concede todas as `mod/%:view` instaladas.
2. **Não envie a opção `users` ao duplicar.** Sem `moodle/backup:userinfo`, ela fica travada em 0 e enviá-la dá `setting_locked_by_permission`. Os alunos nunca são copiados (o lab confirmou 0 inscritos na cópia).
3. **Uma duplicação que falha deixa um curso vazio para trás.** O Moodle cria o curso antes da checagem. As três falhas do teste deixaram os cursos ocultos 12, 13 e 14 vazios. O app teria de avisar ou limpar isso.
4. **Duplicar e importar copiam também os grupos e os eventos de grupo.** Os "polos" vêm junto com a disciplina, e os encontros antigos são recriados com a data ajustada. O app deve listar esses encontros para revisão.
5. **Por padrão, o total do curso ignora notas vazias.** No lab, Elisa tem só o quiz (10/10) e o total dela fica 100%. A média de 70,63% não conta "não entregou" como zero. Se o coordenador quiser a nota com zeros, o app calcula pelos itens.
6. Conclusão de atividades é uma chamada por aluno: 40 disciplinas × 40 alunos = 1.600 chamadas. Fazer em lote/cache, fora da hora de pico.
7. A duplicação é síncrona. Em disciplinas grandes pode passar do tempo limite do PHP/proxy. Testar com uma disciplina real de tamanho típico **no ambiente de homologação da TI**, nunca em produção.

## 2. Roteiro de habilitação para a TI do IFCE (Moodle 4.1)

O mesmo caminho está em *Administração do site → Servidor → Serviços web → Visão geral*. No lab, cada passo foi reproduzido por `scripts/lab-metrics-setup.php`, com o passo marcado no código.

1. **Ativar serviços web.** *Administração do site → Geral → Recursos avançados →* "Habilitar serviços web" (`enablewebservices`).
2. **Ativar o protocolo REST.** *Servidor → Serviços web → Gerenciar protocolos →* habilitar **REST** (deixar os outros como estão).
3. **Criar o usuário de integração.** *Usuários → Adicionar usuário:* `ws_moodleia`, autenticação manual e senha forte aleatória que ninguém usa. É uma conta de serviço, não de pessoa.
4. **Criar o papel "Integração Moodle IA".** *Usuários → Permissões → Definir papéis → Adicionar papel*, contexto **Sistema**, com as permissões da tabela da seção 1. Depois, *Atribuir papéis de sistema →* "Integração Moodle IA" → `ws_moodleia`.
   - **Só leitura (métricas):** `webservice/rest:use`, `moodle/course:view`, `moodle/course:viewparticipants`, `moodle/course:viewhiddencourses`, `moodle/user:viewdetails`, `moodle/user:viewhiddendetails`, `moodle/site:accessallgroups`, `mod/assign:view`, `mod/assign:grade`, `moodle/grade:viewall`, `gradereport/user:view`, `report/progress:view` e todas as `mod/*:view`.
   - **Escrita (reaproveitar disciplina e encontros por polo):** mais `moodle/course:managegroups`, `moodle/calendar:manageentries`, `moodle/calendar:managegroupentries`, `moodle/backup:backupcourse`, `moodle/backup:configure`, `moodle/backup:backuptargetimport`, `moodle/restore:restorecourse`, `moodle/restore:configure`, `moodle/restore:restoretargetimport`, `moodle/restore:rolldates`, `moodle/course:create`, `moodle/question:add`, `moodle/question:managecategory`.
   - **Não conceder:** `moodle/user:update`, `moodle/course:useremail`, `moodle/backup:userinfo`. Não são necessárias, e sem elas o token não copia nem altera dados de alunos.
   - A TI pode atribuir o papel por **categoria** (ex.: só a categoria EaD) em vez de Sistema, se o contexto for liberado no papel. *Não testado no lab.*
5. **Criar o serviço externo.** *Servidor → Serviços web → Serviços externos → Adicionar:* nome "Moodle IA - métricas", nome curto `moodleia_metricas`, **Habilitado**, **Somente usuários autorizados**. Em *Funções*, adicionar as 12 funções da tabela (só as de leitura, se for o caso). Em *Usuários autorizados*, adicionar `ws_moodleia`.
6. **Gerar o token.** *Servidor → Serviços web → Gerenciar tokens → Criar token:* usuário `ws_moodleia`, serviço "Moodle IA - métricas". Definir **Válido até** e, se possível, **restrição de IP**. Com o app na Vercel o IP de saída varia, então pode ser preciso um IP fixo ou um proxy.
7. **Conferir e entregar.** Teste: `POST /webservice/rest/server.php` com `wstoken`, `wsfunction=core_webservice_get_site_info` e `moodlewsrestformat=json`. A resposta lista as funções liberadas. Entregar o token por canal seguro, sem e-mail aberto. Ele dá acesso de leitura às notas de todos os cursos do contexto.

## 3. Saída real da sonda contra o lab

`node scripts/metrics-probe.ts` (Node 24) às 23:22 UTC de 10/11/2026, código de saída 0. Os números de evento, curso e atividades crescem a cada execução, porque a parte de escrita cria um evento por polo, uma cópia nova e importa de novo para o destino. Use `--no-write` para rodar só a leitura.

```text
Sonda de métricas - http://localhost:3211 - 2026-11-10T23:22:01.000Z
Moodle 4.1.17 (Build: 20250317) | usuário do token: ws_moodleia | funções no serviço: 12
Curso: Laboratório de Métricas 2026.1 (fictício) (id 10)

## Último acesso (site e disciplina)
   core_enrol_get_enrolled_users
   - Ana Exemplo      site: há 2.0 h       disciplina: há 2.0 h       Polo Fortaleza (fictício)
   - Bruno Teste      site: há 1.0 dias    disciplina: há 1.0 dias    Polo Fortaleza (fictício)
   - Carla Fictícia   site: há 4.0 dias    disciplina: há 4.0 dias    Polo Fortaleza (fictício)
   - Diego Amostra    site: há 9.0 dias    disciplina: há 9.0 dias    Polo Sobral (fictício)
   - Elisa Modelo     site: há 15.0 dias   disciplina: há 15.0 dias   Polo Sobral (fictício)
   - Fábio Simulado   site: nunca          disciplina: nunca          Polo Sobral (fictício)
   campos devolvidos: fullname, groups, id, lastaccess, lastcourseaccess, roles
   OK: 6 alunos; 3 sem entrar na disciplina há 7+ dias; campo de tempo acumulado: nenhum

## Alunos com tarefa atrasada
   mod_assign_get_assignments + mod_assign_get_submissions
   - Tarefa 1 - Mapa conceitual (vencida) | prazo venceu há 3.0 dias | enviaram 4/6
       sem envio (atrasados): Elisa Modelo, Fábio Simulado
       enviaram depois do prazo: Diego Amostra
   - Tarefa 2 - Relatório (prazo em 7 dias) | prazo vence em 7.0 dias | enviaram 0/6
   OK: 2 tarefas lidas; 2 entregas faltando em tarefas vencidas

## Nota média da turma
   gradereport_user_get_grade_items
   - Tarefa 1 - Mapa conceitual (vencida)     média 7.17 / 10 = 71.67%  (3/6 com nota)
   - Tarefa 2 - Relatório (prazo em 7 dias)   média - / 10 = -%  (0/6 com nota)
   - Quiz 1 - Conceitos básicos               média 6.25 / 10 = 62.50%  (4/6 com nota)
   - Total do curso                           média 70.63%  (4/6 com nota)
   OK: média do total do curso: 70.63% (4 alunos com nota)

## Conclusão de atividades por aluno
   core_completion_get_activities_completion_status
   - Ana Exemplo      2/3 atividades concluídas
   - Bruno Teste      2/3 atividades concluídas
   - Carla Fictícia   2/3 atividades concluídas
   - Diego Amostra    1/3 atividades concluídas
   - Elisa Modelo     1/3 atividades concluídas
   - Fábio Simulado   0/3 atividades concluídas
   OK: 8/18 conclusões (44% da turma)

## Polos (grupos da disciplina)
   core_group_get_course_groups
   - Polo Fortaleza (fictício) (id 1, 3 alunos)
   - Polo Sobral (fictício) (id 2, 3 alunos)
   OK: 2 grupos

## Encontro presencial por polo (evento de grupo)
   core_calendar_create_calendar_events
   - evento 19: Encontro presencial - Polo Fortaleza (fictício) | grupo 1 | tipo group
   - evento 20: Encontro presencial - Polo Sobral (fictício) | grupo 2 | tipo group
   OK: 2 eventos de grupo criados

## Reaproveitar disciplina: duplicar em curso novo
   core_course_duplicate_course
   OK: curso 16 (LAB-METRICAS-2026-1-COPIA-1794352921) criado em 1.8 s com 3 atividades (assign, assign, quiz), 0 inscritos, grupos copiados: Polo Fortaleza (fictício), Polo Sobral (fictício)

## Reaproveitar disciplina: importar conteúdo num curso existente
   core_course_import_course
   OK: LAB-METRICAS-2026-2: 3 -> 6 atividades

## Resumo
   OK     core_enrol_get_enrolled_users
   OK     mod_assign_get_assignments + mod_assign_get_submissions
   OK     gradereport_user_get_grade_items
   OK     core_completion_get_activities_completion_status
   OK     core_group_get_course_groups
   OK     core_calendar_create_calendar_events
   OK     core_course_duplicate_course
   OK     core_course_import_course
```

Dados semeados para conferir os números: Tarefa 1 com prazo 3 dias atrás. Alunos 1 a 3 enviaram no prazo, o 4 enviou 1 dia atrás, e 5 e 6 não enviaram. Notas da Tarefa 1: 9, 7,5 e 5. O quiz teve 4 tentativas reais (10, 5, 0, 10). Os números batem: média da tarefa 7,17, média do quiz 6,25 e conclusões 8/18.

## 4. Tempo de acesso em horas: não existe na API padrão

`scripts/lab-metrics-timespent.php` percorreu **todas as 677 funções de Web Service** instaladas no 4.1.17, não só as do serviço. Nenhuma devolve tempo dedicado. As que contêm "log" ou "duration" tratam de blog, login do chat ou app móvel. `core_enrol_get_enrolled_users` só tem `lastaccess` e `lastcourseaccess`, que são datas.

```text
Funções de Web Service instaladas: 677
Nomes com dedicat|timespent|duration|log: core_blog_get_entries, core_blog_view_entries, mod_chat_login_user, mod_h5pactivity_log_report_viewed, tool_mobile_get_autologin_key, tool_mobile_get_tokens_for_qr_login
block_dedication instalado: não
Leitor de logs ativo: logstore_standard
```

Alternativas:

**A. Estimar pelos logs, lendo o banco** (testado no lab). A cada clique em `logstore_standard_log`, soma o intervalo até o clique anterior quando ele é menor que um limite de sessão. É a mesma ideia do Course Dedication. A consulta usa `LAG()`, que existe no PostgreSQL e no MySQL 8 / MariaDB 10.2+. Resultado com limite de 30 min sobre logs sintéticos:

```text
Tempo estimado em LAB-METRICAS-2026-1 (limite entre cliques: 30 min)
  - Ana Exemplo       2.03 h  em 3 sessões, 29 cliques
  - Bruno Teste       0.83 h  em 2 sessões, 17 cliques
  - Carla Fictícia   0.78 h  em 2 sessões, 12 cliques
  - Diego Amostra     0.00 h  em 3 sessões, 6 cliques
  - Elisa Modelo      0.00 h  em 2 sessões, 5 cliques
  - Fábio Simulado   0.00 h  em 0 sessões, 0 cliques
```

É uma **estimativa**. Diego tem dois cliques com 40 min de intervalo e ficou com 0 h porque o intervalo passou do limite. Uma sessão de um clique só também vale 0. Exige acesso de leitura ao banco (réplica ou view), o que a TI raramente libera. A tabela de log é grande, e o histórico depende da retenção (`loglifetime`).

**B. Plugin Course Dedication (`block_dedication`, Catalyst IT).** A linha `MOODLE_400_STABLE` (versão 2023112001, `supported = [400, 403]`) cobre o 4.1. Uma tarefa agendada grava `timespent` por aluno e curso na tabela `block_dedication`. O plugin tem relatório no bloco e uma fonte para o gerador de relatórios. **Não tem Web Service:** o repositório não tem `db/services.php`. O Moodle IA ainda precisaria ler a tabela, receber um relatório personalizado exportado, ou usar um plugin local pequeno (ex.: `local_moodleia`) que exponha essa tabela como função REST. *Não instalado nem testado no lab.* Instalar plugin no Moodle do IFCE é decisão da TI.

**C. Plugin local próprio** com uma função REST que faz o cálculo A dentro do Moodle. Dispensa acesso ao banco, mas é código para a TI revisar e manter.

**Sugestão para o deck:** trocar "tempo de acesso" por **"último acesso / dias sem entrar"**, que funciona hoje só com o token. Deixar "tempo dedicado (estimado)" como fase 2, que depende da TI (B ou C).

## 4b. Pela tela do professor, sem a TI (análise de 30/11/2026, para a aba "Ver métricas")

O app já entra no Moodle com o login do professor e lê as páginas (Datas, Alunos, busca de disciplina). Do mesmo jeito dá para ler as páginas padrão que o professor já vê na disciplina. São as permissões padrão do papel "Professor" no 4.1; a TI do IFCE pode ter mudado alguma, e o idioma lá é português (o lab está em inglês).

**Testado no lab em 30/11/2026** com `scripts/metrics-scrape-probe.mjs` (só aceita localhost), no curso 22 `LAB-METRICAS-2026-1` recriado por `lab-metrics-setup.php` (o lab tinha sido recriado em 15/11 e o curso 10 não existe mais). Quatro contas com senhas aleatórias só do lab, guardadas fora do repositório:

| Página | prof.marta (professora da disciplina) | prof.lia (professora de outra) | lab.aluno1 (aluno da turma) | lookup.teste (sem papel) |
|---|---|---|---|---|
| Participantes, com último acesso | lê os 6 alunos | bloqueado | **lê os 6 e o último acesso dos colegas** | bloqueado |
| Relatório de notas | lê | bloqueado | bloqueado | bloqueado |
| Envios da tarefa | lê (4 enviaram, 2 não, atraso marcado) | bloqueado | bloqueado | bloqueado |
| Relatório do quiz | lê (4 alunos com tentativa) | bloqueado | bloqueado | bloqueado |
| Conclusão (HTML e CSV) | lê | bloqueado | bloqueado | bloqueado |
| Logs (CSV) | lê (158 linhas, com IP) | bloqueado | bloqueado | bloqueado |
| Atividade do curso, Participação | lê | bloqueado | bloqueado | bloqueado |

Os números lidos como professora batem com o semeado: média da Tarefa 1 7,17, do quiz 6,25, conclusões 8/18, último acesso "9 days", "15 days" e "Never". A exportação de notas em CSV (`grade/export/txt`) **não** saiu na sonda (o formulário voltou HTML); o relatório de notas em HTML basta. Consequências para o app:

- **O Moodle bloqueia quem não é da disciplina**, então ler com o login da própria pessoa já respeita as permissões. Não guardar nem compartilhar as páginas lidas entre pessoas.
- **Aluno vê a lista de Participantes com o último acesso dos colegas** (padrão do Moodle). Logo, conseguir abrir Participantes **não** prova que a pessoa é professora. A aba só deve mostrar métricas se o relatório de notas (ou a tela de envios) abrir; senão, "Você não é professor desta disciplina".
- Abrir as páginas como uma conta muda o "último acesso" dela (a sonda mudou o da Ana para "42 secs"). Como só o professor entra, isso não suja os alunos, mas cada atualização gera linhas no log do professor; filtrar o log só pelos alunos ao estimar o tempo.
- O log traz o IP de cada clique: o app usa só data, aluno e atividade e não guarda o resto.

**Teste adversarial (mesmo dia, subagente, só leitura no lab):** com o aluno, a professora de outra disciplina e a conta sem papel, também ficaram bloqueados: notas de um colega (`grade/report/user`), visão geral de notas, `course/user.php`, relatórios por usuário, todas as telas de envio e de quiz, conclusão (`report/completion`, bloco de status) e as funções AJAX de notas, conclusão e inscritos ("web service não disponível"). O que vaza, e é padrão do Moodle: o aluno vê perfil, e-mail e último acesso dos colegas (página e AJAX `core_user_get_users_by_field`), e qualquer conta logada vê o último acesso ao site de um professor pelo mesmo AJAX. Nenhuma nota, envio, conclusão ou log vazou. No lab o web service móvel está desligado (`login/token.php` recusa). Regras para o app: o servidor confere, a cada pedido e pelo `courseId`, que o relatório de notas abre para aquela pessoa; se o Moodle recusar, não mostra nada (nem último acesso); nunca usar conta de serviço para servir dados a quem abriu a tela.

| Número na tela | Página do Moodle (login do professor) | Web service (token da TI, seção 1) |
|---|---|---|
| Alunos, polo e último acesso à disciplina | Participantes (`user/index.php?id=`), coluna "Último acesso ao curso" e grupos | `core_enrol_get_enrolled_users` |
| Nota média e distribuição | Exportar notas (`grade/export/txt`, CSV) ou relatório de notas | `gradereport_user_get_grade_items` |
| Entregas pendentes por tarefa | Tela "Ver todos os envios" de cada tarefa (`mod/assign/view.php?action=grading`) | `mod_assign_get_submissions` |
| Quiz: quem fez e média | Relatório do questionário (`mod/quiz/report.php?mode=overview`) | `gradereport_user_get_grade_items` |
| Conclusão de atividades | Conclusão de atividades (`report/progress`, tem download CSV) | `core_completion_get_activities_completion_status` |
| Acessos por dia e **tempo estimado** | Logs da disciplina (`report/log`, download CSV): o app soma os intervalos entre cliques, como na seção 4A | não existe |
| Visualizações por atividade | Atividade do curso (`report/outline`) e Participação (`report/participation`) | não existe pronto |

O que **não** dá para obter, por nenhum caminho: tempo real de estudo (o Moodle só registra cliques; vídeo e PDF abertos contam como um clique), se o aluno leu ou entendeu, o que ele faz fora do Moodle, e logs mais antigos que a retenção (`loglifetime`). O "tempo estimado" sempre precisa dessa palavra na tela. Conclusão de atividades só existe se estiver ligada na disciplina.

Cuidados da raspagem: depende do idioma e do tema do Moodle do IFCE (preferir os downloads CSV, que mudam menos que o HTML); disciplinas grandes têm logs pesados (ler só os últimos 30 dias); e é preciso conferir no lab, com `prof.marta`, cada página acima antes de prometer o número.

**No app desde 30/11/2026** (aba "Ver métricas", `GET /api/moodle/metrics?courseId=`, `src/server/moodle/metrics.ts`). A primeira página pedida é o relatório de notas da disciplina; se ele não abre (404 do aluno, convite de inscrição, outra disciplina, página de erro), o app responde 403 sem nenhum dado e não pede mais nada. Depois lê: relatório do usuário de um aluno (nota máxima de cada atividade), Participantes (grupo e último acesso), conclusão em CSV, lista de tarefas e a tela de envios só das tarefas em que falta alguém (o Moodle mostra 10 por página; o app segue as páginas). Nota do aluno = média, de 0 a 10, das atividades já corrigidas. Fica de fora por enquanto: tempo estimado e acessos por dia (precisam do log, pesado e com IP). Nada é guardado no servidor; nenhum e-mail ou IP sai dele. Testado no lab: prof.marta lê o curso 22 (números iguais aos semeados) e o curso 24 (25 alunos, três páginas de envios); prof.lia, lab.aluno1 e lookup.teste recebem 403. O lab está em inglês: as leituras usam as marcas do HTML, e os textos que dependem do idioma (último acesso, números) aceitam inglês e português, mas o Moodle do IFCE em português ainda não foi conferido.

Mais ideias que os mesmos dados permitem: comparar polos; avisar quem sumiu (mensagem pelo Moodle, ação de escrita, pede confirmação); acompanhar a turma semana a semana; juntar várias disciplinas do mesmo professor num quadro só.

## 5. O que ficou no laboratório

Os containers do lab foram parados ao final, como estavam antes. Nada foi apagado (`docs/lab/README.md`).

- Usuário `ws_moodleia` (id 5), papel `moodleiaintegracao`, serviço `moodleia_metricas` e token permanente. O token fica em `tmp/lab-ws-token.txt`, que é ignorado pelo git e só vale no lab.
- Alunos `lab.aluno1`…`lab.aluno6` (e-mails `@example.invalid`).
- Cursos: 10 `LAB-METRICAS-2026-1` (origem), 11 `LAB-METRICAS-2026-2` (destino, com o conteúdo importado mais de uma vez), 15 e 16 (cópias), e **12, 13 e 14 (cursos ocultos vazios, sobras das duplicações que falharam, ver pegadinha 3)**.
- Logs sintéticos marcados com `origin = 'labsint'`.

Reproduzir: `docker start` nos três containers `moodle-ai-lab-linux-*`, `docker cp` + `docker exec -u www-data … php /tmp/lab-metrics-setup.php` (com `MSYS_NO_PATHCONV=1` no Git Bash), `docker cp …:/tmp/moodleia-ws-token tmp/lab-ws-token.txt` e `node scripts/metrics-probe.ts`.
