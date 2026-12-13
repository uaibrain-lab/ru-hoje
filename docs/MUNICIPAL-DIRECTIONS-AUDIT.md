# Auditoria de sentidos municipais

Fonte: catálogo PBH/SUMOB via Mobilibus, GTFS 202611161919, commit 312860e96f83765949c5cb017422934a9e113135 do onibusexternobh. 326 linhas, 1.144 variantes, 9.925 pontos. 508 circuitos com mesmo ponto inicial/final, 8 com plataformas distintas na mesma estação; 6 divergências entre headsign e estação final. Nenhuma referência a ponto inexistente encontrada. A auditoria não comprova atualizações posteriores do feed.

A UI distingue destino final, via e circular. Não toma o nome da linha como destino de toda viagem. Variantes de retorno curto conservam sua descrição e não herdam automaticamente o percurso completo. Rótulos iguais são diferenciados pelo número de paradas e, se necessário, pela opção. Não há limite artificial de 12 percursos no seletor.

Linha 51: as variantes regular e Madrugão têm trechos da Antônio Carlos de ida e volta, confirmados por IDs de paradas e sua ordem. O ponto 14792447 (Estação Rio de Janeiro) é repetido no regular; o terminal de origem também é repetido. Nesses locais não se pode inferir a ocorrência só pelo stop_id. As regras são restritas aos IDs dos padrões auditados e a âncoras da sequência: um novo padrão não revisado volta ao rótulo circular. As variantes diretas e o miolo Centro/Hospitais permanecem sem sentido específico inferido.

Horários e chegadas ao vivo só recebem destino contextual quando os padrões candidatos concordam. O feed de chegadas não vincula diretamente trip_id a pattern_id; não se deve supor um sentido por GPS, direction_id ou nome da linha. Não alteramos traçados, previsões, nem filtramos horários por opção visual de mapa.

Resultado da execução do algoritmo sobre o catálogo integral: {"patterns":1144,"emptyLabels":0,"circular":516,"duplicateLabels":0,"contextualDirections":33990}. Casos linha 51: [{"id":"eb1a01446b02237a3e7b","label":"Via Centro / Hospitais · circular · Direta manhã","outbound":0,"return":0},{"id":"1ae14649cb9ebe3ee05c","label":"Via Centro / Hospitais · circular","outbound":14,"return":14},{"id":"b0d04f2875943a39de0e","label":"Via Centro / Hospitais · circular · Direta tarde","outbound":0,"return":0},{"id":"7a33815830de10c80f83","label":"Via Centro / Hospitais · circular · Madrugão","outbound":14,"return":15}].

A denominação `Estação Ponto São José` não é tratada como terminal de integração que substitua automaticamente o bairro declarado: o rótulo mantém o bairro e indica o ponto final. A apresentação normaliza a caixa dos destinos quando há correspondência com o nome oficial da linha.

## Correspondência integral de segmentos

A auditoria do catálogo encontrou 40 padrões circulares em 22 linhas com 48 segmentos candidatos, idênticos à sequência completa de viagens não circulares da mesma linha. O algoritmo exige ainda destino sustentado por terminal ou nome de bairro consistente com o cadastro, ocorrência única do ponto e consenso entre segmentos aplicáveis. Não extrapola trechos não cobertos. Fixtures reais das linhas 607, 617, 342 e 619 são mantidas para regressão. Esses 40 padrões são candidatos, não garantia de cobertura integral.
