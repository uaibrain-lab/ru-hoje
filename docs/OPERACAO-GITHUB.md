# Dados operacionais sem deploy

Edite [public/data/operacao.json](../public/data/operacao.json) em main via PR. O site consulta o JSON público do GitHub a cada cinco minutos (mais o cache da distribuição do GitHub). Não há token no navegador, código remoto, escrita no Firestore nem deploy Firebase por alteração de dados. A primeira versão do leitor ainda precisa de deploy.

- breaks: intervalos inclusivos de férias e data prevista de retorno; manter ordenados, sem sobreposição.
- regularHours: horários usuais dos cinco RUs, com café, almoço e jantar; null = não atende.
- ruPeriods: escalas temporárias por unidade; ruOverrides: exceções por data que prevalecem sobre todas as escalas. Datas ISO e horários HH:mm.
- transportOverrides: categoria e operação por dia confirmado; transportDepartures: lista ordenada de horários por idRota existente (não altera traçado, pontos ou GPS).
- sources: links oficiais UFMG/Fump. Não armazenar dados pessoais, segredos ou HTML.

A aplicação valida o snapshot inteiro antes de substituir a última versão válida e mantém cache local compartilhado com o iframe. Se rede ou JSON falhar, mantém a última versão válida ou o fallback instalado. Para reverter, reverta o commit do JSON; não é necessário incrementar versões. Não editar academic-calendar.js para atualizações rotineiras. Os testes validam o schema do JSON publicado separadamente do fallback instalado, permitindo atualizações somente de dados. O cache HTTP do GitHub pode adicionar atraso; Cloudflare pode ser integrado posteriormente, sem alterar o formato. O campo `transportCatalog` contém as paradas, itinerários, geometria, tempos entre paradas e horários-base dos internos. É validado integralmente, com catálogo embarcado como fallback. Preserve IDs estáveis para favoritos; `displayName` é opcional e substitui `nome` na interface. Para retirar uma parada, remova todas as referências nas rotas. Horários de `transportDepartures` prevalecem sobre o catálogo.

Para suspender uma linha em sua categoria, configure seu `idRota` em `transportDepartures` com `[]`. Para restaurar os horários embarcados, remova a chave. Para suspender todo o serviço em uma data, use `transportOverrides` com `operates: false`. Não confundir consulta manual de outra escala com previsão de partida para hoje.

## Avisos, links e sentidos municipais

- `notices`: lista de avisos com `id`, `scope` (ru, onibus, all), datas inclusivas `start` e `end`, `text` e URL HTTPS opcional. Sem avisos ativos, não ocupa espaço na interface.
- `institutionalLinks`: exatamente um link `footer` e links opcionais `about`. Texto simples e URL HTTPS; não contém HTML.
- `municipalDirectionRules`: regras revisadas por `patternId` e `routeCode`, sequência integral `stopSequence`, primeiro e último pontos, e segmentos `from`, `through`, `destination`. Se qualquer ponto ou ordem mudar, a regra não será usada. Remover a regra desativa a correção manual; uma lista vazia desativa todas. Não altera trajetos nem previsões.

## Catálogo municipal remoto

`municipalCatalog`: null (pacote local) ou objeto com `commit` SHA Git completo do repositório público onibusexternobh e `version` (gtfsVersion). O commit deve conter o catálogo completo em `catalog/`, incluindo os índices e 512 shards. Nunca apontar para a branch mutável ou para um artefato temporário. A primeira consulta fixa uma versão por página, valida metadados, rotas, paradas, padrões, calendário e índices antes de selecionar a origem remota. Se falhar, permanece no pacote local. Após selecionar a origem, não mistura arquivos locais com remotos; erro de um shard é indisponibilidade daquele recurso. Mudanças da versão são adotadas na próxima abertura da página. A produção do pacote remoto completo e a verificação em Hosting real ainda precisam ser concluídas antes de preencher este ponteiro.

Arquivos remotos imutáveis já consultados são guardados em CacheStorage quando disponível; se o armazenamento for negado ou exceder a cota, o leitor continua pela rede. O cache do catálogo é separado do cache executável do PWA.

## Publicação do pacote

O workflow Externo BH agora publica somente os arquivos de dados aprovados em um commit imutável, além do artefato temporário. O workflow de pacote do Hub verifica arquivos remotos reais por hash e CORS antes de gerar a candidata. Para preparar a homologação, use `scripts/Preparar-Homologacao-Release.ps1 -RunId <ID> -ExpectedHubSha <SHA>` (sem deploy); acrescente `-Apply` somente para o canal isolado, com Firebase CLI autenticado. O ponteiro de produção será preenchido em `operacao.json` depois de validação do snapshot. Nenhum dos workflows faz deploy Firebase.

## Alterar horários dos restaurantes

O arquivo é a fonte de verdade de todos os horários dos cinco RUs, inclusive férias. Altere somente os campos necessários, preservando os demais dados (inclusive o catálogo de ônibus). Em `regularHours`, edite `weekdays` ou `saturday` da unidade. Em `ruPeriods`, use datas inclusivas e a escala semanal temporária; em `ruOverrides`, indique datas excepcionais e as três refeições da unidade. Por exemplo, para fechar apenas o RU Saúde em um feriado, inclua em `ruOverrides` o objeto `{"date":"2027-04-21","units":{"saude":{"cafe":null,"almoco":null,"jantar":null}}}` (exemplo de formato, não uma confirmação oficial de fechamento). Se a data já existir, acrescente a unidade ao objeto existente, sem duplicar a data. O override tem prioridade sobre a escala temporária e o horário regular. Domingos não têm atendimento por padrão. A fonte oficial da escala atual está em `sources.ru`; a data excepcional de 07/12/2026 em BH foi registrada separadamente em `sources.ruCorrection`. Execute `node --test tests/academic-calendar.test.mjs` antes de publicar os dados. O app instalado atualiza o status, a tabela semanal e o calendário após receber um snapshot válido. O aviso FUMP I, II e III permanece exclusivamente no card de café da manhã.
